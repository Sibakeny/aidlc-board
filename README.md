# aidlc-board

A Kiro Crew app that shows AI-DLC's questions as a form, so a team can read and
answer them without opening the Markdown files. What it is for, and what comes
next, is in [docs/spec.md](docs/spec.md).

## What it does today

- Pick a project. The page lists that project's AI-DLC question files
  (`aidlc/**/<stage>-questions.md`) and how many questions wait for an answer.
- Each question is a card: pick an option (several where the question says
  "select all that apply"), add free text, save.
- Saving rewrites that question's `[Answer]:` line and nothing else.
- The page says how AI-DLC is set up in the project: set up or not, the default
  scope, the model preset, and each agent's model and effort.

## How it is put together

| Part | Where | Job |
|---|---|---|
| Page | `ui/src/` | React. Built to `ui/dist/index.mjs`, which is committed: Kiro Crew loads that file. |
| Backend | `backend/server.py` | Listens on `127.0.0.1` only. Kiro Crew forwards `/apps/aidlc-board/api/<path>` to it as `/api/<path>`. |
| Question files | `backend/questions.py` | Reads a question file and changes one answer line. No file or network access of its own. |
| Project files | `backend/records.py` | Finds, reads and writes question files, only inside `<project>/aidlc/`. |
| Setup state | `backend/aidlc_cli.py` | Runs a fixed list of read-only `aidlc` commands in the project folder, without a shell, and reads what they print. |
| Caller check | `backend/proxy_auth.py` | Accepts only requests Kiro Crew signed. Answering a question and running `aidlc` also need the person's own dashboard session, so an agent cannot do either through the app. |

The page gets `@kirocrew/app-sdk` and React from the dashboard at run time; they are not installed from npm.

## Check

One command says pass or fail. CI runs the same one.

```bash
bash scripts/check.sh
```

It type-checks, tests and builds the page, runs the Python tests, and validates the agent specs.

## Install

```bash
kirocrew app install /path/to/aidlc-board
kirocrew app enable aidlc-board
```

Kiro Crew asks you to trust the app before it is enabled: the backend runs on your machine.
