import subprocess
import unittest
from pathlib import Path


class WhyPage(unittest.TestCase):
    def test_page(self):
        with self.subTest("catches: a failing comparison guard escaping site test discovery"):
            subprocess.run(["node", "--test", "why/tests/why.test.mjs"],
                           cwd=Path(__file__).resolve().parents[1], check=True, timeout=30)


if __name__ == "__main__":
    unittest.main()
