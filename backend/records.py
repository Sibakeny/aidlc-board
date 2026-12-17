"""Find, read and answer the question files of one project, and read how far its work has come.

Everything here stays inside `<project>/aidlc/`. A question file is named by
its path under that folder, in forward slashes, and must end in
`-questions.md`. The only write is one item's `[Answer]:` line.

Progress is read from the `aidlc-state.md` of each piece of work, at
`spaces/<space>/intents/<record>/`. What the piece of work in hand was begun
with is read from the `project-description.json` beside it. Those files are
never written.

A document is a `.md` file under one of the phase folders of a piece of work:
`<record>/<phase>/[<unit>/]<stage>/[<folder>/]<name>.md`. Which folders are
phases, and which are stages, is what the work's own state file says.
Documents are only read.

What waits for a person is read for the piece of work AI-DLC is on: the
stages whose gate is open, from its state file; its code plan question, from
two of AI-DLC's own working files (see `approvals.py`); the question AI-DLC
asked in the chat and has no answer to yet, from the work's audit log (see
`decisions.py`); and whether every question of the stage in hand has its
answer in the stage's question file, so that AI-DLC can be told. Those are
only read too: an answer is the person's own message in their chat.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import stat
import tempfile
import threading
from collections.abc import Iterable
from pathlib import Path

import approvals as plan_approval
import decisions
import progress
import questions

RECORD_ROOT = "aidlc"
SUFFIX = "-questions.md"
STATE_FILE = "aidlc-state.md"
WISH_FILE = "project-description.json"  # beside the state file: what the work was begun with, as one JSON string
MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_FILES = 2000
MAX_RECORDS = 200
MAX_CURSOR_BYTES = 1024
DEFAULT_SPACE = "default"
REGISTRY_FILE = "intents.json"
DOCUMENT_SUFFIX = ".md"
MEMORY_FILE = "memory.md"  # a stage's diary, which AI-DLC keeps for itself
REVIEWS_FOLDER = "reviews"
MAX_DOCUMENT_FOLDERS = 6  # <phase>/<unit>/<stage>/<folder>/... : deeper files are not listed
TITLE_BYTES = 4096
MAX_TITLE_LENGTH = 200
SPACE_NAME = re.compile(r"[a-z][a-z0-9-]*")  # the shape AI-DLC gives a space's name
FOLDER_NAME = re.compile(r"[a-z0-9][a-z0-9-]*")  # a phase's name, as far as it can be a folder's
STEP_FILE = (".aidlc-engine", "active-directive.json")  # in a record: the step AI-DLC handed out last
PLAN_ASKS = (".aidlc-sessions", "plan-approval")  # in `aidlc/`: where AI-DLC keeps its code plan questions
PLAN_STAGE = "code-generation"
AUDIT_FOLDER = "audit"  # in a record: the audit log, one `.md` file for each machine that worked on it
FILE_WAY = "file"  # of the ways to answer a stage's questions (`WAYS` in decisions.py): written into the question file
MAX_SUMMARY_LENGTH = 6000
MAX_WISH_LENGTH = 4000  # what the page lets a person write to begin with
MAX_AUDIT_FILES = 64
MAX_AUDIT_BYTES = 4 * 1024 * 1024  # of each file, the end is read: what is open was asked last
ROW_END = "\n---\n"

_write_lock = threading.Lock()


class BadRequest(ValueError):
    """The request names something this app does not read or write."""


class NotFound(LookupError):
    """The project, file or item is not there."""


class Conflict(RuntimeError):
    """The file is not the one the answer was chosen on, or the item takes no answer."""


def question_files(project: str) -> list[dict]:
    """Every question file of the project, newest piece of work first."""
    root = _record_root(project)
    found: list[dict] = []
    for folder, folders, names in os.walk(root, followlinks=False):
        folders[:] = sorted(name for name in folders if not name.startswith("."))
        for name in sorted(names):
            if name.startswith(".") or not name.endswith(SUFFIX):
                continue
            path = Path(folder, name)
            relative = path.relative_to(root).as_posix()
            try:
                items = _items(_read(_inside(root, relative)))
            except (BadRequest, NotFound, OSError):
                continue  # not a readable question file; the list simply leaves it out
            found.append({"path": relative, **_place(relative), **_counts(items)})
        if len(found) >= MAX_FILES:
            break
    return sorted(found, key=lambda file: (_newest_first(file["intent"]), file["path"]))


def question_file(project: str, relative: str) -> dict:
    """One question file: its items, and the version an answer must name."""
    return _view(relative, _read(_inside(_record_root(project), relative)))


def answer(project: str, relative: str, version: str, item_id: str, selected: Iterable[str], note: str) -> dict:
    """Answer one item and return the file as it is afterwards.

    `version` is the one `question_file` gave; when the file has changed since,
    nothing is written, because the item may no longer be the one that was shown.
    """
    path = _inside(_record_root(project), relative)
    with _write_lock:
        raw = _read(path)
        if _version(raw) != version:
            raise Conflict("the file has changed since it was read")
        text = _text(raw)
        try:
            changed = questions.choose(text, item_id, selected, note)
        except questions.UnknownItem:
            raise NotFound("no such item in this file") from None
        except (questions.ReadOnlyItem, questions.AmbiguousItem):
            raise Conflict("this item cannot be answered here") from None
        except questions.QuestionFileError as error:
            raise BadRequest(str(error)) from None
        if changed != text:
            raw = changed.encode("utf-8")
            _replace(path, raw)
    return _view(relative, raw)


def progress_records(project: str) -> list[dict]:
    """How far each piece of work in the project has come, newest first.

    `active` marks the one AI-DLC works on now on this machine: the record its
    cursor files name, or the only record of the space when they name none.
    `wish` is what that one was begun with, in words; empty for the others,
    whose file is not opened.
    """
    root = _record_root(project)
    return [
        {**{key: value for key, value in record.items() if key != "folder"}, "wish": _wish(root, record) if record["active"] else ""}
        for record in _records(root)
    ]


def _wish(root: Path, record: dict) -> str:
    """What the work was begun with, as AI-DLC keeps it: one JSON string in a file beside the state file.

    The state file has the same words on one line (the title). They stand in
    where the file is not there (AI-DLC did not always write it) or cannot be read.
    """
    try:
        words = json.loads(_text(_read(_under(root, record["folder"] / WISH_FILE), "description")))
        if isinstance(words, str):
            words.encode("utf-8")  # JSON can spell half a character (`\ud800`), which no answer can carry
    except (BadRequest, NotFound, OSError, ValueError, RecursionError):
        words = None
    words = words.strip() if isinstance(words, str) else ""
    if len(words) > MAX_WISH_LENGTH:
        words = words[: MAX_WISH_LENGTH - 1] + "…"
    return words or record["title"]


def documents(project: str, space: str | None = None, intent: str | None = None) -> dict:
    """The documents of one piece of work, and the pieces of work there are to choose from.

    Without a name, the work is the one AI-DLC is on, or else the newest.
    """
    root = _record_root(project)
    found = _records(root)
    if space is None and intent is None:
        chosen = next((record for record in found if record["active"]), found[0] if found else None)
    else:
        chosen = next((record for record in found if (record["space"], record["intent"]) == (space, intent)), None)
        if chosen is None:
            raise NotFound("no such piece of work")
    listed, cut = _documents(root, chosen) if chosen else ([], False)
    return {
        "space": chosen["space"] if chosen else "",
        "intent": chosen["intent"] if chosen else "",
        "records": [{name: record[name] for name in ("space", "intent", "active", "title")} for record in found],
        "documents": listed,
        "cut": cut,  # more documents than are listed
    }


def document(project: str, relative: str) -> dict:
    """One document: where it sits, its title and its text."""
    root = _record_root(project)
    path = _inside(root, relative, DOCUMENT_SUFFIX, "document")
    parts = relative.split("/")
    if len(parts) < 6 or parts[0] != "spaces" or parts[2] != "intents" or any(part.startswith(".") for part in parts):
        raise BadRequest("only the documents of a piece of work are read here")
    record = next((one for one in _records(root) if (one["space"], one["intent"]) == (parts[1], parts[3])), None)
    place = _document_place(record, parts[4:]) if record else None
    if place is None:
        raise NotFound("no such document")
    raw = _read(path, "document")
    return {"path": relative, "space": parts[1], "intent": parts[3], **place, "title": _title(raw), "text": _text(raw).removeprefix("\ufeff")}


def approvals(project: str) -> dict:
    """What the piece of work AI-DLC is on waits for a person to do, and how the person answers its questions.

    In this order: the stages whose gate is open, in the state file's order;
    the code plan question when one is open; then, for the stage the work is
    on, the question AI-DLC asked in the chat and has no answer to (`ask`),
    or else the stage's question file, whose answers AI-DLC has yet to hear
    of (`answers`: `open` says how many of its questions are still to be answered,
    and at none the person tells AI-DLC so; while some are open it is
    listed only where the person answers in the file, or has named no way);
    and last a question of
    AI-DLC's own whose words only the chat shows (`chat`). `way` is the way
    the person said they answer: `guide`, `file` or `chat`, or None when the
    work's log names none. Work AI-DLC is not on is left out: an answer goes
    to a chat, and a chat answers for the work it is on.

    While Construction takes one unit of work at a time through its stages
    (`walk` in progress.py), the state file stays on the first of them: the
    question asked is then the one of whichever of those stages its row
    names, and the answers that are written are those of the stage the unit
    is on, when the state file says which; none while the unit's step is one
    sent back for changes. A gate that one approval covers several stages of
    lists them in `together`, and names no unit.
    """
    root = _record_root(project)
    work = next((record for record in _records(root) if record["active"]), None)
    if work is None:
        return {"work": None, "way": None, "approvals": []}
    unit = work["unit"] or {"name": "", "stage": ""}
    log = _audit(root, work["folder"])
    way = decisions.answer_way(log)
    by_name = {stage["name"]: stage for stage in work["stages"]}
    waiting: list[dict] = []
    for stage in work["stages"]:
        if stage["state"] != "awaiting-approval":
            continue
        # Only stages of this work are named; a row that lists another is not taken at its word. One stage alone is no approval of several.
        together = [name for name in decisions.approves_together(log, stage["name"]) if name in by_name]
        together = together if len(together) >= 2 else []
        # One approval of several stages is of every unit's work at them, not of the unit the file names.
        of_unit = unit["name"] if not together and _same_stage(unit["stage"], stage["name"]) else ""
        waiting.append({"kind": "gate", "phase": stage["phase"], "stage": stage["name"], "unit": of_unit, "together": together})
    plan = _plan_question(root, work["folder"])
    if plan:
        phase = next((stage["phase"] for stage in work["stages"] if stage["name"] == PLAN_STAGE), "")
        waiting.append({"kind": "plan", "phase": phase, "stage": PLAN_STAGE, **plan})
    stage = next((stage for stage in work["stages"] if _same_stage(stage["name"], work["current"]["stage"])), None)
    walk = work["walk"]
    if stage and stage["state"] in ("in-progress", "revising"):
        asked = decisions.open_question(log, stage["name"], stage["state"] == "revising", walk["stages"] if walk else ())
        if asked:
            of = by_name.get(asked["stage"], stage)
            file = _question_path(root, asked["file"])
            summary = _summary(root, file, asked["question"], asked["choices"]) if asked["type"] == decisions.SUMMARY else ""
            waiting.append({"kind": "ask", "phase": of["phase"], **asked, "stage": of["name"], "file": file, "summary": summary})
        elif stage["state"] == "in-progress":
            # Taken one unit at a time, the answers are those of the stage the unit is on; between a unit's steps the file names none.
            on = by_name.get(walk["stage"]) if walk else stage
            of_unit = unit["name"] if on and _same_stage(unit["stage"], on["name"]) else ""
            # A unit's step sent back for changes is as a stage that is being put right: the answers in its file are those AI-DLC has already.
            if on and (of_unit or not walk) and not (walk and decisions.sent_back(log, on["name"], of_unit)):
                # Once AI-DLC took the answers up, it is working with them: there is nothing to write, and nothing to tell it.
                answers = None if decisions.heard(log, on["name"], of_unit, walking=bool(walk)) else _answers(root, work, on, of_unit)
                # Answers still to be written wait for the person where the person writes them in the file. Asked one at a time in the chat, or talked through there, the next question comes from AI-DLC.
                if answers and (answers["open"] == 0 or way in (None, FILE_WAY)):
                    waiting.append(answers)
    chat = _chat_ask(root, work["folder"])
    if chat:
        waiting.append({"kind": "chat", **chat})
    return {"work": {name: work[name] for name in ("space", "intent", "title")}, "way": way, "approvals": waiting}


def _audit(root: Path, record: Path) -> list[decisions.Row]:
    """The rows of the work's audit log, oldest first. A file that cannot be read is left out; of a long one, the end is read."""
    folder = record / AUDIT_FOLDER
    try:
        _under(root, folder)  # a folder that leads outside the records is not listed either
        names = sorted(entry.name for entry in folder.iterdir() if entry.name.endswith(DOCUMENT_SUFFIX) and not entry.name.startswith("."))
    except (NotFound, OSError):
        return []
    texts: list[str] = []
    for name in names[:MAX_AUDIT_FILES]:
        try:
            real = _under(root, folder / name)
            size = real.stat().st_size
            if not real.is_file():
                continue
            with open(real, "rb") as file:
                file.seek(max(size - MAX_AUDIT_BYTES, 0))
                text = file.read(MAX_AUDIT_BYTES).decode("utf-8", errors="replace")
        except (NotFound, OSError):
            continue
        if size > MAX_AUDIT_BYTES:
            # The first row read may be the end of one: it is dropped.
            text = text.replace("\r\n", "\n").partition(ROW_END)[2]
        texts.append(text)
    return decisions.rows(texts)


def _answers(root: Path, work: dict, stage: dict, unit: str) -> dict | None:
    """The stage's question file, when it has questions: how many, and how many of them still lack an answer.

    Only the questions (`## Q<n>`) are counted. The entry that asks whether
    AI-DLC's summary is right is asked in the chat, and AI-DLC writes its
    answer itself; what AI-DLC records for itself is not the person's to write.
    The unit's own file comes before the stage's.
    """
    record = ("spaces", work["space"], "intents", work["intent"])
    name = stage["name"] + SUFFIX
    places = ([(stage["phase"], unit, stage["name"], name)] if unit else []) + [(stage["phase"], stage["name"], name)]
    for place in places:
        relative = "/".join((*record, *place))
        try:
            asks = [item for item in _items(_read(_inside(root, relative))) if item.writable and item.kind == questions.QUESTION]
        except (BadRequest, NotFound, OSError):
            continue
        asked = len(asks)
        if asked > 0:
            still = sum(1 for item in asks if not item.answered)
            return {"kind": "answers", "phase": stage["phase"], "stage": stage["name"], "unit": unit if len(place) == 4 else "", "path": relative, "total": asked, "open": still}
        return None  # the file there is asks nothing: there is nothing to answer, and nothing to tell AI-DLC
    return None


def _question_path(root: Path, named: str) -> str:
    """A question file AI-DLC names by its path in the project, as its path under the `aidlc` folder; '' when it is not one that is there."""
    relative = named.removeprefix(RECORD_ROOT + "/")
    try:
        _read(_inside(root, relative))
    except (BadRequest, NotFound, OSError):
        return ""
    return relative


def _summary(root: Path, relative: str, question: str, choices: list[str]) -> str:
    """AI-DLC's summary of the stage's answers, as it wrote it into the question file above its question; '' when the file holds none."""
    if not relative:
        return ""
    try:
        items = _items(_read(_inside(root, relative)))
    except (BadRequest, NotFound, OSError):
        return ""
    entry = next((item for item in reversed(items) if item.kind == questions.CONFIRMATION), None)
    if entry is None:
        return ""
    lines = entry.context.strip().splitlines()
    # AI-DLC may write the two answers as plain lines, which the reader of questions does not take for choices: the page offers them as buttons.
    offered = {choice.strip().casefold() for choice in choices if choice.strip()}
    while lines and (not lines[-1].strip() or lines[-1].strip().casefold() in offered):
        lines.pop()
    text = "\n".join(lines)
    # The entry ends with the question itself, which the page asks in its own words.
    if question.strip() and text.endswith(question.strip()):
        text = text[: -len(question.strip())].rstrip()
    return text[:MAX_SUMMARY_LENGTH]


def _chat_ask(root: Path, record: Path) -> dict | None:
    """The question of AI-DLC's own that is the work's step and that only the chat shows. A step file that cannot be read is no question."""
    try:
        return plan_approval.asked_in_chat(_text(_read(_under(root, record.joinpath(*STEP_FILE)), "step")))
    except (BadRequest, NotFound, OSError):
        return None


def _plan_question(root: Path, record: Path) -> dict | None:
    """The code plan question AI-DLC's working files say is open for the work. Files that cannot be read are no question."""
    try:
        work = plan_approval.asked_of(_text(_read(_under(root, record.joinpath(*STEP_FILE)), "step")))
        if work is None:
            return None
        return plan_approval.plan_question(_text(_read(_under(root, root.joinpath(*PLAN_ASKS, plan_approval.ask_file(work))), "question")), work)
    except (BadRequest, NotFound, OSError):
        return None


def _same_stage(one: str, other: str) -> bool:
    """Whether two spellings name one stage: the state file writes `code-generation` in one place and `Code Generation` in another."""
    return "-".join(one.lower().split()) == "-".join(other.lower().split())


def _records(root: Path) -> list[dict]:
    """Every piece of work that has a state file that can be read, newest first, with its folder."""
    folders = [record for space in _folders(root / "spaces") for record in _folders(space / "intents")]
    folders.sort(key=lambda record: (_newest_first(record.name), record.parent.parent.name, record.name))
    found: list[dict] = []
    for record in folders[:MAX_FILES]:
        try:
            text = _text(_read(_under(root, record / STATE_FILE)))
        except (BadRequest, NotFound, OSError):
            continue  # no readable state file: not a piece of work to show
        found.append({"space": record.parent.parent.name, "intent": record.name, "active": False, **progress.read(text), "folder": record})
        if len(found) >= MAX_RECORDS:
            break
    active = _active_record(root, found)
    for record in found:
        record["active"] = (record["space"], record["intent"]) == active
    return found


def _documents(root: Path, record: dict) -> tuple[list[dict], bool]:
    """The `.md` files under the work's phase folders, in the order the work goes, and whether the list was cut."""
    found: list[dict] = []
    for phase in _phases(record):
        if os.path.islink(record["folder"] / phase):
            continue  # a folder that is a link is not walked: a phase's own folder no more than one inside it
        try:
            top = _under(root, record["folder"] / phase)
        except NotFound:
            continue
        for folder, folders, names in os.walk(top, followlinks=False):
            inner = Path(folder).relative_to(top).parts
            folders[:] = sorted(name for name in folders if not name.startswith(".")) if len(inner) + 1 < MAX_DOCUMENT_FOLDERS else []
            for name in sorted(names):
                if name.startswith(".") or not name.endswith(DOCUMENT_SUFFIX):
                    continue
                try:
                    real = _under(root, Path(folder, name))
                    info = real.stat()
                    if not stat.S_ISREG(info.st_mode) or not real.name.endswith(DOCUMENT_SUFFIX):
                        continue  # a folder, a pipe, or a link to a file that is no document
                    with open(real, "rb") as file:
                        title = _title(file.read(TITLE_BYTES + 1))
                except (NotFound, OSError):
                    continue  # a link out of the aidlc folder, or a file that cannot be read
                if len(found) >= MAX_FILES:
                    return _in_order(record, found), True
                # The path is the one a reader would follow from the work's folder, whatever links it passes.
                relative = "/".join(("spaces", record["space"], "intents", record["intent"], phase, *inner, name))
                found.append({"path": relative, **_document_place(record, [phase, *inner, name]), "title": title, "bytes": info.st_size})
    return _in_order(record, found), False


def _phases(record: dict) -> list[str]:
    """The names the work's state file gives its phases, in its order."""
    names = [phase["name"] for phase in record["phases"]] + [stage["phase"] for stage in record["stages"]]
    return list(dict.fromkeys(name for name in names if FOLDER_NAME.fullmatch(name)))


def _document_place(record: dict, parts: list[str]) -> dict | None:
    """Where a document sits in its work: <phase>/[<unit>/]<stage>/[<folder>/]<name>.md. None when it is not under a phase."""
    phase, *folders, file = parts
    if phase not in _phases(record) or len(folders) >= MAX_DOCUMENT_FOLDERS:
        return None
    stages = {stage["name"] for stage in record["stages"]}
    # The stage is the first folder that has a stage's name; what comes before it is the unit of work.
    at = next((index for index, name in enumerate(folders) if name in stages), None)
    unit, stage, rest = ([], "", folders) if at is None else (folders[:at], folders[at], folders[at + 1:])
    if file == MEMORY_FILE:
        kind = "memory"
    elif file.endswith(SUFFIX):
        kind = "questions"
    elif rest[:1] == [REVIEWS_FOLDER]:
        kind = "review"
    else:
        kind = "document"
    return {"phase": phase, "unit": "/".join(unit), "stage": stage, "folder": "/".join(rest), "name": file[: -len(DOCUMENT_SUFFIX)], "kind": kind}


def _in_order(record: dict, found: list[dict]) -> list[dict]:
    """Phase by phase; in a phase, unit by unit, then what belongs to no unit; in a unit, stage by stage."""
    phases = _phases(record)
    stages = [stage["name"] for stage in record["stages"]]
    kinds = ("document", "review", "questions", "memory")

    def place(file: dict) -> tuple:
        stage = stages.index(file["stage"]) if file["stage"] in stages else len(stages)
        return (phases.index(file["phase"]), file["unit"] == "", file["unit"], stage, kinds.index(file["kind"]), file["folder"], file["name"])

    return sorted(found, key=place)


def _title(raw: bytes) -> str:
    """The document's first top heading (`# ...`), when it is within the first TITLE_BYTES. A line in a code block is not a heading."""
    lines = raw[:TITLE_BYTES].decode("utf-8", errors="replace").removeprefix("\ufeff").split("\n")
    if len(raw) > TITLE_BYTES:
        lines = lines[:-1]  # the last line may be cut short
    fenced = None  # the marks that opened the code block the line is in
    for line in lines:
        line = line.rstrip("\r")
        fence = re.match(r" {0,3}(`{3,}|~{3,})(.*)", line)
        if fence and fenced is None:
            if not (fence[1][0] == "`" and "`" in fence[2]):  # ```code``` on one line opens nothing
                fenced = fence[1]
                continue
        elif fence and fence[1][0] == fenced[0] and len(fence[1]) >= len(fenced) and not fence[2].strip():
            fenced = None  # closed by the same marks, as many or more, with nothing after them
            continue
        heading = _top_heading(line) if fenced is None else None
        if heading and "\ufffd" not in heading:
            return heading[:MAX_TITLE_LENGTH]
    return ""


def _top_heading(line: str) -> str | None:
    """The words of a `# ` heading line; None for any other line.

    The mark may be indented by up to three spaces. A run of `#` at the end
    that a space sets off closes the heading, and is not of its words.
    Written without a pattern, so that a long run of spaces is read once.
    """
    indent = len(line) - len(line.lstrip(" "))
    if indent > 3 or not line.startswith("# ", indent):
        return None
    words = line[indent + 2:].strip(" ")
    bare = words.rstrip("#")
    if bare != words and bare.endswith(" "):
        return bare.rstrip(" ")
    return words


def _folders(parent: Path) -> list[Path]:
    """The folders right under `parent`, by name. Hidden ones are AI-DLC's own workings."""
    try:
        return sorted((entry for entry in parent.iterdir() if not entry.name.startswith(".") and entry.is_dir()), key=lambda entry: entry.name)
    except OSError:
        return []


def _under(root: Path, path: Path) -> Path:
    """`path` with its links followed, refused unless it is still inside `root`."""
    real = Path(os.path.realpath(path))
    if os.path.commonpath([root, real]) != str(root):
        raise NotFound("not inside the project's aidlc folder")
    return real


def _active_record(root: Path, found: list[dict]) -> tuple[str, str] | None:
    """The space and record AI-DLC's cursor files point at, as AI-DLC resolves them.

    The record the cursor names, when it is one of the space's; otherwise the
    space's only record that is not archived; otherwise none.
    """
    space = _active_space(root)
    in_space = [record["intent"] for record in found if record["space"] == space]
    named = _cursor(root, root / "spaces" / space / "intents" / "active-intent")
    if named in in_space:
        return space, named
    archived = _archived(root, space, in_space)
    live = [intent for intent in in_space if intent not in archived]
    return (space, live[0]) if len(live) == 1 else None


def _active_space(root: Path) -> str:
    """The space the cursor names, when that is a space's name and the space is there; otherwise the default one."""
    name = _cursor(root, root / "active-space")
    if name is None or not SPACE_NAME.fullmatch(name):
        return DEFAULT_SPACE
    try:
        return name if _under(root, root / "spaces" / name).is_dir() else DEFAULT_SPACE
    except (NotFound, OSError):
        return DEFAULT_SPACE


def _archived(root: Path, space: str, intents: list[str]) -> set[str]:
    """Those of a space's records that its registry (`intents.json`) says are archived."""
    try:
        rows = json.loads(_text(_read(_under(root, root / "spaces" / space / "intents" / REGISTRY_FILE))).removeprefix("\ufeff"))
    except (BadRequest, NotFound, OSError, ValueError, RecursionError):
        return set()  # no registry that can be read: no record is known to be archived
    if not isinstance(rows, list):
        return set()
    put_away = [row for row in rows if isinstance(row, dict) and isinstance(row.get("status"), str) and row["status"].strip().lower() == "archived"]
    return {intent for intent in intents if any(_is_row_of(row, intent) for row in put_away)}


def _is_row_of(row: dict, intent: str) -> bool:
    """Whether a registry row is this record folder's, the way AI-DLC matches them."""
    named, slug, uuid = row.get("dirName"), row.get("slug"), row.get("uuid")
    if named:
        return named == intent
    # A row from before folders had their names written down: <slug>-<the end of the id>.
    if not isinstance(slug, str) or not isinstance(uuid, str) or not intent.startswith(f"{slug}-"):
        return False
    end = intent[len(slug) + 1:]
    return re.fullmatch(r"[0-9a-f]+", end) is not None and uuid.replace("-", "")[-len(end):] == end


def _cursor(root: Path, path: Path) -> str | None:
    """The one name a cursor file holds, or None when it is missing or holds anything else."""
    try:
        real = _under(root, path)
        if not real.is_file() or real.stat().st_size > MAX_CURSOR_BYTES:
            return None
        name = real.read_bytes().decode("utf-8").strip()
    except (NotFound, OSError, UnicodeDecodeError):
        return None
    plain = name and not name.startswith(".") and not any(mark in name for mark in ("/", "\\", "\x00", "\n", "\r"))
    return name if plain else None


def project_folder(project: str) -> Path:
    """The project folder a request names: an absolute path to a folder that is there."""
    if not isinstance(project, str) or not project or "\x00" in project:
        raise BadRequest("name the project folder")
    if not os.path.isabs(project):
        raise BadRequest("the project folder must be an absolute path")
    folder = Path(os.path.realpath(project))
    if not folder.is_dir():
        raise NotFound("no such project folder")
    return folder


def _record_root(project: str) -> Path:
    root = Path(os.path.realpath(project_folder(project) / RECORD_ROOT))
    if not root.is_dir():
        raise NotFound("this project has no aidlc folder")
    return root


def _inside(root: Path, relative: str, suffix: str = SUFFIX, what: str = "question file") -> Path:
    """The file `relative` names under `root`, refused unless it really is inside and its name ends in `suffix`."""
    if not isinstance(relative, str) or not relative or "\x00" in relative:
        raise BadRequest(f"name the {what}")
    if relative.startswith("/") or "\\" in relative or ":" in relative:
        raise BadRequest("the file must be a path inside the project's aidlc folder")
    parts = relative.split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise BadRequest("the file must be a path inside the project's aidlc folder")
    if not parts[-1].endswith(suffix):
        raise BadRequest(f"only {what}s are read here")
    path = Path(os.path.realpath(root.joinpath(*parts)))
    if os.path.commonpath([root, path]) != str(root):
        raise BadRequest("the file must be a path inside the project's aidlc folder")
    if not path.name.endswith(suffix):
        raise BadRequest(f"only {what}s are read here")
    return path


def _read(path: Path, what: str = "question file") -> bytes:
    try:
        info = path.stat()
    except FileNotFoundError:
        raise NotFound(f"no such {what}") from None
    if not stat.S_ISREG(info.st_mode):
        raise NotFound(f"no such {what}")
    if info.st_size > MAX_FILE_BYTES:
        raise BadRequest(f"the file is too large to be a {what}")
    return path.read_bytes()


def _text(raw: bytes) -> str:
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        raise BadRequest("the file is not UTF-8 text") from None


def _items(raw: bytes) -> list[questions.Item]:
    return questions.parse(_text(raw))


def _view(relative: str, raw: bytes) -> dict:
    items = _items(raw)
    return {
        "path": relative,
        "version": _version(raw),
        **_place(relative),
        **_counts(items),
        "items": [item.to_dict() for item in items],
    }


def _version(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def _counts(items: list[questions.Item]) -> dict:
    open_items = [item for item in items if item.writable]
    return {"total": len(open_items), "unanswered": sum(1 for item in open_items if not item.answered)}


def _place(relative: str) -> dict:
    """Where the file sits: spaces/<space>/intents/<intent>/<phase>/[<unit>/]<stage>/<file>."""
    parts = relative.split("/")
    place = {"space": "", "intent": "", "phase": "", "unit": "", "stage": parts[-1][: -len(SUFFIX)]}
    if len(parts) >= 5 and parts[0] == "spaces" and parts[2] == "intents":
        place["space"], place["intent"] = parts[1], parts[3]
        if len(parts) >= 7:
            place["phase"], place["unit"] = parts[4], "/".join(parts[5:-2])
    return place


def _newest_first(intent: str) -> tuple:
    """Records are named <YYMMDD>-<label>; later dates sort first, unnamed ones last."""
    date = intent[:6]
    return (0, -int(date)) if date.isascii() and date.isdigit() else (1, 0)


def _replace(path: Path, raw: bytes) -> None:
    """Put the new bytes in place in one step, so a reader never sees half a file."""
    handle, temporary = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(handle, "wb") as file:
            file.write(raw)
            file.flush()
            os.fsync(file.fileno())
        os.chmod(temporary, stat.S_IMODE(path.stat().st_mode))
        os.replace(temporary, path)
    finally:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass
