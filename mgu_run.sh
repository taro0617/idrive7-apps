#!/bin/bash
set -e
cd "$(dirname "$0")"

NODE_BIN="$(python3 kit/tools/node22.py)"
export NODE_BIN
export PATH="${NODE_BIN%/*}:$PATH"

exec "$NODE_BIN" kit/tools/emu.js taro_drive_mode "$@" --port 8077
