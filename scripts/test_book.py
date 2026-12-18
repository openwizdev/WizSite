from pathlib import Path
import subprocess
import unittest


class Booking(unittest.TestCase):
    def test_booking(self):
        result = subprocess.run(['node', '--test', 'book/tests/book.test.mjs'],
                                cwd=Path(__file__).resolve().parents[1], timeout=30)
        self.assertEqual(result.returncode, 0, 'catches: booking tests failing under the site runner')
