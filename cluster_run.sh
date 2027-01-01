#!/bin/bash
set -e
cd "$(dirname "$0")"

NODE_BIN="$(python3 kit/tools/node22.py)"
export NODE_BIN
export PATH="${NODE_BIN%/*}:$PATH"

# Use the same TARO settings projection as the HUD and MAP benches.
export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--require=$PWD/kit/tools/bench_taro_gearbox.js"
cd ../apps

export BENCH_NODE="$NODE_BIN"
export BENCH_PORT="${BENCH_PORT:-8078}"
export BENCH_TARGET=panel
exec "$NODE_BIN" bench/server.js taro_drive_mode
