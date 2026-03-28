#!/usr/bin/env python3
"""
SAGE Runner — Evaluation harness for the SAGE framework.

Discovers and runs test cases in eval_oracle/, reports structured results.
Uses pytest under the hood but outputs SAGE-formatted summary lines
that the agent can grep for structured feedback.

Usage:
    python sage_runner.py [--oracle-dir eval_oracle] [--solution solution.py]
"""

import subprocess
import sys
import json
import os
import time
import argparse
from pathlib import Path


def load_hard_tests(oracle_dir: Path) -> set:
    """Load the set of hard (locked) test IDs from manifest."""
    manifest = oracle_dir / "hard_tests.json"
    if manifest.exists():
        with open(manifest) as f:
            return set(json.load(f))
    return set()


def save_hard_tests(oracle_dir: Path, hard_tests: set):
    """Save the hard test manifest."""
    manifest = oracle_dir / "hard_tests.json"
    with open(manifest, "w") as f:
        json.dump(sorted(hard_tests), f, indent=2)


def promote_to_hard(oracle_dir: Path, test_ids: list):
    """Promote soft tests to hard tests after they pass consistently."""
    hard = load_hard_tests(oracle_dir)
    hard.update(test_ids)
    save_hard_tests(oracle_dir, hard)
    print(f"SAGE_PROMOTE: {len(test_ids)} tests promoted to hard: {', '.join(test_ids)}")


def _normalize_test_id(test_id: str) -> str:
    """Normalize a test node ID to 'filename::qualname' for comparison."""
    parts = test_id.split("::")
    file_part = os.path.basename(parts[0]) if parts else ""
    rest = "::".join(parts[1:])
    return f"{file_part}::{rest}" if rest else file_part


def _is_hard_test(test_id: str, hard_tests: set) -> bool:
    """Check if a test ID matches any entry in the hard test set."""
    norm_id = _normalize_test_id(test_id)
    for h in hard_tests:
        if _normalize_test_id(h) == norm_id:
            return True
    return False


def run_tests(oracle_dir: Path, solution_path: Path = None, verbose: bool = False):
    """Run all tests in the oracle directory and report structured results."""
    start_time = time.time()

    if not oracle_dir.exists():
        print(f"SAGE_ERROR: Oracle directory '{oracle_dir}' not found.")
        print("Run sage_init.py first or create eval_oracle/ with test files.")
        sys.exit(1)

    test_files = list(oracle_dir.glob("test_*.py"))
    if not test_files:
        print(f"SAGE_ERROR: No test files found in '{oracle_dir}'.")
        sys.exit(1)

    # Set solution path in environment so tests can import it
    env = os.environ.copy()
    if solution_path:
        env["SAGE_SOLUTION"] = str(solution_path.resolve())
        # Add solution's parent to PYTHONPATH
        parent = str(solution_path.resolve().parent)
        env["PYTHONPATH"] = parent + os.pathsep + env.get("PYTHONPATH", "")

    # Run pytest with JSON report
    json_report = oracle_dir / ".sage_report.json"
    cmd = [
        sys.executable, "-m", "pytest",
        str(oracle_dir),
        f"--json-report", f"--json-report-file={json_report}",
        "--tb=short",
        "-q",
    ]
    if verbose:
        cmd.append("-v")

    result = subprocess.run(cmd, capture_output=True, text=True, env=env)
    elapsed = time.time() - start_time

    # Parse results
    hard_tests = load_hard_tests(oracle_dir)
    total = 0
    passed = 0
    failed_details = []
    hard_passed = 0
    hard_total = 0
    soft_passed = 0
    soft_total = 0

    if json_report.exists():
        with open(json_report) as f:
            report = json.load(f)

        for test in report.get("tests", []):
            test_id = test["nodeid"]
            outcome = test["outcome"]
            total += 1

            is_hard = _is_hard_test(test_id, hard_tests)
            if is_hard:
                hard_total += 1
            else:
                soft_total += 1

            if outcome == "passed":
                passed += 1
                if is_hard:
                    hard_passed += 1
                else:
                    soft_passed += 1
            else:
                # Collect failure info
                msg = ""
                if "call" in test and "longrepr" in test["call"]:
                    msg = test["call"]["longrepr"]
                elif "longrepr" in test:
                    msg = str(test["longrepr"])
                # Truncate long messages
                if len(msg) > 200:
                    msg = msg[:200] + "..."
                failed_details.append((test_id, msg, is_hard))
        # Clean up
        json_report.unlink(missing_ok=True)
    else:
        print("SAGE_ERROR: JSON report not generated. Install pytest-json-report: pip install pytest-json-report")
        print(f"SAGE_RESULT: pass=?/? hard=?/? soft=?/? time={elapsed:.2f}s rate=N/A")
        print("SAGE_STATUS: ERROR")
        if verbose:
            print(result.stdout)
            print(result.stderr)
        sys.exit(1)

    # Output structured results
    failed = total - passed
    pass_rate = passed / total if total > 0 else 0

    print(f"SAGE_RESULT: pass={passed}/{total} hard={hard_passed}/{hard_total} soft={soft_passed}/{soft_total} time={elapsed:.2f}s rate={pass_rate:.2%}")

    if failed_details:
        # Report hard test failures first (these are regressions)
        hard_failures = [(tid, msg) for tid, msg, is_hard in failed_details if is_hard]
        soft_failures = [(tid, msg) for tid, msg, is_hard in failed_details if not is_hard]

        if hard_failures:
            print(f"SAGE_REGRESSION: {len(hard_failures)} hard test(s) failed!")
            for tid, msg in hard_failures:
                print(f"SAGE_FAIL_HARD: {tid} - {msg}")

        for tid, msg in soft_failures:
            print(f"SAGE_FAIL: {tid} - {msg}")

    if failed == 0:
        print("SAGE_STATUS: ALL_PASS")
    elif any(is_hard for _, _, is_hard in failed_details):
        print("SAGE_STATUS: REGRESSION")
    else:
        print("SAGE_STATUS: PARTIAL")

    # Return results dict for caller
    if failed == 0:
        exit_code = 0
    elif any(is_hard for _, _, is_hard in failed_details):
        exit_code = 2
    else:
        exit_code = 1

    return {
        "exit_code": exit_code,
        "passed": passed,
        "total": total,
        "pass_rate": pass_rate,
    }


def append_results_tsv(results_file: Path, experiment_tag: str, pass_rate: float,
                        passed: int, total: int, notes: str = ""):
    """Append a row to results.tsv."""
    if not results_file.exists():
        with open(results_file, "w") as f:
            f.write("timestamp\texperiment\tpass_rate\tpassed\ttotal\tnotes\n")
    with open(results_file, "a") as f:
        ts = time.strftime("%Y-%m-%d %H:%M:%S")
        f.write(f"{ts}\t{experiment_tag}\t{pass_rate:.4f}\t{passed}\t{total}\t{notes}\n")


def main():
    parser = argparse.ArgumentParser(description="SAGE Evaluation Runner")
    parser.add_argument("--oracle-dir", default="eval_oracle", help="Directory containing test files")
    parser.add_argument("--solution", default=None, help="Path to solution file(s)")
    parser.add_argument("--verbose", "-v", action="store_true", help="Verbose output")
    parser.add_argument("--promote", nargs="+", help="Promote test IDs from soft to hard")
    parser.add_argument("--tag", default=None, help="Experiment tag for results.tsv logging")
    parser.add_argument("--results-file", default="results.tsv", help="Path to results TSV file")
    args = parser.parse_args()

    oracle_dir = Path(args.oracle_dir)

    if args.promote:
        promote_to_hard(oracle_dir, args.promote)
        return

    solution = Path(args.solution) if args.solution else None
    result = run_tests(oracle_dir, solution, args.verbose)

    if args.tag:
        append_results_tsv(
            Path(args.results_file),
            args.tag,
            result["pass_rate"],
            result["passed"],
            result["total"],
        )

    sys.exit(result["exit_code"])


if __name__ == "__main__":
    main()
