#!/bin/bash
set -e

cd "$(dirname "$0")"

export NVM_DIR="$HOME/.nvm"
source "$NVM_DIR/nvm.sh"

nvm use --silent 22

exec "$(nvm which 22)" kit/tools/emu.js taro_drive_mode "$@" --port 8077
