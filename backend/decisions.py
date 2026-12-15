"""Read what a piece of AI-DLC work asked a person in the chat and still waits to hear, from its audit log.

AI-DLC logs each question it asks in the chat before it shows it, as a row of
the work's audit log, and logs the answer as a later row. The log is the
`.md` files of `<record>/audit/`, one for each machine that worked on the
record; rows are parted by a line of `---`:

    ## Decision Recorded
    **Timestamp**: 2026-12-03T01:02:03Z
    **Event**: DECISION_RECORDED
    **Stage**: requirements-analysis
    **Decision**: Does this all look correct before I generate the artifact?
    **Options**: Looks correct,Request changes
    **Checkpoint**: Consolidated Summary Confirmation
    **Question Type**: summary-confirmation

This module only reads the text of those files, and has no file or network
access of its own. It follows AI-DLC's own readers, so that the page and
AI-DLC agree on what is open:

    open_question   `openStageQuestion` and `openDecisionMenu`: the questions of
                    the stage logged since the stage began (since the last
                    Request Changes, for a stage being revised) and not
                    answered since. One reply answers all of them.
    answer_way      `latestRecordedAnswerMode`: the person's last answer to
                    "How would you like to answer the questions?", or the
                    way a later stage's start says it took over.
    heard           whether AI-DLC took up the answers of the stage since the
                    stage began: it logged an answer to one of its
                    questions, or asked whether its summary is right.

What AI-DLC reads and this does not: a question of a stage further on in a
unit is not looked for; whether anybody is there to answer (an unattended
run) is not asked; and the log a checkout keeps for itself while it works
on a team's unit (`<record>/.aidlc-engine/audit/`) is not read. The caller
may hand over only the end of a long file. Rows in
a shape not read here are no question, and nothing is guessed.

Nothing is answered here. The answer is the person's own message in their
chat, which AI-DLC reads there.
"""
from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass

ASKED = "DECISION_RECORDED"
ANSWERED = "QUESTION_ANSWERED"
# The rows that answer whichever question is open.
CLOSING = frozenset({"QUESTION_ANSWERED", "SUMMARY_CONFIRMATION_RECORDED", "VERIFICATION_COMMAND_RECORDED", "CONSTRUCTION_POLICY_RECORDED", "PLAN_APPROVAL_RECORDED"})
# A gate row answers only the question of its own checkpoint: the checkpoint names a gate row may carry, and the field both rows must agree on.
GATE_ANSWERS = frozenset({"GATE_APPROVED", "GATE_REJECTED"})
GATE_ANSWERED = {
    "Swarm Batch Approval": (("swarm-batch",), "Batch number"),
    "Construction Unit Approval": (("construction-unit", "walking-skeleton"), "Unit"),
}
UNIT_KINDS = {"unit": "construction-unit", "skeleton": "walking-skeleton"}
PAIRING = frozenset({ASKED, *CLOSING, *GATE_ANSWERS})
STARTED = "STAGE_STARTED"
REJECTED = "GATE_REJECTED"
WAITING = "STAGE_AWAITING_APPROVAL"
# A unit's step at one of the stages it is taken through is over.
UNIT_DONE = "UNIT_COMPLETED"
CONFIRMED = "SUMMARY_CONFIRMATION_RECORDED"
ALONE = "single-stage:"  # the `Workflow` of a stage run on its own, outside the work's own flow

# The three ways to answer a stage's questions, by AI-DLC's own labels, in the order it numbers them.
WAYS = {"guide": "Guide me", "file": "I'll edit the file", "chat": "Chat"}
WAY_QUESTION = "answer-mode"
SUMMARY = "summary-confirmation"
PLAIN = "stage-question"
# The type of question each checkpoint's name stands for.
CHECKPOINTS = {
    "Consolidated Summary Confirmation": SUMMARY,
    "Construction Verification Command": "verification-command",
    "Construction Policy": "construction-policy",
    "Code Generation Plan Approval": "plan-approval",
    "plan-approval": "plan-approval",
    "Construction Unit Approval": "unit-checkpoint",
    "Swarm Batch Approval": "swarm-batch",
}

MAX_ROWS = 200_000
MAX_QUESTION_LENGTH = 2000
MAX_CHOICES = 12
MAX_CHOICE_LENGTH = 300
MAX_NAME_LENGTH = 100

_FIELD = re.compile(r"\*\*([^*]+)\*\*:(.*)")
_TYPE = re.compile(r"[a-z][a-z0-9-]{0,39}")
_NUMBERED = re.compile(r"([123])(?:\s*[.):]\s*(.*))?")
_QUOTES = "\"'`"


@dataclass(frozen=True)
class Row:
    """One row of an audit log: its event, and the first value of each of its fields."""

    event: str
    time: str
    fields: dict[str, str]

    def get(self, name: str) -> str | None:
        return self.fields.get(name)

    @property
    def stage(self) -> str | None:
        return self.fields.get("Stage")


def rows(files: Iterable[str]) -> list[Row]:
    """The rows of the log's files, oldest first: by the time each names, then by file, then by place in the file.

    A row that a copy of a file repeats is read once (`_copied`).
    """
    texts = [text.replace("\r\n", "\n").split("\n---\n") for text in files]
    copied = _copied(texts)
    found: list[tuple[str, int, int, Row]] = []
    for index, blocks in enumerate(texts):
        for place, block in enumerate(blocks):
            if place in copied[index]:
                continue
            fields = _fields(block)
            event = fields.get("Event")
            if event and len(found) < MAX_ROWS:
                time = fields.get("Timestamp", "")
                found.append((time, index, place, Row(event, time, fields)))
    found.sort(key=lambda entry: entry[:3])
    return [entry[3] for entry in found]


def _copied(files: list[list[str]]) -> list[set[int]]:
    """The places, in each file, of the rows that a copy of the file repeats, after AI-DLC's `copiedAuditBlocks`.

    A sync tool or a person may leave a copy of a log file beside it. A copy
    starts as its source starts, so only files whose first block (with a
    time) is the same are compared: a row two machines happen to write alike
    is no copy. Among such files, a row with a time that two or more hold is
    read once, from the file with the most rows (the first of them when they
    hold as many). A row repeated inside one file stays. AI-DLC also puts the
    machine's own file and files with a log file's name first; this reader is
    given no names, and which copy a row is read from changes only its place
    among rows of the same time.
    """
    skip: list[set[int]] = [set() for _ in files]
    groups: dict[str, list[int]] = {}
    for index, blocks in enumerate(files):
        if "Timestamp" in _fields(blocks[0]):
            groups.setdefault(blocks[0], []).append(index)
    for members in groups.values():
        if len(members) < 2:
            continue
        timed = {member: [block if "Timestamp" in _fields(block) else None for block in files[member]] for member in members}
        ranked = sorted(members, key=lambda member: (-sum(block is not None for block in timed[member]), member))
        rank = {member: position for position, member in enumerate(ranked)}
        holders: dict[str, set[int]] = {}
        for member in members:
            for block in timed[member]:
                if block is not None:
                    holders.setdefault(block, set()).add(member)
        for member in members:
            for place, block in enumerate(timed[member]):
                if block is not None and any(rank[other] < rank[member] for other in holders[block]):
                    skip[member].add(place)
    return skip


def open_question(log: list[Row], stage: str, revising: bool = False, among: Iterable[str] = ()) -> dict | None:
    """The question of the stage that waits for the person's reply, or None.

    `stage` is the stage the work is on, and `revising` says that it is being
    revised after a Request Changes. When several questions wait on one
    reply, the one asked last is given, with how many wait with it.

    `among` are the stages a unit of work is taken through while the state
    file stays on `stage` (see `walk` in progress.py). AI-DLC logs a start for
    the first of them only, and writes the stage and the unit a question is
    of into its row: the rows of all of them count from that start on, one
    unit being in work at a time, and the answer names the stage of the row.
    """
    stages = {stage, *among}
    boundary = REJECTED if revising else STARTED
    relevant = [row for row in log if row.event in PAIRING or row.event == boundary]
    start = next(
        (index for index in range(len(relevant) - 1, -1, -1) if relevant[index].event == boundary and relevant[index].stage == stage and not _alone(relevant[index])),
        None,
    )
    if start is None:
        return None  # nothing says when the stage began: no row can be known to be of this turn at it
    menu: list[Row] = []
    for row in relevant[start + 1:]:
        if row.stage not in stages:
            continue
        if row.event == ASKED:
            menu.append(row)
        elif _answers(menu[-1] if menu else None, row):
            menu = []
    if not menu:
        return None
    asked = menu[-1]
    plain = sum(1 for row in menu if row.get("Checkpoint") is None)
    return {
        "type": question_type(asked),
        "stage": asked.stage,
        "unit": (asked.get("Unit") or "")[:MAX_NAME_LENGTH],
        "question": _lines(asked.get("Decision") or "")[:MAX_QUESTION_LENGTH],
        "choices": [choice[:MAX_CHOICE_LENGTH] for choice in options(asked.get("Options")) if choice][:MAX_CHOICES],
        "file": asked.get("Questions File") or "",
        "asked": asked.time[:MAX_NAME_LENGTH],
        # The other plain questions that wait on the same reply.
        "more": max(plain - (1 if asked.get("Checkpoint") is None else 0), 0),
    }


def answer_way(log: list[Row]) -> str | None:
    """How the person last said they answer a stage's questions: `guide`, `file` or `chat`; None when the log names no way.

    The way is the answer to AI-DLC's question about it. A later stage asks no
    such question: its start names the way it took over (`Answer Mode: file
    (reused from <stage>)`), which is read too, so that the way is known where
    the question itself is no longer in the part of the log that is read.
    """
    open_at: dict[tuple[str, str], Row | None] = {}
    latest = None
    for row in log:
        if row.event == STARTED and not _alone(row):
            taken = (row.get("Answer Mode") or "").partition(" ")[0]
            latest = taken if taken in WAYS else latest
            continue
        if row.event not in PAIRING or _alone(row) or row.stage is None:
            continue
        key = (row.stage, row.get("Unit") or "")
        before = open_at.get(key)
        after = row if row.event == ASKED else (None if _answers(before, row) else before)
        if before is not None and after is None and row.event == ANSWERED and is_way_question(before):
            latest = way_of(row.get("Details")) or latest
        open_at[key] = after
    return latest


def approves_together(log: list[Row], stage: str) -> list[str]:
    """The stages one approval at `stage`'s open gate covers, by their names, when it covers more than that stage; [] otherwise.

    Once every unit is through the stages it is taken through, AI-DLC may ask
    for one approval of all of them at the first: the row that says the stage
    waits (`STAGE_AWAITING_APPROVAL`) then lists them in `Approves Together`.
    The row read is the last one since the stage last began.
    """
    for row in reversed(log):
        if row.stage != stage or _alone(row):
            continue
        if row.event == STARTED:
            return []
        if row.event == WAITING:
            listed = [name for name in options(row.get("Approves Together")) if name][:MAX_CHOICES]
            return listed if len(listed) >= 2 and stage in listed else []
    return []


REDO = "redo"  # the `Reopen` of a step the person asked to have done from scratch, and the `Decision` of one AI-DLC was told to redo
REUSED = "ARTIFACT_REUSED"  # the person's answer to "keep, change or redo what is there already"


def _taken_again(row: Row, stage: str, unit: str) -> bool:
    """Whether the row sends the unit through the stage again.

    AI-DLC logs a rejection that names the unit (`GATE_REJECTED` with `Unit`)
    when a person asks for changes at the unit's checkpoint, and when one
    unit's step is opened again: `Gate Stages` lists the stages the unit takes
    again, `Stage` one of them.
    """
    return bool(unit) and row.event == REJECTED and row.get("Unit") == unit and stage in {row.stage, *options(row.get("Gate Stages"))}


def _redone(row: Row, stage: str, unit: str) -> bool:
    """Whether the row says the unit's step at the stage is done from scratch, after AI-DLC's `reuseIsForUnit`.

    Coming back to a step whose documents are there already, AI-DLC asks
    whether to keep them, change them or redo the step, and logs the answer
    (`ARTIFACT_REUSED`, `Decision`). The row names the unit in `Unit`, or
    else only in the folders it lists (`Artifacts`:
    `construction/<unit>/<stage>/`): then every one of them is the unit's.
    """
    if not unit or row.event != REUSED or row.get("Decision") != REDO or row.stage != stage or _alone(row):
        return False
    named = row.get("Unit")
    if named is not None:
        return named == unit
    folders = [path.strip().replace("\\", "/") for path in (row.get("Artifacts") or "").split(",") if path.strip()]
    return bool(folders) and all(_unit_of(folder) == unit for folder in folders)


def _unit_of(folder: str) -> str | None:
    """The unit whose folder under `construction/` the path is in; None when it is in none."""
    parts = folder.split("/")
    for index, part in enumerate(parts[:-2]):
        if part == "construction":
            return parts[index + 1]
    return None


def sent_back(log: list[Row], stage: str, unit: str) -> bool:
    """Whether the unit's step at the stage was sent back for changes, and has not ended again since.

    AI-DLC changes no file then, and does not ask again what is answered: the
    question file still holds the answers it took up the first time. A step
    done from scratch is not one sent back, whether the person asked for
    that when they opened it again (`Reopen: redo`) or when AI-DLC asked what
    to do with what is there (`_redone`): its questions are asked afresh
    (see `heard`).
    """
    if not unit:
        return False
    for row in reversed(log):
        if _redone(row, stage, unit):
            return False
        if row.get("Unit") != unit:
            continue
        if row.event == UNIT_DONE and row.stage == stage:
            return False
        if _taken_again(row, stage, unit):
            return row.get("Reopen") != REDO
    return False


def heard(log: list[Row], stage: str, unit: str = "", walking: bool = False) -> bool:
    """Whether AI-DLC took up the stage's answers since the stage last began, so that nobody has to tell it they are written.

    It did once it logged an answer to a question of the stage (it logs the
    answers it read from the question file, and each answer given in the
    chat), asked whether its summary of the answers is right, or logged the
    reply to that. An answer to "how would you like to answer" is no answer
    to a question of the stage. With `unit`, a row that names another unit
    is not of this one's run of the stage.

    The run is counted from the stage's last start, which is right while the
    stage is in progress: a caller that asks about a stage sent back for
    changes would have to count from the rejection instead.

    `walking` says that the stage is one a unit of work is taken through
    while the state file stays on another (see `walk` in progress.py).
    AI-DLC logs no start of such a stage for the unit: its turn at the stage
    is counted from the end of the step before it (`UNIT_COMPLETED`, of any
    unit: one is in work at a time), or from the last start of any stage
    when no step has ended since. A step of the unit done from scratch at
    the person's word (`Reopen: redo`, or `_redone`) begins with that row:
    its questions are asked afresh, and the answers to them are still to be
    told.
    """
    relevant = [row for row in log if row.event in PAIRING or row.event == STARTED or (walking and (row.event == UNIT_DONE or _redone(row, stage, unit)))]

    def begins(row: Row) -> bool:
        if row.event == UNIT_DONE or row.event == REUSED:
            return True
        if walking and _taken_again(row, stage, unit) and row.get("Reopen") == REDO:
            return True
        return row.event == STARTED and not _alone(row) and (walking or row.stage == stage)

    start = next((index for index in range(len(relevant) - 1, -1, -1) if begins(relevant[index])), None)
    if start is None:
        return False
    last = relevant[start]
    if last.event == UNIT_DONE and last.stage == stage and (not unit or (last.get("Unit") or unit) == unit):
        return True  # the unit's step at the stage is over: there is nothing left to tell
    menu: list[Row] = []
    for row in relevant[start + 1:]:
        if row.stage != stage or (unit and (row.get("Unit") or unit) != unit):
            continue
        if row.event == ASKED:
            if question_type(row) == SUMMARY:
                return True
            menu.append(row)
        elif row.event == CONFIRMED:
            return True
        elif _answers(menu[-1] if menu else None, row):
            if row.event == ANSWERED and (any(not is_way_question(asked) for asked in menu) or (not menu and way_of(row.get("Details")) is None)):
                return True
            menu = []
    return False


def question_type(asked: Row) -> str:
    """What kind of question a row asks, in AI-DLC's own word for it."""
    named = asked.get("Question Type")
    if named and _TYPE.fullmatch(named):
        return named
    checkpoint = asked.get("Checkpoint")
    if checkpoint is not None:
        return CHECKPOINTS.get(checkpoint, PLAIN)
    kind = asked.get("Question Kind")
    if kind and _TYPE.fullmatch(kind):
        return kind
    return WAY_QUESTION if is_way_question(asked) else PLAIN


def is_way_question(asked: Row) -> bool:
    """Whether a row asks how the person wants to answer: its kind says so, or, in a row from before kinds, it offers just the three ways."""
    if asked.get("Checkpoint") is not None:
        return False
    kind = asked.get("Question Kind")
    if kind is not None:
        return kind == WAY_QUESTION
    offered = [_plain(option) for option in options(asked.get("Options")) if option]
    labels = [_plain(label) for label in WAYS.values()]
    return len(offered) == len(labels) and all(label in offered for label in labels)


def way_of(details: str | None) -> str | None:
    """The way a recorded answer names: one of AI-DLC's three labels, or its number. Anything else names none."""
    if not details:
        return None
    text = _plain(details.strip().strip(_QUOTES))
    numbered = _NUMBERED.fullmatch(text)
    label = (numbered[2] or "").strip() if numbered else text
    by_label = next((way for way, words in WAYS.items() if _plain(words) == label), None)
    if numbered:
        by_number = list(WAYS)[int(numbered[1]) - 1]
        return by_number if label == "" or by_label == by_number else None
    return by_label


def options(text: str | None) -> list[str]:
    """The choices a row offers: parted by commas, or by bars when the text begins with one."""
    value = (text or "").lstrip()
    return [option.strip() for option in (value[1:].split("|") if value.startswith("|") else value.split(","))]


def _answers(asked: Row | None, row: Row) -> bool:
    """Whether `row` answers the open question `asked`."""
    if row.event in CLOSING:
        return True
    if asked is None or row.event not in GATE_ANSWERS:
        return False
    rule = GATE_ANSWERED.get(asked.get("Checkpoint") or "")
    if rule is None:
        return False
    gates, key = rule
    gate = row.get("Checkpoint")
    if gate is None or gate not in gates:
        return False
    want = asked.get(key)
    if want is None or want != row.get(key):
        return False
    if asked.get("Checkpoint") == "Construction Unit Approval":
        kind = asked.get("Kind")
        if kind is not None and gate != UNIT_KINDS.get(kind):
            return False
    # A receipt for other evidence than the question showed does not answer it.
    fingerprint = asked.get("Fingerprint")
    return fingerprint is None or fingerprint == row.get("Fingerprint")


def _alone(row: Row) -> bool:
    return (row.get("Workflow") or "").startswith(ALONE)


def _fields(block: str) -> dict[str, str]:
    """The `**Name**: value` lines of a row. The first line of a name is the one that counts."""
    fields: dict[str, str] = {}
    for raw in block.split("\n"):
        field = _FIELD.fullmatch(raw[2:] if raw.startswith("- ") else raw)
        if field:
            fields.setdefault(field[1], field[2].strip())
    return fields


def _lines(value: str) -> str:
    """A value with its line breaks back: AI-DLC writes each as a backslash and an `n`, to keep a row's fields one line each."""
    return value.replace("\\n", "\n")


def _plain(text: str) -> str:
    return text.strip().replace("’", "'").lower()
