"""Read AI-DLC question files (`*-questions.md`) and change one answer.

A question file is Markdown that AI-DLC writes. Every `## ` section that holds
an `[Answer]:` line is one item a person answers:

    ## Q1. [tag] Question text        <- numbered question, lettered options
    ## Consolidated Summary Confirmation   <- confirmation, dash options
    ## Plan Approval                  <- record AI-DLC wrote itself (read-only)

The file is handled as lines. Only the `[Answer]:` line of one item is ever
rewritten, so everything else stays byte-for-byte the same.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field

QUESTION = "question"
CONFIRMATION = "confirmation"
RECORD = "record"

_SECTION = re.compile(r"^## (?P<title>.+?)\s*$")
_ANY_TOP_HEADING = re.compile(r"^#{1,2} ")
_NUMBERED = re.compile(r"^Q(?P<number>\d+)\.\s*(?:\[(?P<tag>[^\]]*)\]\s*)?(?P<title>.*)$")
_LETTER_OPTION = re.compile(r"^(?P<key>[A-Z])\. (?P<text>.+?)\s*$")
_DASH_OPTION = re.compile(r"^- (?P<text>.+?)\s*$")
_ANSWER = re.compile(r"^\[Answer\]:(?P<value>[^\r\n]*)(?P<eol>\r?\n?)$")
_MARKER = re.compile(r"^\[(?P<name>[A-Za-z][A-Za-z ]*)\]:")
_FENCE = re.compile(r"^(```|~~~)")
_LEADING_LETTER = re.compile(r"^(?P<key>[A-Z])(?![A-Za-z])(?P<rest>.*)$", re.DOTALL)


class QuestionFileError(ValueError):
    """The request cannot be applied to this question file."""


class UnknownItem(QuestionFileError):
    """No item with that id is in the file."""


class ReadOnlyItem(QuestionFileError):
    """The item is a record AI-DLC wrote itself; a person does not answer it here."""


@dataclass(frozen=True)
class Option:
    key: str
    text: str


@dataclass(frozen=True)
class Item:
    id: str
    kind: str
    title: str
    tag: str | None
    context: str
    options: tuple[Option, ...]
    answer: str
    selected: str | None
    note: str
    answer_line: int = field(repr=False)

    @property
    def answered(self) -> bool:
        return bool(self.answer)

    def to_dict(self) -> dict:
        data = asdict(self)
        del data["answer_line"]
        data["answered"] = self.answered
        return data


def parse(text: str) -> list[Item]:
    """Return every answerable item in the file, in file order."""
    lines = text.splitlines(keepends=True)
    items: list[Item] = []
    for ordinal, (start, end) in enumerate(_sections(lines), start=1):
        item = _item(lines, start, end, ordinal)
        if item is not None:
            items.append(item)
    return items


def set_answer(text: str, item_id: str, answer: str) -> str:
    """Return the file text with one item's answer replaced.

    Only that item's `[Answer]:` line changes. When the answer is the one
    already there, the text comes back unchanged, byte for byte.
    """
    if "\n" in answer or "\r" in answer:
        raise QuestionFileError("an answer is one line")
    answer = answer.strip()
    for item in parse(text):
        if item.id == item_id:
            break
    else:
        raise UnknownItem(item_id)
    if item.kind == RECORD:
        raise ReadOnlyItem(item_id)
    if answer == item.answer:
        return text
    lines = text.splitlines(keepends=True)
    eol = _ANSWER.match(lines[item.answer_line]).group("eol")
    lines[item.answer_line] = ("[Answer]: " + answer if answer else "[Answer]:") + eol
    return "".join(lines)


def _sections(lines: list[str]) -> list[tuple[int, int]]:
    """(heading line, end line) of each `## ` section, skipping fenced code."""
    starts: list[int] = []
    bounds: list[int] = []
    for index in _outside_fences(lines, 0, len(lines)):
        if _SECTION.match(lines[index]):
            starts.append(index)
            bounds.append(index)
        elif _ANY_TOP_HEADING.match(lines[index]):
            bounds.append(index)
    bounds.append(len(lines))
    return [(start, next(b for b in bounds if b > start)) for start in starts]


def _outside_fences(lines: list[str], start: int, end: int) -> list[int]:
    """Line numbers in [start, end) that are not inside a fenced code block."""
    kept: list[int] = []
    fence: str | None = None
    for index in range(start, end):
        marker = _FENCE.match(lines[index])
        if fence is None:
            if marker:
                fence = marker.group(1)
            else:
                kept.append(index)
        elif marker and marker.group(1) == fence:
            fence = None
    return kept


def _item(lines: list[str], start: int, end: int, ordinal: int) -> Item | None:
    body = _outside_fences(lines, start + 1, end)
    answer_line = next((i for i in body if _ANSWER.match(lines[i])), None)
    if answer_line is None:
        return None
    answer = _ANSWER.match(lines[answer_line]).group("value").strip()

    heading = _SECTION.match(lines[start]).group("title")
    numbered = _NUMBERED.match(heading)
    other_markers = any(
        _MARKER.match(lines[i]) and not _ANSWER.match(lines[i]) for i in body
    )
    before_answer = [i for i in body if i < answer_line]

    if other_markers:
        kind, options, option_lines = RECORD, (), []
    elif numbered:
        kind = QUESTION
        option_lines = [i for i in before_answer if _LETTER_OPTION.match(lines[i])]
        options = tuple(
            Option(m.group("key"), m.group("text"))
            for m in (_LETTER_OPTION.match(lines[i]) for i in option_lines)
        )
    else:
        kind = CONFIRMATION
        option_lines = _trailing_dash_block(lines, before_answer)
        options = tuple(
            Option(text, text)
            for text in (_DASH_OPTION.match(lines[i]).group("text") for i in option_lines)
        )

    context_end = option_lines[0] if option_lines else answer_line
    context = "".join(lines[start + 1 : context_end]).strip()
    if kind == RECORD:
        context = "".join(lines[start + 1 : answer_line]).strip()

    selected, note = _selected(kind, options, answer)
    return Item(
        id=f"Q{numbered.group('number')}" if numbered else f"section-{ordinal}",
        kind=kind,
        title=numbered.group("title").strip() if numbered else heading,
        tag=(numbered.group("tag") or None) if numbered else None,
        context=context,
        options=options,
        answer=answer,
        selected=selected,
        note=note,
        answer_line=answer_line,
    )


def _trailing_dash_block(lines: list[str], before_answer: list[int]) -> list[int]:
    """The last run of top-level `- ` lines right above the answer line."""
    block: list[int] = []
    for index in reversed(before_answer):
        if not lines[index].strip():
            if block:
                break
            continue
        if _DASH_OPTION.match(lines[index]):
            block.append(index)
        else:
            break
    return list(reversed(block))


def _selected(kind: str, options: tuple[Option, ...], answer: str) -> tuple[str | None, str]:
    """Which option the answer picks, and the free text that came with it."""
    if not answer or not options:
        return None, answer
    if kind == QUESTION:
        match = _LEADING_LETTER.match(answer)
        if match and any(option.key == match.group("key") for option in options):
            return match.group("key"), match.group("rest").strip()
        return None, answer
    for option in options:
        if option.key.casefold() == answer.casefold():
            return option.key, ""
    return None, answer
