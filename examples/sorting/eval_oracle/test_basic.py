"""
Evaluation Oracle for sorting problem.

These tests define what a correct sorting solution looks like.
The SAGE agent must discover HOW to sort — we only specify WHAT correct sorting means.
"""
import sys
import os

sys.path.insert(0, os.environ.get("SAGE_SOLUTION", os.path.dirname(os.path.dirname(__file__))))
from solution import solve


class TestBasicSorting:
    """Core correctness tests."""

    def test_empty_list(self):
        assert solve([]) == []

    def test_single_element(self):
        assert solve([42]) == [42]

    def test_already_sorted(self):
        assert solve([1, 2, 3, 4, 5]) == [1, 2, 3, 4, 5]

    def test_reverse_sorted(self):
        assert solve([5, 4, 3, 2, 1]) == [1, 2, 3, 4, 5]

    def test_unsorted(self):
        assert solve([3, 1, 4, 1, 5, 9, 2, 6]) == [1, 1, 2, 3, 4, 5, 6, 9]

    def test_duplicates(self):
        assert solve([3, 3, 3, 1, 1, 2]) == [1, 1, 2, 3, 3, 3]

    def test_negative_numbers(self):
        assert solve([-3, -1, -4, -1, -5]) == [-5, -4, -3, -1, -1]

    def test_mixed_signs(self):
        assert solve([3, -1, 0, 2, -5]) == [-5, -1, 0, 2, 3]
