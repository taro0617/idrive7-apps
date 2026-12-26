#!/bin/bash
set -e
cd "$(dirname "$0")"
exec python3 kit/tools/build_release.py taro_drive_mode "$@"
