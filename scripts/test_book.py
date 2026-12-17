from pathlib import Path
import subprocess
import unittest


class Booking(unittest.TestCase):
    def test_booking(self):
        """catches: the booking checks failing under the site test runner."""
        subprocess.run(['node', '--test', 'book/tests/book.test.mjs'],
                       cwd=Path(__file__).resolve().parents[1], check=True, timeout=30)
