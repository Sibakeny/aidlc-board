"""A stand-in for the `aidlc` tool: a small program that answers from recorded output.

`fake_aidlc(folder, state)` writes an executable that prints the recorded output
for the command it is given and notes how it was called, so a test can check
the exact arguments, the working folder and the environment.

- A command named in `slow` answers correctly, but only after SLOW_SECONDS.
- A command changed to None fails and prints nothing.
- `then` names what other commands print once a command has run, the way a
  change shows in what the tool reports afterwards. A command the tool refuses
  (its answer carries a `code` other than 0) changes nothing.

Like the tool, it exits with the `code` of the answer it prints.
"""
import json
import stat
import sys
from pathlib import Path
from unittest import mock

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "aidlc"
SLOW_SECONDS = 30
# The time a test gives the reads around a change, where it is not that limit it looks at.
ROOMY_SECONDS = 20
SHOW_FLAGS = "config flags --show --json"
SHOW_MODELS = "config models --show --json"
SET_SCOPE = "config flags --default-scope {} --project --yes --json"
SET_PRESET = "config models --preset {} --project --yes --json"
PLAN = "config --harness {} --dry-run --yes --json"
APPLY = "config --harness {} --plan-token {} --yes --json"

_PROGRAM = '''#!{python}
import json, os, sys, time
calls, changed = {calls!r}, {changed!r}
with open(calls, "a", encoding="utf-8") as log:
    log.write(json.dumps({{"argv": sys.argv[1:], "cwd": os.getcwd(), "env": sorted(os.environ), "stdin": sys.stdin.read()}}) + "\\n")
answers = {answers!r}
later = {{}}
if os.path.exists(changed):
    with open(changed, encoding="utf-8") as kept:
        later = json.load(kept)
answers.update(later)
command = " ".join(sys.argv[1:])
answer = answers.get(command)
if answer is None:
    sys.stderr.write("unknown command\\n")
    sys.exit(2)
if command in {slow!r}:
    time.sleep({seconds!r})
try:
    code = int(json.loads(answer).get("code", 0))
except (AttributeError, TypeError, ValueError):
    code = 0
then = {then!r}.get(command)
if then and code == 0:
    later.update(then)
    with open(changed, "w", encoding="utf-8") as kept:
        json.dump(later, kept)
sys.stdout.write(answer)
sys.exit(code)
'''


def recorded(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def unhurried(cli_module):
    """A patch of `aidlc_cli` that gives the reads around a change room.

    The stand-in is a Python program, and each read of the state starts three of
    them side by side. On a busy machine that can take longer than the few seconds
    the backend gives such a read, and a test would fail with nothing wrong. The
    tests of that limit set their own.
    """
    return mock.patch.object(cli_module, "CHANGE_READ_SECONDS", ROOMY_SECONDS)


def answers_for(state: str) -> dict:
    """What the tool prints for each command, in one of the recorded states."""
    return {
        "version --json": recorded("version.json"),
        SHOW_FLAGS: recorded(f"{state}-flags.json"),
        SHOW_MODELS: recorded(f"{state}-models.json"),
    }


def fake_aidlc(
    folder: Path, state: str = "chosen", slow: tuple[str, ...] = (), then: dict[str, dict[str, str]] | None = None, **changes: str | None
) -> tuple[str, Path]:
    """Write the stand-in into `folder`; return its path and the file its calls are noted in."""
    calls = folder / "aidlc-calls.jsonl"
    program = folder / "aidlc"
    changed = folder / "aidlc-changed.json"
    changed.unlink(missing_ok=True)  # a new stand-in starts in its own state, not where the last one ended
    text = _PROGRAM.format(
        python=sys.executable,
        calls=str(calls),
        changed=str(changed),
        answers={**answers_for(state), **changes},
        slow=tuple(slow),
        seconds=SLOW_SECONDS,
        then=then or {},
    )
    program.write_text(text, encoding="utf-8")
    program.chmod(program.stat().st_mode | stat.S_IXUSR)
    return str(program), calls


def choosing_aidlc(folder: Path, state: str = "fresh", **changes: str | None) -> tuple[str, Path]:
    """A stand-in that records the scope `poc` and the preset `minimal` the way the tool did.

    Afterwards it reports the recorded "chosen" state. It refuses the scope
    `workshop`, as the tool did in a project that does not have that scope.
    """
    chosen = answers_for("chosen")
    answers = {
        SET_SCOPE.format("poc"): recorded("set-scope.json"),
        SET_PRESET.format("minimal"): recorded("set-preset.json"),
        SET_SCOPE.format("workshop"): recorded("refused-scope.json"),
        **changes,
    }
    then = {SET_SCOPE.format("poc"): {SHOW_FLAGS: chosen[SHOW_FLAGS]}, SET_PRESET.format("minimal"): {SHOW_MODELS: chosen[SHOW_MODELS]}}
    return fake_aidlc(folder, state, then=then, **answers)


def plan_token(name: str = "plan-install.json") -> str:
    """The token the tool gave the recorded plan."""
    return json.loads(recorded(name))["data"]["planToken"]


def installing_aidlc(folder: Path, state: str = "absent", **changes: str | None) -> tuple[str, Path]:
    """A stand-in that plans a set-up for `claude` and applies that plan, the way the tool did.

    It starts in a folder without AI-DLC and afterwards reports the recorded
    "fresh" state. It knows the plan by the token it gave it, and no other.
    """
    fresh = answers_for("fresh")
    apply = APPLY.format("claude", plan_token())
    answers = {PLAN.format("claude"): recorded("plan-install.json"), apply: recorded("install.json"), **changes}
    then = {apply: {SHOW_FLAGS: fresh[SHOW_FLAGS], SHOW_MODELS: fresh[SHOW_MODELS]}}
    return fake_aidlc(folder, state, then=then, **answers)


def calls_made(calls: Path) -> list[dict]:
    if not calls.exists():
        return []
    return [json.loads(line) for line in calls.read_text(encoding="utf-8").splitlines()]


def changing(calls: Path) -> list[list[str]]:
    """The calls that were not one of the read-only commands, as argument lists."""
    reading = [["version", "--json"], SHOW_FLAGS.split(), SHOW_MODELS.split()]
    return [call["argv"] for call in calls_made(calls) if call["argv"] not in reading]
