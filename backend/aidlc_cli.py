"""Ask the `aidlc` command line tool how a project is set up, and record choices in it.

Only the commands written in this file are run: no shell, and the project
folder is the working folder.

- COMMANDS only read. Nothing from a request is in their arguments. They run
  side by side.
- CHANGES record one choice each. The one word a request adds is a value from
  the list beside the command; any other value is refused before anything runs.

`read_state` and `read_result` turn what the tool printed into what the page
shows, and need no `aidlc` to do it.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import threading
from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import records

COMMANDS: dict[str, tuple[str, ...]] = {
    "version": ("version", "--json"),
    "flags": ("config", "flags", "--show", "--json"),
    "models": ("config", "models", "--show", "--json"),
}
TIMEOUT_SECONDS = 20
MAX_OUTPUT_BYTES = 1024 * 1024
SCOPE_KEY = "AWS_AIDLC_DEFAULT_SCOPE"

# The scopes AI-DLC ships (2.11.3), lightest first, and its model presets.
SCOPES = ("express", "poc", "bugfix", "refactor", "security-patch", "mvp", "feature", "infra", "classic", "workshop", "enterprise")
PRESETS = ("thorough", "balanced", "minimal")
# setting: (the values it may take, the command before the value, the command after it).
# `--project` writes the team's settings in the project, never this machine's.
CHANGES: dict[str, tuple[tuple[str, ...], tuple[str, ...], tuple[str, ...]]] = {
    "scope": (SCOPES, ("config", "flags", "--default-scope"), ("--project", "--yes", "--json")),
    "preset": (PRESETS, ("config", "models", "--preset"), ("--project", "--yes", "--json")),
}
MAX_MESSAGE_LENGTH = 500

# Kiro Crew's proxy gives up on a request after 30 seconds. Recording choices
# takes the longest: wait for a change in progress, read, change, read again.
# The limits below keep even the slowest of that inside the proxy's limit, so
# the person gets this backend's answer and not the proxy's "timeout".
GATEWAY_SECONDS = 30
CHANGE_WAIT_SECONDS = 2
CHANGE_READ_SECONDS = 4
CHANGE_TIMEOUT_SECONDS = 8

# What the tool gets from this backend's environment: where programs, the
# person's folders and the tool's own settings are. The app's own secret is not
# among them, and neither is any AIDLC_ switch. The two KIROCREW names let
# Kiro Crew stop the tool with the backend.
KEPT_ENVIRONMENT = (
    "PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "LC_CTYPE", "TMPDIR",
    "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME",
    "SYSTEMROOT", "PATHEXT", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP",
    "KIROCREW_SPAWNED", "KIROCREW_SPAWN_INSTANCE",
)
USUAL_PLACES = ("~/.local/bin/aidlc",)


class NotSetUp(Exception):
    """A choice cannot be recorded: AI-DLC is not known to be set up in the project."""


class Busy(Exception):
    """A choice cannot be recorded now: another change is still being recorded."""


class Cli:
    """The `aidlc` tool on this machine, if there is one."""

    def __init__(self, executable: str | None = None):
        self._executable = executable
        self._changing = threading.Lock()  # one change at a time

    def executable(self) -> str | None:
        if self._executable:
            return self._executable if os.access(self._executable, os.X_OK) else None
        found = shutil.which("aidlc")
        if found:
            return found
        for place in USUAL_PLACES:
            path = os.path.expanduser(place)
            if os.path.isfile(path) and os.access(path, os.X_OK):
                return path
        return None

    def state(self, project: str) -> dict:
        """How the project is set up, as far as `aidlc` can say."""
        return self._state(self.executable(), records.project_folder(project))

    def choose(self, project: str, choices: Mapping[str, object]) -> dict:
        """Record the person's choices in the project; say how each went and how it is set up now.

        Each choice is one command from CHANGES. A value that is not on its
        list is refused here, before anything is run.
        """
        wanted = _listed(choices)
        folder = records.project_folder(project)
        if not self._changing.acquire(timeout=CHANGE_WAIT_SECONDS):
            raise Busy("another change is still being recorded")
        try:
            executable = self.executable()
            if executable is None or self._state(executable, folder, CHANGE_READ_SECONDS)["installed"] is not True:
                raise NotSetUp("AI-DLC is not known to be set up in this project")
            results = []
            for setting, value in wanted.items():
                _, before, after = CHANGES[setting]
                printed = self._output(executable, (*before, value, *after), folder, CHANGE_TIMEOUT_SECONDS)
                results.append({"setting": setting, "value": value, **read_result(printed)})
            return {"results": results, "state": self._state(executable, folder, CHANGE_READ_SECONDS)}
        finally:
            self._changing.release()

    def _state(self, executable: str | None, folder: Path, seconds: float | None = None) -> dict:
        if executable is None:
            return read_state({})
        seconds = TIMEOUT_SECONDS if seconds is None else seconds
        # Side by side: one command that hangs costs its own time limit, not three.
        with ThreadPoolExecutor(max_workers=len(COMMANDS)) as pool:
            outputs = pool.map(lambda name: self._output(executable, COMMANDS[name], folder, seconds), COMMANDS)
            return read_state(dict(zip(COMMANDS, outputs)))

    def _output(self, executable: str, command: tuple[str, ...], folder: Path, seconds: float) -> str | None:
        """What a command printed, or None when it could not be run, hung or printed too much."""
        environment = {key: os.environ[key] for key in KEPT_ENVIRONMENT if key in os.environ}
        environment["NO_COLOR"] = "1"
        try:
            done = subprocess.run(
                [executable, *command],
                cwd=folder,
                env=environment,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                timeout=seconds,
                check=False,
            )
        except (OSError, subprocess.SubprocessError):
            return None
        if len(done.stdout) > MAX_OUTPUT_BYTES:
            return None
        return done.stdout.decode("utf-8", errors="replace")


def _listed(choices: Mapping[str, object]) -> dict[str, str]:
    """The choices, each a value from its own list, in the order they are recorded."""
    if not isinstance(choices, Mapping) or not choices or not set(choices) <= set(CHANGES):
        raise records.BadRequest("choose a scope, a preset, or both")
    for setting, value in choices.items():
        # `in` on a tuple of words: only a word that is on the list, whole, passes.
        if not isinstance(value, str) or value not in CHANGES[setting][0]:
            raise records.BadRequest(f"the {setting} is not one of: {', '.join(CHANGES[setting][0])}")
    return {setting: str(choices[setting]) for setting in CHANGES if setting in choices}


def read_result(printed: str | None) -> dict:
    """How one change went, from what the tool printed.

    `ok` is the tool's own word: True when it recorded the choice, False when
    it refused, and None when its answer could not be read, so nothing is
    claimed either way.
    """
    answer = _object(printed)
    if answer is None or not isinstance(answer.get("ok"), bool):
        return {"ok": None, "message": ""}
    return {"ok": answer["ok"], "message": (_text(answer.get("message")) or "")[:MAX_MESSAGE_LENGTH]}


def read_state(outputs: Mapping[str, str | None]) -> dict:
    """The setup state from what the commands printed. No output at all means no tool.

    `installed` is whether AI-DLC is set up in the project: the tool then names
    the harness it is set up for. It is None when no answer says either way.
    `problems` lists the commands whose output could not be read, so a missing
    fact is not mistaken for "not set up" or "not chosen".
    """
    found = bool(outputs)
    version = _object(outputs.get("version"))
    flags = _answer(outputs.get("flags"))
    models = _answer(outputs.get("models"))
    problems = [name for name, read in (("version", version), ("flags", flags), ("models", models)) if found and read is None]
    said = {_set_up(flags), _set_up(models)}
    installed = False if not found else True if True in said else False if False in said else None
    flags, models = flags or {}, models or {}

    harness = _text(flags.get("harness")) or _text(models.get("harness"))
    effective = flags.get("effective") if isinstance(flags.get("effective"), dict) else {}
    sources = flags.get("sources") if isinstance(flags.get("sources"), dict) else {}
    policy = models.get("policy") if isinstance(models.get("policy"), dict) else {}
    agents = models.get("effective") if isinstance(models.get("effective"), list) else []
    return {
        "cli": {"found": found, "version": _text((version or {}).get("binaryVersion"))},
        "installed": installed,
        "harness": harness,
        "scope": {"value": _text(effective.get(SCOPE_KEY)), "source": _text(sources.get(SCOPE_KEY)) or ""},
        "models": {
            "preset": _text(policy.get("preset")),
            "agents": [
                {name: _text(agent.get(name)) or "" for name in ("agent", "group", "model", "effort")}
                for agent in agents
                if isinstance(agent, dict) and _text(agent.get("agent"))
            ],
        },
        "problems": problems,
        # What the page may offer; `choose` takes nothing else.
        "choices": {setting: list(values) for setting, (values, _, _) in CHANGES.items()},
    }


def _object(output: str | None) -> dict | None:
    try:
        value = json.loads(output or "")
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def _answer(output: str | None) -> dict | None:
    """The `data` of an answer the tool marked ok, or None."""
    answer = _object(output)
    if answer is None or answer.get("ok") is not True or not isinstance(answer.get("data"), dict):
        return None
    return answer["data"]


def _set_up(data: dict | None) -> bool | None:
    """Whether an answer says AI-DLC is set up in the folder; None when it does not say."""
    if data is None:
        return None
    if data.get("harness") is None:
        return False
    return True if _text(data["harness"]) else None


def _text(value: object) -> str | None:
    return value if isinstance(value, str) and value else None
