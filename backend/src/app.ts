import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { createRfqRouter } from "./routes/rfqRoutes.js";
import { AuctionEventBus } from "./services/eventBus.js";
import { AppError, RfqService } from "./services/rfqService.js";

export interface CreateAppOptions {
  db: DatabaseSync;
  eventBus?: AuctionEventBus;
  getNow?: () => number;
  serveStaticFrontend?: boolean;
}

export function createApp({
  db,
  eventBus = new AuctionEventBus(),
  getNow = () => Date.now(),
  serveStaticFrontend = false,
}: CreateAppOptions) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  const router = createRfqRouter(db, eventBus, getNow);
  app.use("/api", router);

  if (serveStaticFrontend) {
    const frontendDist = path.resolve(
      import.meta.dirname,
      "../../frontend/dist"
    );
    if (fs.existsSync(frontendDist)) {
      app.use(express.static(frontendDist));
      app.get("/{*path}", (req, res, next) => {
        if (req.path.startsWith("/api")) return next();
        res.sendFile(path.join(frontendDist, "index.html"));
      });
    }
  }

  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      if (err instanceof AppError) {
        res.status(err.statusCode).json({
          error: {
            code: err.code,
            message: err.message,
            fieldErrors: err.fieldErrors ?? {},
          },
        });
        return;
      }

      console.error("Unexpected server error:", err);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected internal server error occurred.",
        },
      });
    }
  );

  const service = new RfqService(db, eventBus);

  return { app, eventBus, service };
}
