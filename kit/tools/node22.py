"""Resolve the host Node runtime for Kit builds and local emulators."""
import functools
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys


def candidate():
    if 'NODE_BIN' in os.environ:
        return Path(os.environ['NODE_BIN']).expanduser()

    # Non-interactive Python processes do not inherit the nvm shell function.
    nvm = Path(os.environ.get('NVM_DIR') or Path.home() / '.nvm').expanduser()
    installed = {}
    for binary in (nvm / 'versions/node').glob('v22.*/bin/node'):
        match = re.fullmatch(r'v22\.(\d+)\.(\d+)', binary.parents[1].name)
        if match and binary.is_file():
            installed[tuple(map(int, match.groups()))] = binary
    if installed:
        return installed[max(installed)]
    found = shutil.which('node')
    if not found:
        raise ValueError('Node 22 LTS required. Set NODE_BIN to its absolute path.')
    return Path(found).absolute()


@functools.lru_cache(maxsize=1)
def validate(path):
    if not path.is_absolute() or not path.is_file() or not os.access(path, os.X_OK):
        raise ValueError(f'NODE_BIN must be an absolute executable file: {path}')
    binary = str(path.resolve(strict=True))
    try:
        result = subprocess.run([binary, '--version'], capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise ValueError(f'Cannot start {binary}: {error}') from error
    version = result.stdout.strip()
    if result.returncode or not re.fullmatch(r'v22\.\d+\.\d+', version):
        reason = result.stderr.strip() or version or f'exit {result.returncode}'
        raise ValueError(f'Node 22 LTS required. {binary}: {reason}. Set NODE_BIN to a working Node 22 binary.')
    print(f'Node {version}: {binary}', file=sys.stderr)
    return binary


def resolve():
    return validate(candidate())


if __name__ == '__main__':
    try:
        print(resolve())
    except (OSError, ValueError) as error:
        sys.exit(str(error))
