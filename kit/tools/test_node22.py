"""Exercise host Node selection without depending on Homebrew or an installed nvm."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import build
import node22


class NodeSelectionTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.nvm = self.root / 'custom nvm'
        self.brew = self.root / 'brew'
        env = patch.dict(os.environ, {'NVM_DIR': str(self.nvm), 'PATH': str(self.brew)})
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop('NODE_BIN', None)

    def binary(self, directory, script):
        file = directory / 'node'
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text('#!/bin/sh\n' + script + '\n')
        file.chmod(0o755)
        return str(file)

    def test_nvm_wins_over_broken_path_and_override_wins_over_nvm(self):
        self.binary(self.brew, 'echo dyld >&2; exit 1')
        versions = self.nvm / 'versions/node'
        older = self.binary(versions / 'v22.9.0/bin', 'echo v22.9.0')
        newer = self.binary(versions / 'v22.10.0/bin', 'echo v22.10.0')
        self.assertEqual(node22.resolve(), newer)
        os.environ['NODE_BIN'] = older
        self.assertEqual(node22.resolve(), older)

    def test_invalid_override_stops_before_staging(self):
        self.binary(self.brew, 'echo v22.14.0')
        wrong = self.binary(self.root / 'other', 'echo v26.0.0')
        broken = self.binary(self.root / 'broken', 'echo "dyld: llhttp" >&2; exit 1')
        for path in ('node', '', str(self.root / 'missing'), wrong, broken):
            with self.subTest(path=path), patch.dict(os.environ, NODE_BIN=path):
                with self.assertRaisesRegex(ValueError, 'NODE_BIN'):
                    build.build('no_such_app', preview_only=True)

    def test_path_fallback_and_generated_icon(self):
        binary = self.binary(self.brew, 'if [ "$1" = --version ]; then echo v22.14.0; else echo "$0" > "$3"; fi')
        icon = self.root / 'generated icon.png'
        build.make_icon({'title': 'Drive Mode'}, icon, self.root)
        self.assertEqual(icon.read_text().strip(), binary)


if __name__ == '__main__':
    unittest.main()
