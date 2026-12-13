"""A stand-in for the `aidlc` tool: a small program that answers from recorded output.

`fake_aidlc(folder, state)` writes an executable that prints the recorded output
for the command it is given and notes how it was called, so a test can check
the exact arguments, the working folder and the environment. A command named in
`slow` answers correctly, but only after SLOW_SECONDS. A command changed to
None fails and prints nothing.
"""
import json
import os
import stat
import sys
from pathlib import Path

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "aidlc"
SLOW_SECONDS = 30

_PROGRAM = '''#!{python}
import json, os, sys, time
calls = {calls!r}
with open(calls, "a", encoding="utf-8") as log:
    log.write(json.dumps({{"argv": sys.argv[1:], "cwd": os.getcwd(), "env": sorted(os.environ), "stdin": sys.stdin.read()}}) + "\\n")
answers = {answers!r}
command = " ".join(sys.argv[1:])
answer = answers.get(command)
if answer is None:
    sys.stderr.write("unknown command\\n")
    sys.exit(2)
if command in {slow!r}:
    time.sleep({seconds!r})
sys.stdout.write(answer)
'''


def recorded(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def answers_for(state: str) -> dict:
    """What the tool prints for each command, in one of the recorded states."""
    return {
        "version --json": recorded("version.json"),
        "config flags --show --json": recorded(f"{state}-flags.json"),
        "config models --show --json": recorded(f"{state}-models.json"),
    }


def fake_aidlc(folder: Path, state: str = "chosen", slow: tuple[str, ...] = (), **changes: str | None) -> tuple[str, Path]:
    """Write the stand-in into `folder`; return its path and the file its calls are noted in."""
    calls = folder / "aidlc-calls.jsonl"
    program = folder / "aidlc"
    answers = {**answers_for(state), **changes}
    text = _PROGRAM.format(python=sys.executable, calls=str(calls), answers=answers, slow=tuple(slow), seconds=SLOW_SECONDS)
    program.write_text(text, encoding="utf-8")
    program.chmod(program.stat().st_mode | stat.S_IXUSR)
    return str(program), calls


def calls_made(calls: Path) -> list[dict]:
    if not calls.exists():
        return []
    return [json.loads(line) for line in calls.read_text(encoding="utf-8").splitlines()]
