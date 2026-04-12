# SAGE Agent Skill — Building Plan

## Context

This plan was developed by studying Karpathy's [autoresearch](https://github.com/karpathy/autoresearch) architecture and generalizing it according to the SAGE framework described in our position paper.

### What autoresearch teaches us

Autoresearch is, as WecoAI summarized, **a prompt** — a single `program.md` file that instructs a coding agent to follow an optimization loop. Its structure is:

- **program.md** — instructions for the agent (the "research org code")
- **train.py** — the single file the agent modifies
- **prepare.py** — fixed infrastructure (data, evaluation, utilities)
- **results.tsv** — experiment log

The loop: edit → run → evaluate → keep/discard → repeat.

### How SAGE differs

SAGE generalizes autoresearch in three ways:

1. **Arbitrary problem domains** (not just ML training) — the user brings their own problem
2. **Compositional evaluation** (not a single metric) — multiple test cases, not one number
3. **Human decision points** (not fully autonomous) — the skill pauses for human judgment at defined moments

---

## Architecture

Two deliverables: a **standalone repo** (like autoresearch) and a **Claude Code plugin/skill** (like K-Dense). The repo is the primary artifact; the skill is a wrapper that makes it discoverable.

### Repo Structure

```
sage/
├── README.md                  # Project overview, quickstart, philosophy
├── SKILL.md                   # Agent instructions (the "program.md" equivalent)
├── sage_runner.py             # Evaluation harness — discovers & runs tests, reports results
├── sage_init.py               # Project scaffolding — creates eval_oracle/, solution files
├── results.tsv                # Experiment log (created at runtime)
├── .gitignore
├── pyproject.toml
├── examples/
│   └── sorting/               # Example: build a sorting algorithm from tests only
│       ├── eval_oracle/
│       │   ├── test_basic.py
│       │   ├── test_performance.py
│       │   └── hard_tests.json
│       └── solution.py        # Starting point (empty stub)
└── .claude-plugin/            # Claude Code plugin metadata
    └── manifest.json
```

---

## Key Files — What Each Does

### SKILL.md — The Heart

Like autoresearch's `program.md` but generalized. Instructs the agent through four phases:

- **Phase 0 (Setup):** Read project, verify eval_oracle exists, establish baseline, pause for human confirmation
- **Phase 1 (Narrowing):** Propose 2–3 approaches, implement prototypes, run against oracle, **pause for human selection**
- **Phase 2 (Synthesis Loop):** Edit → run sage_runner.py → keep/discard → repeat. **Pause on budget exhaustion, regressions, or objective conflicts**
- **Phase 3 (Living Test Suite):** When user reports an issue, agent proposes a new test case, **pauses for human approval**, then re-enters synthesis loop

Decision points are explicit: "Stop and present results to the human. Do not proceed until you receive confirmation."

### sage_runner.py — The Evaluation Harness

- Discovers all test files in `eval_oracle/`
- Runs them via pytest with JSON reporting
- Reports structured grep-able output:
  ```
  SAGE_RESULT: pass=8/10 hard=5/5 soft=3/5 time=0.23s rate=80.00%
  SAGE_FAIL: test_edge_empty_input - AssertionError: expected [] got None
  SAGE_STATUS: PARTIAL
  ```
- Classifies tests as hard (locked) or soft (active) based on `hard_tests.json` manifest
- Supports promotion: `python sage_runner.py --promote "test_id"`

### sage_init.py — Project Scaffolding

- Creates `eval_oracle/` directory with template test files
- Creates a minimal `solution.py` stub
- Creates `results.tsv` with header
- Creates empty `hard_tests.json`

---

## The SAGE Loop — Detailed Specification

### Phase 0: Setup
1. Read all files in the project for context
2. Check eval_oracle/ exists and contains test files
3. If not, run sage_init.py or ask user to create test cases
4. Run sage_runner.py to establish baseline
5. Record baseline in results.tsv
6. **⏸ DECISION POINT:** Confirm setup with human → wait for go-ahead

### Phase 1: Solution Space Narrowing
1. Read eval_oracle/ tests to understand what success looks like
2. Propose 2–3 solution approaches (describe each briefly)
3. Implement minimal prototype of each in separate git branches
4. Run sage_runner.py for each prototype
5. Present results table to human
6. **⏸ DECISION POINT:** Wait for human to select approach
7. Merge selected branch

### Phase 2: Synthesis Loop
1. Create experiment branch
2. Modify solution code with an experimental improvement
3. Run: `python sage_runner.py > run.log 2>&1`
4. Read results: `grep "^SAGE_" run.log`
5. Decision logic:
   - **REGRESSION (hard test failed)** → immediately revert, no exceptions
   - **Pass rate improved** → git commit, record in results.tsv, continue
   - **Equal or worse** → git reset, try different approach
   - **ALL_PASS** → **⏸ DECISION POINT:** Present solution for acceptance
   - **Stuck (3+ iterations no improvement)** → **⏸ DECISION POINT:** Present options
   - **Objective conflict** → **⏸ DECISION POINT:** Present tradeoff

### Phase 3: Living Test Suite
1. User reports a problem
2. Agent proposes a new test case
3. **⏸ DECISION POINT:** Human approves/rejects proposed test
4. If approved, add to eval_oracle/ as soft test
5. Re-enter Phase 2 if current solution fails new test
6. Promote to hard once consistently passing

---

## Differences From Autoresearch

| Aspect | Autoresearch | SAGE Skill |
|--------|-------------|------------|
| Domain | ML training only | Any evaluable problem |
| Eval | Single scalar (val_bpb) | Multiple test cases (pytest) |
| File scope | Single file (train.py) | Any files |
| Human role | Zero (fully autonomous) | Balanced (decision points) |
| Test evolution | Fixed metric | Living test suite (hard/soft) |
| Setup | Manual (clone + prepare.py) | sage_init.py scaffolding |
| Output format | val_bpb: grep line | SAGE_RESULT: structured output |

---

## Design Decisions

- **pytest** for the test runner (rich ecosystem, widely understood)
- **Both** standalone repo + Claude Code plugin
- **Balanced** automation — pause at every defined decision point
- **Structured output** matching autoresearch's grep-able pattern (SAGE_RESULT:, SAGE_FAIL:, etc.)
- **Hard/soft test classification** for monotonic progress guarantee

---

## Build Order

1. **sage_runner.py** — build and test the evaluation harness first (it's the foundation)
2. **sage_init.py** — project scaffolding
3. **SKILL.md** — the agent instructions (the core, hardest to get right)
4. **examples/sorting/** — a complete working example to validate the loop
5. **README.md** — project documentation
6. **.claude-plugin/** — plugin manifest for Claude Code
7. **.gitignore**, **pyproject.toml** — housekeeping
8. End-to-end test on the sorting example

---

## Verification Performed

All components were tested end-to-end with the sorting example:

- ✅ `sage_runner.py` with empty solution → `SAGE_RESULT: pass=0/10 hard=0/0 soft=0/10`
- ✅ `sage_runner.py` with correct solution → `SAGE_RESULT: pass=10/10 hard=2/2 soft=8/8`
- ✅ Hard test promotion → `hard_tests.json` updated correctly
- ✅ Hard/soft classification in output → verified suffix-matching works across path prefixes
- ✅ `sage_init.py` → creates proper directory structure with templates
- ✅ Validation passed for docx generation of the companion paper
