#!/usr/bin/env python3
"""Run a fresh home-practice batch with the reference recovery."""

import argparse
import importlib.util
import pathlib

from oracle import ColdBootOracle


def load_recover(path: pathlib.Path):
    spec = importlib.util.spec_from_file_location("student_solution", path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"could not load {path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.recover


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--trials", type=int, default=3)
    parser.add_argument(
        "--solution",
        type=pathlib.Path,
        default=pathlib.Path(__file__).parent / "solutions" / "schedule_recover.py",
    )
    args = parser.parse_args()
    if not 1 <= args.trials <= 100:
        parser.error("--trials must be from 1 through 100")
    recover = load_recover(args.solution)
    successes = 0
    for trial in range(1, args.trials + 1):
        oracle = ColdBootOracle()
        candidate = recover(oracle)
        exact, consistent = oracle.judge(candidate)
        won = exact and consistent
        successes += int(won)
        print(f"trial {trial}: {'recovered' if won else 'rejected'}")
    print(f"successes: {successes}/{args.trials}")
    return 0 if successes == args.trials else 1


if __name__ == "__main__":
    raise SystemExit(main())
