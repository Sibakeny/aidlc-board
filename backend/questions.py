"""Read AI-DLC question files (`*-questions.md`) and change one answer.

A question file is Markdown that AI-DLC writes. Every `## ` section that holds
an `[Answer]:` line is one item a person answers:

    ## Q1. [tag] Question text        <- numbered question, lettered options
    ## Consolidated Summary Confirmation   <- confirmation, dash options
    ## Plan Approval                  <- record AI-DLC wrote itself (read-only)

The file is handled as lines, and a line ends only at LF, CRLF or CR, as in
Markdown. Only the `[Answer]:` line of one item is ever rewritten, so
everything else stays byte-for-byte the same.

Options are lettered lines: `A. `, then each next letter, with `X. ` (Other)
last. The lines under one, up to the next, are that option's detail. Any other
lettered line is prose ("E. g. …"), not an option.

A section with no number takes the run of `- ` lines right above the answer
line as its options, when there is one; AI-DLC reads such an answer as the
option's exact words ("Looks correct"). Its summary bullets are told from the
options by the blank line (or the sentence) in between; with neither, the
whole run reads as options. Without such a run, its lettered lines are read.

A section that says "(select all that apply)" takes several letters, written
`A, C`. AI-DLC adds those words "to the question text": they are read in the
heading and in the lines under it, up to the first option, in any letter case.
A file written in Japanese has them in full-width brackets; those count too.
Free text goes after the letters: `X. my own idea`.
"""
from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable, Iterable
from dataclasses import asdict, dataclass, field

QUESTION = "question"
CONFIRMATION = "confirmation"
RECORD = "record"

SEVERAL_ANSWERS = "several-answers"
# Read in text made plain first (NFKC, case folded), so `（Select all that apply）` is the same words.
_SELECT_ALL = re.compile(r"\(\s*select all that apply\s*\)")
OTHER = "X"
MAX_NOTE_LENGTH = 2000

_LINE = re.compile(r"[^\r\n]*(?:\r\n|\n|\r)|[^\r\n]+\Z")
# Headings and option lines are read with `_section`, `_letter_option` and
# `_dash_option`, not with patterns: a pattern that may give up blanks to what
# follows them (such as `(.+?)\s*`) tries a long run of blanks again from every
# place in it, and one very long line would keep the backend busy for hours.
_ANY_TOP_HEADING = re.compile(r"^#{1,2} ")
_NUMBERED = re.compile(r"^Q(?P<number>\d+)\.\s*(?:\[(?P<tag>[^\]]*)\]\s*)?(?P<title>.*)\Z")
_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
_ANSWER = re.compile(r"^\[Answer\]:(?P<value>[^\r\n]*)(?P<eol>\r\n|\n|\r|)\Z")
# A `[Title Case Name]: value` line AI-DLC writes beside the answer, such as
# `[Approval Fingerprint]: sha256:…`. A Markdown link reference is not one: its
# label is not Title Case (`[docs]`), or its value is a link target.
_MARKER = re.compile(
    r"^\[(?P<name>[A-Z][A-Za-z0-9]*(?: [A-Z0-9][A-Za-z0-9]*)*)\]:\s*(?P<value>.*)"
)
_LINK_TARGET = re.compile(r"^(?:<|\.{0,2}/|#|mailto:|\S*://)")
_FENCE_OPEN = re.compile(r"^ {0,3}(?P<fence>`{3,}|~{3,})")
_KEY = re.compile(r"[A-Za-z](?![A-Za-z0-9])")
_KEY_SEPARATOR = re.compile(
    r"\s*(?:[,、，/&+・]|と|(?i:and)\b)\s*(?=[A-Za-z](?![A-Za-z0-9]))"
)
_WORD_AFTER_SPACE = re.compile(r"\s+[A-Za-z]")
_ENGLISH_ONE_LETTER_WORDS = "AaIi"
_NOTE_SEPARATORS = " \t.:：、,，-—–"


class QuestionFileError(ValueError):
    """The request cannot be applied to this question file."""


class UnknownItem(QuestionFileError):
    """No item with that id is in the file."""


class ReadOnlyItem(QuestionFileError):
    """The item is a record AI-DLC wrote itself; a person does not answer it here."""


class AmbiguousItem(QuestionFileError):
    """The section holds several `[Answer]:` lines, so no single one is the answer."""


@dataclass(frozen=True)
class Option:
    key: str
    text: str
    detail: str = ""


@dataclass(frozen=True)
class Item:
    id: str
    kind: str
    title: str
    tag: str | None
    context: str
    options: tuple[Option, ...]
    lettered: bool
    multiple: bool
    answer: str
    selected: tuple[str, ...]
    note: str
    problem: str | None
    answer_line: int = field(repr=False)

    @property
    def answered(self) -> bool:
        return not _blank(self.answer)

    @property
    def writable(self) -> bool:
        return self.kind != RECORD and self.problem is None

    def to_dict(self) -> dict:
        data = asdict(self)
        del data["answer_line"]
        data["answered"] = self.answered
        data["writable"] = self.writable
        return data


def parse(text: str) -> list[Item]:
    """Return every answerable item in the file, in file order, with unique ids."""
    lines = _split_lines(text)
    items: list[Item] = []
    seen: dict[str, int] = {}
    for ordinal, (start, end) in enumerate(_sections(lines), start=1):
        item = _item(lines, start, end, ordinal, seen)
        if item is not None:
            items.append(item)
    return items


def set_answer(text: str, item_id: str, answer: str) -> str:
    """Return the file text with one item's answer replaced.

    Only that item's `[Answer]:` line changes. When the answer is the one
    already there, the text comes back unchanged, byte for byte.
    """
    _require_one_plain_line(answer)
    answer = answer.strip()
    item = _writable_item(text, item_id)
    if answer == item.answer:
        return text
    lines = _split_lines(text)
    eol = _ANSWER.match(lines[item.answer_line]).group("eol")
    lines[item.answer_line] = ("[Answer]: " + answer if answer else "[Answer]:") + eol
    return "".join(lines)


def choose(text: str, item_id: str, selected: Iterable[str], note: str = "") -> str:
    """Return the file text with one item answered by picked options and a note.

    An answer that already says the same thing stays as it is written, so the
    text comes back unchanged, byte for byte.
    """
    item = _writable_item(text, item_id)
    answer = compose_answer(item, selected, note)
    if _selected(item.lettered, item.options, answer) == (item.selected, item.note):
        return text
    return set_answer(text, item_id, answer)


def compose_answer(item: Item, selected: Iterable[str], note: str = "") -> str:
    """The answer text for picked options and a note, as a person would write it.

    Letters are written in the options' order: `C`, `A, C`, `X. my own idea`.
    Free text with no letter picked is the Other option's text. An option
    without a letter is written as its exact words, and takes no note.
    """
    _require_one_plain_line(note)
    note = note.strip()
    if len(note) > MAX_NOTE_LENGTH:
        raise QuestionFileError("the note is too long")
    wanted = set(selected)
    picked = [option.key for option in item.options if option.key in wanted]
    if len(picked) != len(wanted):
        raise QuestionFileError("that option is not in this question")
    if not item.lettered:
        if not item.options:
            return note
        if note or len(picked) > 1:
            raise QuestionFileError("this item takes one of its options and no note")
        return picked[0] if picked else ""
    if note and not picked and any(option.key == OTHER for option in item.options):
        picked = [OTHER]
    if len(picked) > 1 and not item.multiple:
        raise QuestionFileError("this question takes one option")
    if OTHER in picked and not note:
        raise QuestionFileError("the Other option needs its text")
    keys = ", ".join(picked)
    return f"{keys}. {note}" if keys and note else keys or note


def _writable_item(text: str, item_id: str) -> Item:
    for item in parse(text):
        if item.id == item_id:
            break
    else:
        raise UnknownItem(item_id)
    if item.kind == RECORD:
        raise ReadOnlyItem(item_id)
    if item.problem == SEVERAL_ANSWERS:
        raise AmbiguousItem(item_id)
    return item


def _require_one_plain_line(answer: str) -> None:
    """Refuse anything that could start a new line for this or another reader.

    Control characters (LF, CR, VT, FF, NEL, the separators 0x1C-0x1F, NUL, …)
    and the Unicode line and paragraph separators are refused; a tab is fine.
    """
    for char in answer:
        if char != "\t" and unicodedata.category(char) in ("Cc", "Zl", "Zp"):
            raise QuestionFileError("an answer is one line of plain text")


def _split_lines(text: str) -> list[str]:
    """The text as lines with their endings kept; joining them gives the text back."""
    return _LINE.findall(text)


def _sections(lines: list[str]) -> list[tuple[int, int]]:
    """(heading line, end line) of each `## ` section, skipping fenced code."""
    starts: list[int] = []
    bounds: list[int] = []
    for index in _outside_fences(lines, 0, len(lines)):
        if _section(lines[index]) is not None:
            starts.append(len(bounds))
            bounds.append(index)
        elif _ANY_TOP_HEADING.match(lines[index]):
            bounds.append(index)
    bounds.append(len(lines))
    # A section ends at the next heading of its level or above, whichever kind that is.
    return [(bounds[place], bounds[place + 1]) for place in starts]


def _outside_fences(lines: list[str], start: int, end: int) -> list[int]:
    """Line numbers in [start, end) that are not inside a fenced code block.

    A fence opens with three or more backticks or tildes, indented at most
    three spaces, and closes with at least as many of the same character.
    """
    kept: list[int] = []
    closing: re.Pattern[str] | None = None
    for index in range(start, end):
        if closing is None:
            opening = _FENCE_OPEN.match(lines[index])
            if opening:
                fence = opening.group("fence")
                closing = re.compile(
                    r"^ {0,3}" + re.escape(fence[0]) + "{" + str(len(fence)) + r",}\s*\Z"
                )
            else:
                kept.append(index)
        elif closing.match(lines[index]):
            closing = None
    return kept


def _item(
    lines: list[str], start: int, end: int, ordinal: int, seen: dict[str, int]
) -> Item | None:
    body = _outside_fences(lines, start + 1, end)
    answer_lines = [i for i in body if _ANSWER.match(lines[i])]
    if not answer_lines:
        return None
    answer_line = answer_lines[0]
    answer = _ANSWER.match(lines[answer_line]).group("value").strip()

    heading = _section(lines[start])
    numbered = _NUMBERED.match(heading)
    before_answer = [i for i in body if i < answer_line]

    lettered = False
    options: tuple[Option, ...] = ()
    option_lines: list[int] = []
    if any(_is_marker(lines[i]) for i in body):
        kind = RECORD
    else:
        kind = QUESTION if numbered else CONFIRMATION
        if not numbered:
            option_lines = _trailing_run(lines, before_answer, _dash_option)
            options = tuple(
                Option(text, text)
                for text in (_dash_option(lines[i]) for i in option_lines)
            )
        if not option_lines:
            option_lines = _lettered_options(lines, before_answer)
            lettered = bool(option_lines)
            ends = option_lines[1:] + [answer_line]
            options = tuple(
                Option(
                    *_letter_option(lines[i]),
                    "".join(lines[i + 1 : stop]).strip(),
                )
                for i, stop in zip(option_lines, ends)
            )

    context_end = option_lines[0] if option_lines else answer_line
    context = "".join(lines[start + 1 : context_end]).strip()

    base_id = f"Q{numbered.group('number')}" if numbered else f"section-{ordinal}"
    seen[base_id] = seen.get(base_id, 0) + 1
    title = numbered.group("title").strip() if numbered else heading
    selected, note = _selected(lettered, options, answer)
    return Item(
        id=base_id if seen[base_id] == 1 else f"{base_id}-{seen[base_id]}",
        kind=kind,
        title=title,
        tag=(numbered.group("tag") or None) if numbered else None,
        context=context,
        options=options,
        lettered=lettered,
        multiple=lettered and _says_select_all(title, context),
        answer=answer,
        selected=selected,
        note=note,
        problem=SEVERAL_ANSWERS if len(answer_lines) > 1 else None,
        answer_line=answer_line,
    )


def _says_select_all(*texts: str) -> bool:
    """Whether the question's heading or its text carries AI-DLC's mark for several answers."""
    return any(_SELECT_ALL.search(unicodedata.normalize("NFKC", text).casefold()) for text in texts)


def _is_marker(line: str) -> bool:
    marker = _MARKER.match(line)
    return bool(marker) and marker.group("name") != "Answer" and not _LINK_TARGET.match(
        marker.group("value")
    )


def _lettered_options(lines: list[str], before_answer: list[int]) -> list[int]:
    """Option lines above the answer: `A. `, each next letter, `X. ` (Other) last.

    They start at the last `A. ` line that a `B. ` line follows. A lettered line
    that is neither the next letter nor `X` is prose, so it stays in the detail
    of the option above it.
    """
    lettered = [
        (i, option[0])
        for i, option in ((i, _letter_option(lines[i])) for i in before_answer)
        if option
    ]
    starts = [n for n, (_, key) in enumerate(lettered) if key == "A"]
    if not starts:
        return []
    last_b = max((n for n, (_, key) in enumerate(lettered) if key == "B"), default=-1)
    followed_by_b = [n for n in starts if n < last_b]
    first = (followed_by_b or starts)[-1]
    kept = [lettered[first][0]]
    last = "A"
    for index, key in lettered[first + 1 :]:
        if key == chr(ord(last) + 1) or key == "X":
            kept.append(index)
            last = key
            if key == "X":
                break
    return kept


def _trailing_run(lines: list[str], before_answer: list[int], option: Callable[[str], object]) -> list[int]:
    """The last run of option lines right above the answer line.

    Blank lines between the run and the answer are skipped. An indented line
    belongs to the option above it. Any other line ends the run.
    """
    run: list[int] = []
    for index in reversed(before_answer):
        line = lines[index]
        if not line.strip():
            if run:
                break
        elif option(line) is not None:
            run.append(index)
        elif line[0] not in " \t":
            break
    return list(reversed(run))


def _selected(lettered: bool, options: tuple[Option, ...], answer: str) -> tuple[tuple[str, ...], str]:
    """Which options the answer picks, and the free text that came with them."""
    if _blank(answer):
        return (), ""
    if not options:
        return (), answer
    texts = {option.key: option.text for option in options}
    if lettered:
        keys, note = _leading_keys(answer)
        if not keys or any(key not in texts for key in keys):
            return (), answer
        keys = list(dict.fromkeys(keys))
        if len(keys) == 1 and note.casefold() == texts[keys[0]].casefold():
            note = ""  # "A. Accept assumptions" repeats the option's own words
        return tuple(keys), note
    plain = answer.rstrip(".!").strip().casefold()
    for option in options:
        if option.key.casefold() == plain:
            return (option.key,), ""
    return (), answer


def _words(rest: str) -> str | None:
    """What a line says after its mark, without the blanks and the line end after it; None when the line says nothing.

    A line of blanks alone says its first blank: there is a line, with
    nothing in it to tell apart.
    """
    words = rest.rstrip()
    if words:
        return words
    return rest[0] if rest and rest[0] != "\n" else None


def _section(line: str) -> str | None:
    """The heading of a `## ` line; None for any other line."""
    return _words(line[3:]) if line.startswith("## ") else None


def _letter_option(line: str) -> tuple[str, str] | None:
    """The letter and the words of an `A. ` line; None for any other line."""
    if len(line) < 3 or line[0] not in _LETTERS or line[1:3] != ". ":
        return None
    words = _words(line[3:])
    return None if words is None else (line[0], words)


def _dash_option(line: str) -> str | None:
    """The words of a `- ` line; None for any other line."""
    return _words(line[2:]) if line.startswith("- ") else None


def _blank(answer: str) -> bool:
    """Whether the answer line holds no answer: nothing, or only the underscores that mark where to write, as AI-DLC reads it."""
    return not answer.strip("_")


def _leading_keys(answer: str) -> tuple[list[str], str]:
    """Split "C, D, X. note" into (["C", "D", "X"], "note").

    "c", "D（note）", "X: note", "A and C", "AとC" and "Cでお願いします" start with
    letters that name options. A lone "A" or "I" followed by a word is English
    prose ("A quick note", "B, I agree"), not a letter.
    """
    keys: list[str] = []
    position = 0
    note_from = 0
    while True:
        key = _KEY.match(answer, position)
        if not key:
            return [], answer
        separator = _KEY_SEPARATOR.match(answer, key.end())
        is_word = (
            not separator
            and key.group(0) in _ENGLISH_ONE_LETTER_WORDS
            and _WORD_AFTER_SPACE.match(answer, key.end())
        )
        if is_word:
            if not keys:
                return [], answer
            break
        keys.append(key.group(0).upper())
        note_from = key.end()
        if not separator:
            break
        position = separator.end()
    return keys, answer[note_from:].lstrip(_NOTE_SEPARATORS).rstrip()
