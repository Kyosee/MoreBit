"""Rebuild final runtime assets from preserved sources in one deterministic order."""

from pathlib import Path
import subprocess
import sys


ROOT = Path(__file__).resolve().parent
steps = [
    ["prepare_small.py"],
    ["prepare_variants.py"],
    ["prepare_daily.py"],
    ["prepare_locomotion.py"],
    ["calibrate_runtime.py", "--apply"],
    ["prepare_bridges.py"],
    ["build_review.py"],
]
for step in steps:
    print(" ".join(step), flush=True)
    subprocess.run([sys.executable, str(ROOT / step[0]), *step[1:]], check=True)
