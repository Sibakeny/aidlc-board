"""Ask the `aidlc` command line tool how a project is set up, set it up, and record choices in it.

Only the commands written in this file are run: no shell, and the project
folder is the working folder.

- COMMANDS only read. Nothing from a request is in their arguments. They run
  side by side.
- CHANGES record one choice each. The one word a request adds is a value from
  the list beside the command; any other value is refused before anything runs.
- PLAN and INSTALL set AI-DLC up in a project that has none. The one word a
  request adds is a harness from HARNESSES. PLAN writes nothing: the tool says
  what it would write and gives that plan a token. INSTALL applies that plan
  and no other; its token is the one the tool printed, never a word from a
  request.

`read_state`, `read_plan` and `read_result` turn what the tool printed into
what the page shows, and need no `aidlc` to do it.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import threading
import time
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

# The tools AI-DLC can be set up for, by the name `--harness` takes.
HARNESSES = ("claude", "codex", "copilot", "cursor", "kiro", "kiro-ide", "opencode")
# Two of the names are not one tool in every release, so each is offered only
# by a release where the name the page shows for it is true:
#   `kiro`      Kiro CLI on its v2 engine, up to 2.11.3. Later it is Kiro.
#   `kiro-ide`  Kiro (the IDE, and Kiro CLI on v3), from 2.11.0. Before, the IDE alone.
OFFERED_UP_TO = {"kiro": (2, 11, 3)}
OFFERED_FROM = {"kiro-ide": (2, 11, 0)}
VERSION = re.compile(r"([0-9]+)\.([0-9]+)\.([0-9]+)")
# `--yes` says the folder is meant: the person picked it as the project. It chooses nothing else.
PLAN = (("config", "--harness"), ("--dry-run", "--yes", "--json"))
INSTALL = (("config", "--harness"), ("--plan-token",), ("--yes", "--json"))
PLAN_TOKEN = re.compile(r"sha256:[0-9a-f]{64}")
PLAN_COUNTS = ("create", "update", "merge", "preserve", "remove", "conflict")
PLAN_KEPT_SECONDS = 600  # a plan older than this is asked for again
MAX_PLANS = 50
MAX_LISTED = 20
MAX_NAME_LENGTH = 200

# Kiro Crew's proxy gives up on a request after 30 seconds. Recording choices
# takes the longest: wait for a change in progress, read, change, read again.
# The limits below keep even the slowest of that inside the proxy's limit, so
# the person gets this backend's answer and not the proxy's "timeout".
GATEWAY_SECONDS = 30
CHANGE_WAIT_SECONDS = 2
CHANGE_READ_SECONDS = 4
CHANGE_TIMEOUT_SECONDS = 8
# Setting up is one command between two reads; it writes a few hundred files.
INSTALL_TIMEOUT_SECONDS = 12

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


class Stopped(Exception):
    """AI-DLC is not set up here now. `code` is the reason's short name, for the page.

    home_folder: the folder is the person's home folder, or one above it.
    inside_records: the folder is inside the `aidlc/` folder of a project that has AI-DLC.
    no_tool: there is no `aidlc` on this machine.
    already_set_up: AI-DLC is set up in the project already.
    state_unread: whether it is set up could not be read.
    no_plan: there is no plan to apply; the person has to look at one first.
    """

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


class Cli:
    """The `aidlc` tool on this machine, if there is one."""

    def __init__(self, executable: str | None = None, *, home: str | os.PathLike | None = None, clock=time.monotonic):
        self._executable = executable
        self._changing = threading.Lock()  # one change at a time
        self._home = home
        self._clock = clock
        # (project folder, harness) -> (the token the tool gave that plan, when). Never a word from a request.
        self._plans: dict[tuple[str, str], tuple[str, float]] = {}
        self._planning = threading.Lock()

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

    def plan(self, project: str, harness: str) -> dict:
        """What setting AI-DLC up for `harness` would write in the project. Nothing is written."""
        folder, executable = self._to_set_up(project, harness)
        self._not_set_up_yet(executable, folder, harness)
        before, after = PLAN
        printed = self._output(executable, (*before, harness, *after), folder, CHANGE_TIMEOUT_SECONDS)
        planned = read_plan(printed)
        token = _plan_token(printed) if planned["ready"] else None
        with self._planning:
            self._plans.pop((str(folder), harness), None)
            if token:
                while len(self._plans) >= MAX_PLANS:
                    self._plans.pop(next(iter(self._plans)))  # the oldest
                self._plans[(str(folder), harness)] = (token, self._clock())
        return {"harness": harness, **planned}

    def install(self, project: str, harness: str) -> dict:
        """Set AI-DLC up in the project for `harness`: apply the plan the person saw, and no other.

        The tool itself refuses a plan that no longer fits the folder, and one
        that would replace a file of the person's own.
        """
        folder, executable = self._to_set_up(project, harness)
        if not self._changing.acquire(timeout=CHANGE_WAIT_SECONDS):
            raise Busy("another change is still being recorded")
        try:
            self._not_set_up_yet(executable, folder, harness)
            with self._planning:
                token, since = self._plans.pop((str(folder), harness), (None, 0.0))
            if token is None or self._clock() - since > PLAN_KEPT_SECONDS:
                raise Stopped("no_plan", "look at what would be written first")
            before, flag, after = INSTALL
            printed = self._output(executable, (*before, harness, *flag, token, *after), folder, INSTALL_TIMEOUT_SECONDS)
            result = {"harness": harness, **read_result(printed), "notes": read_notes(printed)}
            return {"result": result, "state": self._state(executable, folder, CHANGE_READ_SECONDS)}
        finally:
            self._changing.release()

    def _to_set_up(self, project: str, harness: str) -> tuple[Path, str]:
        """The folder and the tool for setting up, once the harness is on the list and the folder may be written."""
        # `in` on a tuple of words: only a word that is on the list, whole, passes.
        if not isinstance(harness, str) or harness not in HARNESSES:
            raise records.BadRequest(f"the harness is not one of: {', '.join(HARNESSES)}")
        folder = records.project_folder(project)
        home = Path(os.path.realpath(self._home if self._home is not None else Path.home()))
        if folder == home or folder in home.parents:
            # In the home folder the files would be this person's settings for every project, not one project's.
            raise Stopped("home_folder", "AI-DLC is set up in a project folder, not in the home folder or one above it")
        if _inside_records(folder):
            raise Stopped("inside_records", "the folder is inside a project's aidlc folder, where AI-DLC keeps its records")
        executable = self.executable()
        if executable is None:
            raise Stopped("no_tool", "there is no aidlc tool on this machine")
        return folder, executable

    def _not_set_up_yet(self, executable: str, folder: Path, harness: str) -> None:
        state = self._state(executable, folder, CHANGE_READ_SECONDS)
        if state["installed"] is True:
            raise Stopped("already_set_up", "AI-DLC is set up in this project already")
        if state["installed"] is None:
            raise Stopped("state_unread", "whether AI-DLC is set up in this project could not be read")
        if harness not in state["harnesses"]:
            raise records.BadRequest(f"this aidlc offers: {', '.join(state['harnesses'])}")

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


def _inside_records(folder: Path) -> bool:
    """Whether the folder is a project's `aidlc/` folder, or anywhere under one.

    Told by what AI-DLC puts there, `spaces/`: a project that is itself called
    `aidlc` has its records one folder further down, and is let through. Where
    `aidlc` is a link, its target has another name: the `active-space` file tells it.
    """
    for place in (folder, *folder.parents):
        if not os.path.isdir(place / "spaces"):
            continue
        if os.path.isfile(place / "active-space"):
            return True
        try:
            # The same folder, not the same spelling: some disks take `AIDLC` for `aidlc`.
            if os.path.samefile(place, place.parent / records.RECORD_ROOT):
                return True
        except OSError:  # there is no `aidlc` beside this one
            continue
    return False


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


def read_plan(printed: str | None) -> dict:
    """What a set-up would write, from what the tool printed for its dry run.

    `ok` is the tool's own word, None when its answer could not be read.
    `counts` is how many paths it would create, update, merge, keep, remove,
    or refuses to touch. `places` are the top names it would write under, and
    `conflicts` the paths it refuses to replace. `ready` is whether that plan
    can be applied as it is: the tool said ok and nothing stands in the way.
    """
    answer = _object(printed)
    if answer is None or not isinstance(answer.get("ok"), bool):
        return {"ok": None, "message": "", "counts": None, "places": [], "conflicts": [], "ready": False}
    data = answer.get("data") if isinstance(answer.get("data"), dict) else {}
    told = data.get("counts") if isinstance(data.get("counts"), dict) else {}
    counts = {name: told.get(name) for name in PLAN_COUNTS}
    if not all(type(count) is int and count >= 0 for count in counts.values()):
        counts = None
    actions = [action for action in (data.get("actions") if isinstance(data.get("actions"), list) else []) if isinstance(action, dict)]
    paths = [(action.get("action"), _text(action.get("path"))) for action in actions]
    places = sorted({_top(path)[:MAX_NAME_LENGTH] for action, path in paths if path and action in ("create", "update", "merge", "remove")})
    conflicts = [path[:MAX_NAME_LENGTH] for action, path in paths if path and action == "conflict"]
    return {
        "ok": answer["ok"],
        "message": (_text(answer.get("message")) or "")[:MAX_MESSAGE_LENGTH],
        "counts": counts,
        "places": places[:MAX_LISTED],
        "conflicts": conflicts[:MAX_LISTED],
        "ready": answer["ok"] is True and counts is not None and counts["conflict"] == 0 and _plan_token(printed) is not None,
    }


def _top(path: str) -> str:
    """The top name a path sits under. A path from the root keeps its slash, so it is not taken for one in the project."""
    head, _, rest = path.partition("/")
    return head or "/" + rest.lstrip("/").split("/")[0]


def read_notes(printed: str | None) -> list[str]:
    """What the tool adds to its answer for the person to know, in its own words."""
    data = (_object(printed) or {}).get("data")
    notes = data.get("notes") if isinstance(data, dict) else None
    told = [note[:MAX_MESSAGE_LENGTH] for note in (notes if isinstance(notes, list) else []) if isinstance(note, str) and note]
    return told[:MAX_LISTED]


def offered_harnesses(version: str | None) -> list[str]:
    """The harnesses the page may offer for the tool of that version."""
    numbers = VERSION.fullmatch(version or "")
    release = tuple(int(number) for number in numbers.groups()) if numbers else None

    def known(harness: str) -> bool:
        first, last = OFFERED_FROM.get(harness), OFFERED_UP_TO.get(harness)
        if first is None and last is None:
            return True
        # A version that cannot be read is not guessed at.
        return release is not None and (first is None or release >= first) and (last is None or release <= last)

    return [harness for harness in HARNESSES if known(harness)]


def _plan_token(printed: str | None) -> str | None:
    """The token the tool gave its plan, when it has the shape the tool gives one."""
    data = (_object(printed) or {}).get("data")
    token = data.get("planToken") if isinstance(data, dict) else None
    return token if isinstance(token, str) and PLAN_TOKEN.fullmatch(token) else None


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
        # The tools the page may offer to set AI-DLC up for; `plan` and `install` take no other.
        "harnesses": offered_harnesses(_text((version or {}).get("binaryVersion"))),
    }


def _object(output: str | None) -> dict | None:
    try:
        value = json.loads(output or "")
    except (ValueError, RecursionError):  # nested deeper than this Python follows: not read either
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
