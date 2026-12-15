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
                    "How would you like to answer the questions?".
    confirmed       whether the answers of the stage were confirmed
                    ("Looks correct") since the stage began.

What AI-DLC reads and this does not: a row both of two files hold is read
twice here; a question of a stage further on in a unit is not looked for; and
whether anybody is there to answer (an unattended run) is not asked. Rows in
a shape not read here are no question, and nothing is guessed.

Nothing is answered here. The answer is the person's own message in their
chat, which AI-DLC reads there.
"""
from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass

ASKED = "DECISION_RECORDED"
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
    """The rows of the log's files, oldest first: by the time each names, then by file, then by place in the file."""
    found: list[tuple[str, int, int, Row]] = []
    for index, text in enumerate(files):
        for place, block in enumerate(text.replace("\r\n", "\n").split("\n---\n")):
            fields = _fields(block)
            event = fields.get("Event")
            if event and len(found) < MAX_ROWS:
                time = fields.get("Timestamp", "")
                found.append((time, index, place, Row(event, time, fields)))
    found.sort(key=lambda entry: entry[:3])
    return [entry[3] for entry in found]


def open_question(log: list[Row], stage: str, revising: bool = False) -> dict | None:
    """The question of the stage that waits for the person's reply, or None.

    `stage` is the stage the work is on, and `revising` says that it is being
    revised after a Request Changes. When several questions wait on one
    reply, the one asked last is given, with how many wait with it.
    """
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
        if row.stage != stage:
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
        "unit": (asked.get("Unit") or "")[:MAX_NAME_LENGTH],
        "question": _lines(asked.get("Decision") or "")[:MAX_QUESTION_LENGTH],
        "choices": [choice[:MAX_CHOICE_LENGTH] for choice in options(asked.get("Options")) if choice][:MAX_CHOICES],
        "file": asked.get("Questions File") or "",
        "asked": asked.time[:MAX_NAME_LENGTH],
        # The other plain questions that wait on the same reply.
        "more": max(plain - (1 if asked.get("Checkpoint") is None else 0), 0),
    }


def answer_way(log: list[Row]) -> str | None:
    """How the person last said they answer a stage's questions: `guide`, `file` or `chat`; None when the log names no way."""
    open_at: dict[tuple[str, str], Row | None] = {}
    latest = None
    for row in log:
        if row.event not in PAIRING or _alone(row) or row.stage is None:
            continue
        key = (row.stage, row.get("Unit") or "")
        before = open_at.get(key)
        after = row if row.event == ASKED else (None if _answers(before, row) else before)
        if before is not None and after is None and row.event == "QUESTION_ANSWERED" and is_way_question(before):
            latest = way_of(row.get("Details")) or latest
        open_at[key] = after
    return latest


def confirmed(log: list[Row], stage: str) -> bool:
    """Whether the stage's answers were confirmed as they are ("Looks correct") since the stage last began."""
    said = None
    for row in log:
        if row.stage != stage or _alone(row):
            continue
        if row.event == STARTED:
            said = None
        elif row.event == CONFIRMED:
            said = (row.get("Details") or "").strip().casefold()
    return said is not None and said.startswith("looks correct")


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
