#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const home = homedir();
const arch = process.arch === "arm64" ? "arm64" : "x64";
const binPath = process.env.SQLITE_VEC_MCP_BIN || join(home, ".local/bin/sqlite-vec-mcp");
const dbPath = process.env.DB_PATH || join(home, ".local/state/sqlite-vec-mcp/vectors.db");
const vecExtPath =
  process.env.VEC_EXT_PATH ||
  join(home, `.local/share/sqlite-vec-mcp/node_modules/sqlite-vec-darwin-${arch}/vec0.dylib`);
const dimension = Number.parseInt(process.env.VECTOR_DIMENSION || "1536", 10);

if (!existsSync(binPath)) {
  throw new Error(`MCP binary not found: ${binPath}`);
}

if (!existsSync(vecExtPath)) {
  throw new Error(`sqlite-vec extension not found: ${vecExtPath}`);
}

const child = spawn(binPath, [], {
  env: {
    ...process.env,
    DB_PATH: dbPath,
    VECTOR_DIMENSION: String(dimension),
    VEC_EXT_PATH: vecExtPath,
  },
  stdio: ["pipe", "pipe", "pipe"],
});

let buffer = "";
let nextId = 1;
const pending = new Map();

child.stderr.on("data", () => {
  // The Go SDK logs protocol traffic to stderr. Keep smoke-test output compact.
});

child.stdout.on("data", (chunk) => {
  buffer += chunk.toString("utf8");
  let index;
  while ((index = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;

    const message = JSON.parse(line);
    const resolver = pending.get(message.id);
    if (resolver) {
      pending.delete(message.id);
      resolver(message);
    }
  }
});

function request(method, params) {
  const id = nextId++;
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  return new Promise((resolve) => pending.set(id, resolve));
}

function notify(method, params = {}) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
}

function vector(first, second = 0) {
  const values = Array(dimension).fill(0);
  values[0] = first;
  values[1] = second;
  return values;
}

try {
  const initialize = await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "sqlite-vec-mac-smoke", version: "0.1.0" },
  });
  notify("notifications/initialized");

  const tools = await request("tools/list", {});
  const collection = `__smoke_${Date.now()}__`;

  await request("tools/call", {
    name: "add_vector",
    arguments: {
      collection_name: collection,
      vector: vector(1),
      metadata: { label: "same" },
    },
  });

  await request("tools/call", {
    name: "add_vector",
    arguments: {
      collection_name: collection,
      vector: vector(0, 1),
      metadata: { label: "orthogonal" },
    },
  });

  const search = await request("tools/call", {
    name: "search",
    arguments: {
      collection_names: [collection],
      vector: vector(1),
      limit: 2,
    },
  });

  await request("tools/call", {
    name: "delete_collection",
    arguments: { name: collection },
  });

  const text = search.result?.content?.find((entry) => entry.type === "text")?.text;
  const results = text ? JSON.parse(text) : [];

  console.log(
    JSON.stringify(
      {
        ok: true,
        server: initialize.result?.serverInfo,
        tools: tools.result?.tools?.map((tool) => tool.name),
        top_results: results,
      },
      null,
      2,
    ),
  );
} finally {
  child.kill("SIGTERM");
}
