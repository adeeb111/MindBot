import { stdin, stdout } from "node:process";
import { createResearchBridge } from "../src/developmental/bridge.ts";
import { openResearchRuntime } from "../src/developmental/node-runtime.ts";

const [flag, database, namespace] = process.argv.slice(2);
if (flag !== "--enable-local-read" || !database || !namespace) {
  throw new Error("Usage: npm run research:mcp -- --enable-local-read DATABASE NAMESPACE");
}
const runtime = await openResearchRuntime({ database, namespace });
const handle = createResearchBridge(runtime.engine, true);
const limit = 16384;
let parts: Buffer[] = [];
let bytes = 0;
let oversized = false;

function send(message: unknown) {
  if (message !== undefined) stdout.write(JSON.stringify(message) + "\n");
}

function append(part: Buffer) {
  if (oversized) return;
  bytes += part.length;
  if (bytes > limit) {
    parts = [];
    oversized = true;
  } else if (part.length) {
    parts.push(part);
  }
}

function flush() {
  try {
    if (oversized) throw new Error("Request exceeds byte budget");
    send(handle(JSON.parse(Buffer.concat(parts).toString("utf8"))));
  } catch {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid request JSON" } });
  } finally {
    bytes = 0;
    parts = [];
    oversized = false;
  }
}

try {
  for await (const chunk of stdin as AsyncIterable<Buffer>) {
    let start = 0;
    let newline = chunk.indexOf(10);
    while (newline >= 0) {
      append(chunk.subarray(start, newline));
      flush();
      start = newline + 1;
      newline = chunk.indexOf(10, start);
    }
    append(chunk.subarray(start));
  }
  if (bytes || oversized) flush();
} finally {
  runtime.close();
}
