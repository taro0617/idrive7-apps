#!/bin/bash

export NVM_DIR="$HOME/.nvm"
source "$NVM_DIR/nvm.sh"

NODE_BIN="$(nvm which 22)" || exit 1

cd "$HOME/source/mgu/apps" || exit 1

BENCH_NODE="$NODE_BIN" \
BENCH_PORT=8078 \
BENCH_TARGET=panel \
"$NODE_BIN" bench/server.js taro_drive_mode
