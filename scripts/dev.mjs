import { spawn } from "node:child_process";

const procs = [];

function start(name, args, color) {
  const child = spawn("npm", args, {
    stdio: ["inherit", "pipe", "pipe"],
    env: process.env,
  });

  const prefix = `\x1b[${color}m[${name}]\x1b[0m `;
  child.stdout.on("data", (chunk) => {
    for (const line of chunk.toString().split("\n")) {
      if (line.length > 0) process.stdout.write(`${prefix}${line}\n`);
    }
  });
  child.stderr.on("data", (chunk) => {
    for (const line of chunk.toString().split("\n")) {
      if (line.length > 0) process.stderr.write(`${prefix}${line}\n`);
    }
  });

  child.on("exit", (code) => {
    if (code !== null && code !== 0) {
      console.error(`${prefix}exited with code ${code}`);
      shutdown(code);
    }
  });

  procs.push(child);
  return child;
}

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const p of procs) {
    if (!p.killed) p.kill("SIGTERM");
  }
  setTimeout(() => process.exit(code), 200);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

start("backend", ["--workspace=backend", "run", "dev"], "36");
start("frontend", ["--workspace=frontend", "run", "dev"], "35");
