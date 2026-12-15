"""Read the code plan question a piece of AI-DLC work waits on a person to answer.

Two things of a piece of work can wait for a person's approval:

    a stage's gate    the stage's box in `aidlc-state.md` is `[?]`. `progress.py`
                      reads that; nothing here adds to it.
    a code plan       before Code Generation builds from a plan, AI-DLC asks the
                      person to approve the plan. The state file does not say
                      so. AI-DLC keeps the question in two working files:

        <record>/.aidlc-engine/active-directive.json
            the step AI-DLC handed out last. It is the plan question while
            `kind` is "ask" and `ask_type` is "plan-approval".
        aidlc/.aidlc-sessions/plan-approval/ask-<key>.json
            the question: its words, its choices and the units it asks about.
            <key> is the first 24 hex digits of the SHA-256 of the work's id.

This module only reads the text of those two, and has no file or network
access of its own. They are AI-DLC's working files, not a format it promises
to keep: what is not in the shape read here is no question, and nothing is
guessed. A step AI-DLC itself would call out of date (the state file changed
after it) is not told apart here, so a question can be shown a little longer
than it is open.

Other steps are questions too, of AI-DLC's own: which plan to follow, which
piece of work a request belongs to, and the like. Their words are in no file,
only in the chat, so of those only the type is read (`asked_in_chat`).

Nothing is answered here. The answer is the person's own message in their
chat, which AI-DLC reads there.
"""
from __future__ import annotations

import hashlib
import json
import re

ASK_TYPE = "plan-approval"
NO_WORK_ID = "bare-space"  # the id AI-DLC files the question under when the work has none
MAX_QUESTION_LENGTH = 4000
MAX_CHOICES = 8
MAX_CHOICE_LENGTH = 200
MAX_UNITS = 50
MAX_NAME_LENGTH = 100
# The questions AI-DLC asks as a step of its own, other than the code plan question, by its names for them.
CHAT_ASKS = frozenset({
    "scope-confirm", "compose-offer", "intent-pick", "unit-paused", "new-work-routing", "project-type",
    "construction-staffing", "repo-scope", "units-repos", "unit-plan-change", "guard-recovery", "unit-claim",
    "legacy-plan-approval-recovery", "team-handover", "ai-dlc-update",
})

_ASK_ID = re.compile(r"[a-f0-9]{32}")


def asked_of(step: str) -> str | None:
    """The id of the work the step asks the code plan question of, or None when the step is anything else."""
    marker = _object(step)
    if marker is None or _number(marker.get("version")) != 2 or marker.get("kind") != "ask" or marker.get("ask_type") != ASK_TYPE:
        return None
    work = marker.get("intent_uuid")
    if work is None:
        return NO_WORK_ID
    return work if isinstance(work, str) and _bytes(work) is not None else None


def asked_in_chat(step: str) -> dict | None:
    """The question of AI-DLC's own the step is, when only the chat shows its words: its type and its stage. None for any other step."""
    marker = _object(step)
    if marker is None or _number(marker.get("version")) != 2 or marker.get("kind") != "ask":
        return None
    kind, stage = marker.get("ask_type"), marker.get("stage")
    if not isinstance(kind, str) or kind not in CHAT_ASKS:
        return None
    return {"type": kind, "stage": stage[:MAX_NAME_LENGTH] if isinstance(stage, str) else ""}


def ask_file(work: str) -> str:
    """The name of the file AI-DLC keeps the work's code plan question in."""
    return f"ask-{hashlib.sha256(_bytes(work) or b'').hexdigest()[:24]}.json"


def plan_question(ask: str, work: str) -> dict | None:
    """The code plan question of the work that still waits for an answer, or None."""
    record = _object(ask)
    if record is None or _number(record.get("version")) != 1 or record.get("intentId") != work:
        return None
    if not isinstance(record.get("askId"), str) or not _ASK_ID.fullmatch(record["askId"]):
        return None
    # "editing": the person said they would edit the plan themselves. An answer on record is carried out at AI-DLC's next step.
    if record.get("mode") != "ask" or record.get("results"):
        return None
    question, choices, targets = record.get("question"), record.get("choices"), record.get("targets")
    if not isinstance(question, str) or not question.strip():
        return None
    if not isinstance(choices, list) or not 0 < len(choices) <= MAX_CHOICES or not all(isinstance(choice, str) and choice.strip() for choice in choices):
        return None
    if not isinstance(targets, list) or not targets or not all(isinstance(target, dict) for target in targets):
        return None
    units = [target["unit"][:MAX_NAME_LENGTH] for target in targets if isinstance(target.get("unit"), str) and target["unit"].strip()]
    asked = record.get("issuedAt")
    return {
        "question": question.strip()[:MAX_QUESTION_LENGTH],
        "choices": [choice.strip()[:MAX_CHOICE_LENGTH] for choice in choices],
        "units": units[:MAX_UNITS],
        "asked": asked[:MAX_NAME_LENGTH] if isinstance(asked, str) else "",
    }


def _object(text: str) -> dict | None:
    try:
        value = json.loads(text.removeprefix("\ufeff"))
    except (ValueError, RecursionError):
        return None
    return value if isinstance(value, dict) else None


def _number(value: object) -> int | float | None:
    """A JSON number; `true` is not one."""
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def _bytes(text: str) -> bytes | None:
    try:
        return text.encode("utf-8")
    except UnicodeEncodeError:  # half of a surrogate pair, which JSON can spell and UTF-8 cannot
        return None
