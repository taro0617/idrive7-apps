#!/usr/bin/env python3
"""Offline index regression checks using only invented JSON data."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

TOOL = Path(__file__).with_name('taro_someip.py')


class CatalogTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.source = Path(directory.name) / 'someip-interfaces.json'
        self.index = self.source.with_name('someip-index.json')
        self.sample = {
            'version': 'fixture',
            'datatypes': {
                '표본': {'type': 'struct', 'members': [{'name': 'v', 'dataRef': 'State'}]},
                'State': {'type': 'enum', 'items': {'OK': 0, '미확인': 255}},
            },
            'interfaces': {'mock.Meter': {
                'version': {'major': 1, 'minor': 2}, 'serviceId': 13,
                'fields': {
                    'sample': {'dataRef': '표본', 'getter': {'id': 1}, 'notifier': {'id': 32769}},
                    'note': {'dataRef': 'UInt8', 'notifier': {'id': 32770}},
                    'setting': {'dataRef': 'State', 'setter': {'id': 2}},
                },
                'methods': {'readSample': {'methodId': 3, 'inputs': [],
                                           'outputs': [{'name': 'out', 'dataRef': '표본'}]}},
                'events': {'changed': {'eventId': 32771, 'outputs': [{'name': 'v', 'dataRef': 'State'}]}},
            }},
            'instanceIDs': {'mock.Meter': {'A': 7}},
        }
        self.source.write_text(json.dumps(self.sample, indent=2, ensure_ascii=False), encoding='utf-8-sig')
        self.cli('build')

    def cli(self, *args, error=False):
        result = subprocess.run([sys.executable, str(TOOL), *args, '--source', str(self.source)],
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding='utf-8')
        if error:
            self.assertNotEqual(result.returncode, 0)
            return result.stderr
        self.assertEqual(result.returncode, 0, result.stderr)
        return [json.loads(row) for row in result.stdout.splitlines()]

    def test_query(self):
        self.assertEqual(self.cli('find', '--service', '0xd')[0]['interface'], 'mock.Meter')
        self.assertEqual(self.cli('show', 'mock.Meter', 'sample')[0]['instances'], {'A': 7})
        self.assertEqual(self.cli('find', '--access', 'notify-only')[0]['name'], 'note')
        self.assertEqual(self.cli('find', '--access', 'write')[0]['name'], 'setting')
        self.assertEqual(self.cli('show', '표본', '--depth', '1')[1]['definition']['items']['미확인'], 255)
        self.assertEqual({x['name'] for x in self.cli('refs', 'State')}, {'표본', 'setting', 'changed'})
        self.assertEqual(self.cli('find', 'readSample', '--kind', 'method')[0]['refs'], ['표본'])
        self.assertEqual(self.cli('show', 'mock.Meter', 'sample', '--depth', '2')[2]['ref'], 'State')
        self.assertNotIn('미확인', self.index.read_text())
        self.assertNotIn('members', self.index.read_text())

    def test_refresh(self):
        info = self.source.stat()
        self.source.write_bytes(self.source.read_bytes().replace(b'13', b'14'))
        os.utime(self.source, ns=(info.st_atime_ns, info.st_mtime_ns))
        self.assertIn('SHA256', self.cli('check', error=True))
        self.source.write_bytes(self.source.read_bytes() + b' ')
        self.assertIn('stale', self.cli('list', error=True))
        self.cli('build')
        self.assertEqual(self.cli('list')[0]['serviceId'], 14)
        self.cli('check')


if __name__ == '__main__':
    unittest.main()
