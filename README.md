# SAGE — Success-driven Autonomous Generation Engine

**Define success. The agent discovers everything else.**

SAGE is a framework for LLM-driven algorithm synthesis. You write test cases that define what a correct solution looks like. An LLM agent autonomously generates, evaluates, and iteratively refines a working solution — pausing at key decision points for your judgment.

Inspired by [Karpathy's autoresearch](https://github.com/karpathy/autoresearch), which demonstrated that an LLM agent can improve code overnight against a fixed metric. SAGE generalizes this pattern: any problem domain, compositional evaluation, and a living test suite that evolves with real-world usage.

## How It Works

```
You define success          Agent discovers the solution
     (tests)         →      (code)
        ↑                        ↓
        └── Living test suite ←──┘
            (real-world feedback)
```

**Phase 1:** You write test cases. The agent proposes 2–3 approaches, runs prototypes, you pick the best one.

**Phase 2:** The agent iterates: modify code → run tests → keep if improved, discard if not. Repeats until all tests pass.

**Phase 3:** Users report issues → agent proposes new test cases → you approve → agent fixes the solution. The definition of success evolves.

At every step, **you judge, the agent proposes**. You never specify how to solve the problem. You only define what correct looks like.

## Quick Start

```bash
# Install dependencies
pip install pytest pytest-json-report

# Initialize a new project
python sage_init.py --name my-project --dir my-project/

# Edit the test cases to define your problem
# (this is the ONLY thing you need to specify)
vim my-project/eval_oracle/test_basic.py

# Point your LLM agent at SKILL.md and start
# Claude Code:
#   "Read SKILL.md and start a SAGE session for this project"
# Or any agent that can read markdown instructions
```

## Try the Sorting Example

```bash
cd examples/sorting/

# See what "success" looks like (the tests)
cat eval_oracle/test_basic.py

# See the empty solution the agent will build
cat solution.py

# Run the evaluation (everything fails — no solution yet)
python ../../sage_runner.py --oracle-dir eval_oracle

# Now point your agent at SKILL.md and let it build the solution
```

## Project Structure

```
your-project/
├── SKILL.md              # Agent instructions (read this first)
├── sage_runner.py         # Evaluation harness
├── sage_init.py           # Project scaffolding
├── eval_oracle/           # Your test cases (the definition of success)
│   ├── test_basic.py      # Functional tests
│   ├── test_performance.py # Performance constraints
│   └── hard_tests.json    # Locked tests (must never regress)
├── solution.py            # What the agent builds
└── results.tsv            # Experiment log
```

## The Three Core Ideas

### 1. Knowledge Extraction
LLMs contain vast knowledge across every domain. SAGE extracts this knowledge into readable, testable, deterministic code — not chat responses.

### 2. Recursive Judge Principle
At every decision point, the agent proposes options with evidence and you select. You never design the solution; you evaluate demonstrated alternatives.

### 3. Living Test Suite
Tests start small and grow. Users report issues → new test cases are proposed → you approve → the agent fixes the solution. The definition of success evolves with real-world usage.

## Key Differences from Autoresearch

| | Autoresearch | SAGE |
|---|---|---|
| **Domain** | ML training | Any evaluable problem |
| **Eval** | Single scalar (val_bpb) | Multiple test cases |
| **Human role** | Zero (fully autonomous) | Judge at decision points |
| **Test evolution** | Fixed metric | Living test suite |
| **Goal** | Maximum autonomy | Knowledge extraction + human growth |

Both are valuable. Autoresearch is the right tool for fast autonomous optimization. SAGE is the right tool when you want readable, auditable solutions and evolving evaluation.

## Citation

If you use SAGE in your research:

```bibtex
@article{sage2026,
  title={SAGE: Success-driven Autonomous Generation Engine},
  subtitle={A Framework for LLM-Driven Algorithm Synthesis},
  year={2026},
  note={Position Paper}
}
```

## License

MIT
