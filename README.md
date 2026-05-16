# sqlite-vec-mac

Native macOS setup for the `sqlite-vec` MCP server, without Docker.

This repo documents and automates the setup that makes
`github.com/docker/mcp-gateway/examples/sqlite-vec` work on macOS by compiling
the MCP server with Go and loading the macOS `sqlite-vec` extension from npm.

## What This Is For

The MCP server exposes a small vector database over Model Context Protocol
(MCP). Agents can store embeddings in local SQLite collections and search them
by cosine distance.

Tools exposed by the server:

- `list_collections`
- `create_collection`
- `delete_collection`
- `add_vector`
- `delete_vector`
- `search`

This is useful when an MCP-capable client needs a simple local vector store:
one SQLite file, no Docker, no external database service.

## What Gets Installed

The install script creates these paths:

```text
~/.local/bin/sqlite-vec-mcp
~/.local/share/sqlite-vec-mcp/node_modules/sqlite-vec-darwin-arm64/vec0.dylib
~/.local/state/sqlite-vec-mcp/vectors.db
```

On Intel Macs, the extension path uses `sqlite-vec-darwin-x64` instead of
`sqlite-vec-darwin-arm64`.

## Why `VEC_EXT_PATH` Is Needed

The upstream MCP server defaults to loading `vec0` from:

```text
/usr/local/lib/sqlite/vec0
```

That path is convenient in the Docker image, but it is not where the native
macOS npm package installs the extension. On macOS, point `VEC_EXT_PATH` to the
platform-specific `vec0.dylib` installed by `sqlite-vec`.

No upstream code patch is required.

## Requirements

- macOS arm64 or x64
- Go
- Node.js with npm

Install missing requirements with Homebrew if needed:

```bash
brew install go node
```

## Install

```bash
./scripts/install.sh
```

The script:

1. Compiles the upstream MCP server with `go install`.
2. Installs `sqlite-vec@0.1.9` into `~/.local/share/sqlite-vec-mcp`.
3. Finds the native `vec0.dylib` for the current Mac architecture.
4. Prints the MCP environment variables to use in clients.

You can override defaults:

```bash
VECTOR_DIMENSION=768 DB_PATH="$HOME/vectors.db" ./scripts/install.sh
```

## Smoke Test

```bash
node scripts/smoke-test.mjs
```

The smoke test starts the MCP server, initializes the MCP session, lists tools,
adds two vectors, searches them, and deletes the temporary collection. A healthy
run returns an `ok: true` JSON payload with search results.

## MCP Client Config

Codex `~/.codex/config.toml`:

```toml
[mcp_servers.sqlite_vec]
command = "/Users/fer/.local/bin/sqlite-vec-mcp"

[mcp_servers.sqlite_vec.env]
DB_PATH = "/Users/fer/.local/state/sqlite-vec-mcp/vectors.db"
VECTOR_DIMENSION = "1536"
VEC_EXT_PATH = "/Users/fer/.local/share/sqlite-vec-mcp/node_modules/sqlite-vec-darwin-arm64/vec0.dylib"
```

Generic `.mcp.json`:

```json
{
  "mcpServers": {
    "sqlite-vec": {
      "command": "/Users/fer/.local/bin/sqlite-vec-mcp",
      "args": [],
      "env": {
        "DB_PATH": "/Users/fer/.local/state/sqlite-vec-mcp/vectors.db",
        "VECTOR_DIMENSION": "1536",
        "VEC_EXT_PATH": "/Users/fer/.local/share/sqlite-vec-mcp/node_modules/sqlite-vec-darwin-arm64/vec0.dylib"
      },
      "autoStart": true
    }
  }
}
```

Change `darwin-arm64` to `darwin-x64` on Intel Macs.

Restart the MCP client after changing configuration.

## Database Layout

The DB file defaults to:

```text
~/.local/state/sqlite-vec-mcp/vectors.db
```

It contains:

- `collections`: named groups of vectors.
- `vectors`: vector BLOBs plus optional JSON metadata.

All vectors in a server instance are expected to use the configured
`VECTOR_DIMENSION`. The default is `1536`, which matches common OpenAI embedding
models such as `text-embedding-3-small` when used at full dimension.

The MCP server stores only vectors and metadata. It does not generate
embeddings. Your agent or application must generate embeddings before calling
`add_vector` or `search`.

## Backup And Reset

Backup:

```bash
cp ~/.local/state/sqlite-vec-mcp/vectors.db ~/vectors-$(date +%Y%m%d).db
```

Reset:

```bash
rm -f ~/.local/state/sqlite-vec-mcp/vectors.db \
      ~/.local/state/sqlite-vec-mcp/vectors.db-shm \
      ~/.local/state/sqlite-vec-mcp/vectors.db-wal
```

## Troubleshooting

If the server fails to start with an extension loading error, check:

```bash
find ~/.local/share/sqlite-vec-mcp/node_modules -name 'vec0.dylib'
```

Then set `VEC_EXT_PATH` to the exact path returned.

If `search` returns dimension errors, make sure every vector passed to
`add_vector` and `search` has exactly `VECTOR_DIMENSION` values.

## Upstream

- MCP server: `github.com/docker/mcp-gateway/examples/sqlite-vec`
- SQLite extension: `sqlite-vec` npm package
