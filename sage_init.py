#!/usr/bin/env python3
"""
SAGE Init — Project scaffolding for the SAGE framework.

Creates the directory structure, initial test stubs, and solution template
for a new SAGE project.

Usage:
    python sage_init.py [--name project_name] [--dir target_directory]
"""

import argparse
import os
import json
from pathlib import Path


SOLUTION_TEMPLATE = '''"""
Solution file — this is what the SAGE agent modifies.

The evaluation oracle tests will import from this file.
Start with a minimal stub; the agent will build the implementation.
"""


def solve(input_data):
    """
    Main entry point for the solution.

    Args:
        input_data: The input to process (type depends on your problem).

    Returns:
        The processed result.
    """
    # TODO: The SAGE agent will implement this.
    raise NotImplementedError("Solution not yet implemented")
'''

TEST_TEMPLATE = '''"""
Evaluation Oracle — Test cases that define success.

These tests are what the SAGE agent optimizes against.
Write tests that specify WHAT the solution should do, not HOW.
"""
import sys
import os

# Add solution to path
sys.path.insert(0, os.environ.get("SAGE_SOLUTION", os.path.dirname(os.path.dirname(__file__))))

from solution import solve


class TestBasicFunctionality:
    """Core test cases the solution must satisfy."""

    def test_example_1(self):
        """Replace with your first test case."""
        # result = solve(your_input)
        # assert result == expected_output
        pass

    def test_example_2(self):
        """Replace with your second test case."""
        pass
'''

PERF_TEST_TEMPLATE = '''"""
Performance constraints for the solution.
"""
import sys
import os
import time

sys.path.insert(0, os.environ.get("SAGE_SOLUTION", os.path.dirname(os.path.dirname(__file__))))

from solution import solve


class TestPerformance:
    """Performance bounds the solution must meet."""

    def test_execution_time(self):
        """Solution must complete within time limit."""
        # start = time.time()
        # result = solve(large_input)
        # elapsed = time.time() - start
        # assert elapsed < 1.0, f"Too slow: {elapsed:.2f}s (limit: 1.0s)"
        pass
'''


def init_project(target_dir: Path, project_name: str):
    """Create the SAGE project structure."""
    oracle_dir = target_dir / "eval_oracle"
    oracle_dir.mkdir(parents=True, exist_ok=True)

    # Solution stub
    solution_file = target_dir / "solution.py"
    if not solution_file.exists():
        solution_file.write_text(SOLUTION_TEMPLATE)
        print(f"  Created {solution_file}")
    else:
        print(f"  Skipped {solution_file} (already exists)")

    # Test files
    basic_test = oracle_dir / "test_basic.py"
    if not basic_test.exists():
        basic_test.write_text(TEST_TEMPLATE)
        print(f"  Created {basic_test}")

    perf_test = oracle_dir / "test_performance.py"
    if not perf_test.exists():
        perf_test.write_text(PERF_TEST_TEMPLATE)
        print(f"  Created {perf_test}")

    # Hard tests manifest (empty initially — all tests start as soft)
    manifest = oracle_dir / "hard_tests.json"
    if not manifest.exists():
        manifest.write_text("[]")
        print(f"  Created {manifest}")

    # Results log
    results = target_dir / "results.tsv"
    if not results.exists():
        results.write_text("timestamp\texperiment\tpass_rate\tpassed\ttotal\tnotes\n")
        print(f"  Created {results}")

    print(f"\nSAGE project '{project_name}' initialized in {target_dir}/")
    print("\nNext steps:")
    print("  1. Edit eval_oracle/test_basic.py with your test cases")
    print("  2. Run: python sage_runner.py  (to establish baseline)")
    print("  3. Start the SAGE agent with SKILL.md instructions")


def main():
    parser = argparse.ArgumentParser(description="Initialize a SAGE project")
    parser.add_argument("--name", default="sage-project", help="Project name")
    parser.add_argument("--dir", default=".", help="Target directory")
    args = parser.parse_args()

    target = Path(args.dir)
    print(f"Initializing SAGE project: {args.name}")
    init_project(target, args.name)


if __name__ == "__main__":
    main()
