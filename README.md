# Aidlc Board

A Kiro Crew app: Aidlc Board

## Installation

```bash
kirocrew app install /path/to/aidlc-board
kirocrew app enable aidlc-board
```

## Development

Edit agents, skills, and backend code. Changes to agents and skills
take effect on next agent invocation. Backend changes require restart.

## Cron jobs

Declare scheduled jobs under `crons` in `app.json`, with `"permissions": {"cron": true}`.
Each entry names `every` (seconds) or `cron_expr`, and one of: `agent` and `message`
for an agent turn, `command` for a shell command, or `script` as `"path.py:func"`, a
Python file in this app and the function to call (for example `"scripts/tick.py:run"`).
`script` takes a Python file only; a shell command goes in `command`.

## Structure

```
aidlc-board/
├── app.json              ← manifest
├── assets/
│   └── icon.png          ← store icon; replace this placeholder
├── agents/               ← agent definitions
│   └── sample-agent.json
├── skills/               ← skill files
│   └── sample-skill/
│       └── SKILL.md
├── backend/              ← optional backend (--backend)
│   └── server.py
├── ui/                   ← optional UI frontend (--ui)
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
│       └── App.tsx
└── README.md
```
