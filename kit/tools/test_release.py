"""Local regression tests for the Store package. No HU or donor required."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import build_release as release


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.out = self.root / 'dist'
        self.archive = self.out / 'release' / f'{release.APP}@{release.version()}.tgz'
        self.private = self.out / self.archive.name
        self.out.mkdir()
        self.private.write_bytes(b'private package')
        config = patch.multiple(release.build, DIST=str(self.out), SDK=str(self.root / 'missing'))
        config.start()
        self.addCleanup(config.stop)

    def test_isolated_build(self):
        release.release()
        self.assertEqual(self.private.read_bytes(), b'private package')
        self.assertEqual(len(list(self.out.iterdir())), 2)
        self.assertEqual(list(self.archive.parent.iterdir()), [self.archive])
        release.verify(self.archive)

    def test_bad_stage_cannot_replace_release(self):
        self.archive.parent.mkdir()
        self.archive.write_bytes(b'previous')
        with patch.object(release, 'LOCK', self.root / 'empty.json'):
            release.LOCK.write_text('{}')
            with self.assertRaisesRegex(ValueError, 'Unreviewed'):
                release.release()
        self.assertEqual(self.archive.read_bytes(), b'previous')

    def test_modified_archives(self):
        src = release.stage(self.root)
        self.archive.parent.mkdir()
        cases = [
            ('node_modules/oap-sdk/index.js', b'dummy', 'Forbidden'),
            ('javascript/app.js', b"require('oap-sdk'); __webpack_require__(33)", 'embedded'),
            ('javascript/kit/mgu.js', b'module.exports = {}', 'external'),
            ('javascript/hud.js', b'/* unrecognized vendor code */', 'Unreviewed'),
            ('javascript/panel_icons.pack', b'unapproved images', 'Unreviewed'),
            ('stock.png', b'extra resource', 'Unreviewed'),
        ]
        for key, data, error in cases:
            with self.subTest(key=key):
                file = src / key
                old = file.read_bytes() if file.exists() else None
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(data)
                release.build.pack_npm(src, self.archive, public=True)
                with self.assertRaisesRegex(ValueError, error):
                    release.verify(self.archive)
                if old is None:
                    file.unlink()
                    if key.startswith('node_modules/'):
                        file.parent.rmdir()
                        file.parent.parent.rmdir()
                else:
                    file.write_bytes(old)


if __name__ == '__main__':
    unittest.main()
