"""Read how far a piece of AI-DLC work has come, from its `aidlc-state.md`.

AI-DLC writes that file; this module only reads its text, and has no file or
network access of its own. Four parts are read:

    ## Project Information
    - **Project**: what is being built
    - **Scope**: mvp

    ## Phase Progress
    - **Ideation**: Active            <- Pending, Active, Verified or Skipped

    ## Stage Progress
    ### IDEATION PHASE
    - [x] intent-capture — EXECUTE    <- the box says how far the stage is,
    - [ ] market-research — SKIP         the word after the long dash is the plan

    ## Current Status
    - **Current Stage**: feasibility

A stage line is read the way AI-DLC itself reads it: `- [<box>] <name> — <plan>`.

    box  [ ] pending   [-] in-progress   [?] awaiting-approval
         [R] revising  [x] completed     [S] skipped (while the work ran)
    plan EXECUTE: the stage is part of this work.  SKIP: the plan leaves it out.

A stage the plan leaves out keeps its `[ ]` box, so "left out" is the plan
and "skipped" is the box. What is not there, or not in this shape, is left
out of the answer; nothing is guessed.

The count is the one `aidlc`'s own status gives ("Completion: 4/18 stages"):
the stages after Initialization that are done, or that the plan runs and
nobody skipped. Initialization is setup, done when the work was created, and
stays out of the count.

Construction may take one unit of work at a time through its per-unit stages
(`Construction Iteration: unit-major`, AI-DLC's default for work split into
units). While it does, AI-DLC keeps `Current Stage` on the first of those
stages and `Next Stage` on the one after it, and leaves the boxes of the
later ones open, whichever of them a unit is on; where the work is, is then
in `Active Unit` and `Unit Stage`, which are gone between a unit's steps.
`walk` says so, so that the page does not read those lines as the place.
"""
from __future__ import annotations

import re

BOXES = {" ": "pending", "-": "in-progress", "?": "awaiting-approval", "R": "revising", "x": "completed", "S": "skipped"}
PLANS = {"EXECUTE": "execute", "SKIP": "skip"}
PHASE_STATUSES = ("pending", "active", "verified", "skipped")
SETUP_PHASE = "initialization"
# The stages AI-DLC runs once for each unit of work (`for_each: unit-of-work` in its stage graph, 2.11.4).
BY_UNIT_PHASE = "construction"
BY_UNIT_STAGES = ("functional-design", "nfr-requirements", "nfr-design", "infrastructure-design", "code-generation")
# The stage that makes the units: without its work done there are none to take one at a time.
UNITS_STAGE = "units-generation"
# What `Status` says once the work is over: nothing of it is in hand then.
OVER = ("Completed", "Archived")

MAX_STAGES = 200
MAX_PHASES = 20
MAX_TITLE_LENGTH = 300
MAX_WORD_LENGTH = 100

_LINE_END = re.compile(r"\r\n|\n|\r")
_STAGE = re.compile(r"- \[([ xSR?-])\] (\S+)\s*—\s*(.*)")
_PLAN = re.compile(r"(EXECUTE|SKIP)\b")
# Headings and fields are read with the functions at the end of this file, not
# with patterns: a pattern that may give up blanks to what follows them (such
# as `(.*?)\s*`) tries a long run of blanks again from every place in it, and
# a state file with one very long line would keep the backend busy for hours.


def read(text: str) -> dict:
    """The progress a state file records, in the shape the page shows."""
    sections = _sections(text)
    about = _fields(sections.get("Project Information", []))
    now = _fields(sections.get("Current Status", []))
    run = _fields(sections.get("Runtime State", []))
    stages = _stages(sections.get("Stage Progress", []))
    to_do = [stage for stage in stages if _counted(stage)]
    unit = _cut(run.get("Active Unit"))
    return {
        "title": _cut(about.get("Project"), MAX_TITLE_LENGTH),
        "scope": _cut(about.get("Scope")),
        "started": _cut(about.get("Start Date")),
        "phases": _phases(sections.get("Phase Progress", [])),
        "stages": stages,
        "counts": {"planned": len(to_do), "completed": sum(1 for stage in to_do if stage["state"] == "completed")},
        "current": {
            "phase": _cut(now.get("Lifecycle Phase")).lower(),
            "stage": _cut(now.get("Current Stage")),
            "next": _cut(now.get("Next Stage")),
            "status": _cut(now.get("Status")),
            "updated": _cut(now.get("Last Updated")),
        },
        # The unit of work Construction is on, when the work is split into units.
        "unit": {"name": unit, "stage": _cut(run.get("Unit Stage")), "state": _cut(run.get("Unit State"))} if unit else None,
        "walk": None if _cut(now.get("Status")) in OVER else _walk(run, stages, _cut(now.get("Current Stage"))),
        "parked": _cut(now.get("Status")) not in OVER and _parked(run, _cut(now.get("Current Stage"))),
    }


def _parked(run: dict[str, str], current: str) -> bool:
    """Whether the work was set aside (`aidlc` park): AI-DLC then stops at each turn until a person comes back to it.

    AI-DLC itself takes the mark for a stale one once the work has moved past the stage it was set aside at, and goes on:
    the mark counts only while that stage is still the current one.
    """
    at = _cut(run.get("Parked At Stage"))
    return bool(_cut(run.get("Parked")) and at and at == current)


def _walk(run: dict[str, str], stages: list[dict], current: str) -> dict | None:
    """The stages Construction takes one unit at a time through, while the work is in them, and the one the unit in work is on ('' when the file does not say).

    None when the work is not in them, or is not run that way. Work whose units are owned by a team keeps its
    boxes another way, which is not read here. Without units made (the stage that makes them is not done) AI-DLC
    runs these stages one after the other, as any stage. One of them that is done is not gone through again: when
    the work comes back to a later one, the done ones stay done.
    """
    if _cut(run.get("Construction Iteration")) != "unit-major" or _cut(run.get("Unit Ownership")) == "team":
        return None
    if not any(stage["name"] == UNITS_STAGE and stage["state"] == "completed" for stage in stages):
        return None
    block = [
        stage["name"]
        for stage in stages
        if stage["phase"] == BY_UNIT_PHASE and stage["name"] in BY_UNIT_STAGES and stage["plan"] == "execute" and stage["state"] not in ("skipped", "completed")
    ]
    if current not in block:
        return None
    # AI-DLC writes the stage as it names it in the list (`code-generation`); words in another case or with spaces are read the same, to be safe.
    on = "-".join(_cut(run.get("Unit Stage")).lower().split()) if _cut(run.get("Active Unit")) else ""
    return {"stages": block, "stage": on if on in block else ""}


def _sections(text: str) -> dict[str, list[str]]:
    """The lines under each `## ` heading. The first section of a name is the one that counts."""
    sections: dict[str, list[str]] = {}
    lines: list[str] | None = None
    for line in _LINE_END.split(text):
        heading = _heading(line)
        if heading is not None:
            lines = [] if heading not in sections else None
            if lines is not None:
                sections[heading] = lines
        elif lines is not None:
            lines.append(line)
    return sections


def _fields(lines: list[str]) -> dict[str, str]:
    """The `- **Name**: value` lines of a section. The first line of a name is the one that counts."""
    fields: dict[str, str] = {}
    for line in lines:
        field = _field(line)
        if field:
            fields.setdefault(*field)
    return fields


def _phases(lines: list[str]) -> list[dict]:
    phases = []
    for name, status in _fields(lines).items():
        status = status.lower()
        phases.append({"name": _cut(name).lower(), "status": status if status in PHASE_STATUSES else ""})
    return phases[:MAX_PHASES]


def _stages(lines: list[str]) -> list[dict]:
    """The stage lines of the section. The first line of a name is the one that counts."""
    stages: dict[str, dict] = {}
    phase = ""
    for line in lines:
        heading = _phase(line)
        if heading is not None:
            phase = _cut(heading).lower()
            continue
        stage = _STAGE.fullmatch(line)
        if stage and len(stages) < MAX_STAGES and _cut(stage[2]) not in stages:
            plan = _PLAN.match(stage[3])
            stages[_cut(stage[2])] = {"phase": phase, "name": _cut(stage[2]), "state": BOXES[stage[1]], "plan": PLANS[plan[1]] if plan else ""}
    return list(stages.values())


def _counted(stage: dict) -> bool:
    """A stage of the work itself: after the setup, and done or still to be run."""
    if stage["phase"] == SETUP_PHASE:
        return False
    return stage["state"] == "completed" or (stage["plan"] == "execute" and stage["state"] != "skipped")


def _cut(value: str | None, length: int = MAX_WORD_LENGTH) -> str:
    return (value or "")[:length]


def _heading(line: str) -> str | None:
    """The words of a `## ` line, without the blanks around them; None for any other line."""
    if not line.startswith("## "):
        return None
    return line[2:].lstrip(" ").rstrip()


def _phase(line: str) -> str | None:
    """The name in a `### <NAME> PHASE` line; None for any other line.

    Spaces come after the marks, and a blank before the word `PHASE`; only
    blanks may follow it. The name has no blank at either end.
    """
    body = line.rstrip()
    if not line.startswith("### ") or not body.endswith("PHASE"):
        return None
    between = body[3:-5]  # after the marks, before the word
    rest = between.lstrip(" ")
    if not rest:
        return "" if len(between) >= 2 else None  # one space to follow the marks, one blank to stand before the word
    name = rest.rstrip()
    return name if name != rest else None  # the word stands apart from the name


def _field(line: str) -> tuple[str, str] | None:
    """The name and the value of a `- **Name**: value` line; None for any other line. The name ends at the first `**:` after its first character."""
    if not line.startswith("- **"):
        return None
    end = line.find("**:", 5)
    if end < 0:
        return None
    return line[4:end], line[end + 3:].lstrip(" \t").rstrip()
