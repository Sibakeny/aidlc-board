"""Ask the `aidlc` command line tool how a project is set up.

Only the commands listed in COMMANDS are run, each exactly as written there:
no shell, and nothing from a request in the arguments. The project folder is
the working folder. All of them only read.

`read_state` turns what the commands printed into the setup state, and needs
no `aidlc` to do it.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
from collections.abc import Mapping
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

# What the tool gets from this backend's environment. The app's own secret is
# not among them. The two KIROCREW names let Kiro Crew stop the tool with the backend.
KEPT_ENVIRONMENT = (
    "PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "LC_CTYPE", "TMPDIR",
    "KIROCREW_SPAWNED", "KIROCREW_SPAWN_INSTANCE",
)
USUAL_PLACES = ("~/.local/bin/aidlc",)


class Cli:
    """The `aidlc` tool on this machine, if there is one."""

    def __init__(self, executable: str | None = None):
        self._executable = executable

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
        folder = records.project_folder(project)
        executable = self.executable()
        if executable is None:
            return read_state({})
        return read_state({name: self._output(executable, name, folder) for name in COMMANDS})

    def _output(self, executable: str, name: str, folder: Path) -> str | None:
        """What one of the listed commands printed, or None when it could not be run."""
        environment = {key: os.environ[key] for key in KEPT_ENVIRONMENT if key in os.environ}
        environment["NO_COLOR"] = "1"
        try:
            done = subprocess.run(
                [executable, *COMMANDS[name]],
                cwd=folder,
                env=environment,
                stdin=subprocess.DEVNULL,
                capture_output=True,
                timeout=TIMEOUT_SECONDS,
                check=False,
            )
        except (OSError, subprocess.SubprocessError):
            return None
        if len(done.stdout) > MAX_OUTPUT_BYTES:
            return None
        return done.stdout.decode("utf-8", errors="replace")


def read_state(outputs: Mapping[str, str | None]) -> dict:
    """The setup state from what the commands printed. No output at all means no tool.

    `installed` is whether AI-DLC is set up in the project: the tool then names
    the harness it is set up for. `problems` lists the commands whose output
    could not be read, so a missing fact is not mistaken for "not chosen".
    """
    found = bool(outputs)
    version = _object(outputs.get("version"))
    flags = _answer(outputs.get("flags"))
    models = _answer(outputs.get("models"))
    problems = [name for name, read in (("version", version), ("flags", flags), ("models", models)) if found and read is None]
    flags, models = flags or {}, models or {}

    harness = _text(flags.get("harness")) or _text(models.get("harness"))
    effective = flags.get("effective") if isinstance(flags.get("effective"), dict) else {}
    sources = flags.get("sources") if isinstance(flags.get("sources"), dict) else {}
    policy = models.get("policy") if isinstance(models.get("policy"), dict) else {}
    agents = models.get("effective") if isinstance(models.get("effective"), list) else []
    return {
        "cli": {"found": found, "version": _text((version or {}).get("binaryVersion"))},
        "installed": harness is not None,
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


def _text(value: object) -> str | None:
    return value if isinstance(value, str) and value else None
