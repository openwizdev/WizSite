import subprocess
import unittest
from pathlib import Path


class ProofCardTest(unittest.TestCase):
    def test_browser_parser(self):
        with self.subTest("catches: browser parser regressions missed by Python-only discovery"):
            subprocess.run(
                ['node', '--test', 'why/tests/proof-card.test.mjs'],
                cwd=Path(__file__).resolve().parents[1], check=True, timeout=30,
            )
