#!/usr/bin/env bash
set -euo pipefail

GO_PACKAGE="${SQLITE_VEC_MCP_GO_PACKAGE:-github.com/docker/mcp-gateway/examples/sqlite-vec@latest}"
SQLITE_VEC_NPM_VERSION="${SQLITE_VEC_NPM_VERSION:-0.1.9}"
PREFIX="${PREFIX:-$HOME/.local}"
APP_DIR="${SQLITE_VEC_MCP_APP_DIR:-$PREFIX/share/sqlite-vec-mcp}"
BIN_DIR="${BIN_DIR:-$PREFIX/bin}"
STATE_DIR="${SQLITE_VEC_MCP_STATE_DIR:-$PREFIX/state/sqlite-vec-mcp}"
BIN_PATH="$BIN_DIR/sqlite-vec-mcp"
DB_PATH="${DB_PATH:-$STATE_DIR/vectors.db}"
VECTOR_DIMENSION="${VECTOR_DIMENSION:-1536}"

case "$(uname -m)" in
  arm64) npm_arch="arm64" ;;
  x86_64) npm_arch="x64" ;;
  *)
    echo "Unsupported macOS architecture: $(uname -m)" >&2
    exit 1
    ;;
esac

if ! command -v go >/dev/null 2>&1; then
  echo "go is required. Install it with: brew install go" >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "npm is required. Install Node.js/npm first." >&2
  exit 1
fi

mkdir -p "$APP_DIR" "$BIN_DIR" "$STATE_DIR"

echo "Installing MCP server from $GO_PACKAGE"
GOBIN="$BIN_DIR" go install "$GO_PACKAGE"

if [ -x "$BIN_DIR/sqlite-vec" ] && [ "$BIN_DIR/sqlite-vec" != "$BIN_PATH" ]; then
  mv "$BIN_DIR/sqlite-vec" "$BIN_PATH"
fi

echo "Installing sqlite-vec npm package $SQLITE_VEC_NPM_VERSION in $APP_DIR"
(
  cd "$APP_DIR"
  if [ ! -f package.json ]; then
    npm init -y >/dev/null
  fi
  npm install "sqlite-vec@$SQLITE_VEC_NPM_VERSION"
)

VEC_EXT_PATH="$APP_DIR/node_modules/sqlite-vec-darwin-$npm_arch/vec0.dylib"
if [ ! -f "$VEC_EXT_PATH" ]; then
  echo "sqlite-vec extension not found at $VEC_EXT_PATH" >&2
  echo "Try: find $APP_DIR/node_modules -name 'vec0.dylib'" >&2
  exit 1
fi

echo
echo "Installed:"
echo "  MCP binary:       $BIN_PATH"
echo "  sqlite-vec dylib: $VEC_EXT_PATH"
echo "  database path:    $DB_PATH"
echo "  dimension:        $VECTOR_DIMENSION"
echo
echo "Environment for MCP clients:"
echo "  DB_PATH=$DB_PATH"
echo "  VECTOR_DIMENSION=$VECTOR_DIMENSION"
echo "  VEC_EXT_PATH=$VEC_EXT_PATH"
echo
echo "Run the smoke test:"
echo "  DB_PATH=\"$DB_PATH\" VECTOR_DIMENSION=\"$VECTOR_DIMENSION\" VEC_EXT_PATH=\"$VEC_EXT_PATH\" node scripts/smoke-test.mjs"
