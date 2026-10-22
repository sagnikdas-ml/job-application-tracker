import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";

const environment = { ...process.env };
try {
  const key = (await readFile(new URL("../.key", import.meta.url), "utf8")).trim();
  if (key) environment.CLAUDE_API_KEY = key;
} catch { /* Local development can run without Claude and use rules-based matching. */ }

const command = process.platform === "win32" ? "npm.cmd" : "npm";
const child = spawn(command, ["run", "dev:server"], { stdio: "inherit", env: environment });
child.on("exit", (code) => { process.exitCode = code ?? 1; });
child.on("error", () => { process.exitCode = 1; });
