#!/bin/bash
set -e
cd "$(dirname "$0")"
exec python3 kit/tools/build.py taro_drive_mode "$@"
