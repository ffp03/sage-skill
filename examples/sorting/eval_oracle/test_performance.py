"""
Performance constraints for the sorting solution.
"""
import sys
import os
import time
import random

sys.path.insert(0, os.environ.get("SAGE_SOLUTION", os.path.dirname(os.path.dirname(__file__))))
from solution import solve


class TestPerformance:
    """The solution must sort efficiently."""

    def test_large_list_time(self):
        """Must sort 10,000 elements in under 1 second."""
        data = list(range(10000, 0, -1))
        start = time.time()
        result = solve(data)
        elapsed = time.time() - start
        assert elapsed < 1.0, f"Too slow: {elapsed:.2f}s (limit: 1.0s)"
        assert result == sorted(data)

    def test_many_duplicates(self):
        """Sort should handle inputs with many duplicate values correctly."""
        data = [3, 1, 3, 1, 2, 2, 3, 1]
        result = solve(data)
        assert result == [1, 1, 1, 2, 2, 3, 3, 3]
