"""Reading how far a piece of AI-DLC work has come from its `aidlc-state.md`."""
import json
import os
import re
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tests"))

import progress  # noqa: E402
import records  # noqa: E402
from project import OLDER_RECORD, RECORD, STATE, WISH, SampleProject  # noqa: E402

SAMPLE = STATE.read_text(encoding="utf-8")
# What `aidlc` 2.11.3 wrote for one piece of work, and what its own status said about it; see fixtures/aidlc/README.md.
REAL_STATE = (ROOT / "tests" / "fixtures" / "aidlc" / "state.md").read_text(encoding="utf-8")
REAL_STATUS = (ROOT / "tests" / "fixtures" / "aidlc" / "status.txt").read_text(encoding="utf-8")


def stages(text):
    return {stage["name"]: stage for stage in progress.read(text)["stages"]}


def state_with(*lines):
    return "## Stage Progress\n### IDEATION PHASE\n" + "\n".join(lines) + "\n"


class RealStateTest(unittest.TestCase):
    """The file the tool wrote is read, and counted the way the tool's own status counts it."""

    def test_the_count_is_the_one_the_tool_itself_gives(self):
        said = re.search(r"^Completion:\s+(\d+)/(\d+) stages", REAL_STATUS, re.MULTILINE)
        self.assertEqual((said[1], said[2]), ("1", "18"))
        self.assertEqual(progress.read(REAL_STATE)["counts"], {"planned": int(said[2]), "completed": int(said[1])})

    def test_every_stage_line_the_tool_wrote_is_read(self):
        read = progress.read(REAL_STATE)
        self.assertEqual(len(read["stages"]), len(re.findall(r"^- \[.\] ", REAL_STATE, re.MULTILINE)))
        self.assertEqual(len(read["stages"]), 33)
        self.assertEqual({stage["plan"] for stage in read["stages"]}, {"execute", "skip"})  # no line's plan went unread
        self.assertEqual(
            {name: stage["state"] for name, stage in stages(REAL_STATE).items() if stage["state"] not in ("pending", "completed")},
            {"intent-capture": "awaiting-approval", "feasibility": "skipped", "scope-definition": "revising"},
        )
        self.assertEqual([stage["name"] for stage in read["stages"] if stage["state"] == "completed"], ["workspace-scaffold", "workspace-detection", "state-init", "rough-mockups"])

    def test_the_rest_of_the_file_is_read_too(self):
        read = progress.read(REAL_STATE)
        self.assertEqual((read["title"], read["scope"], read["started"]), ("a small booking page for shared meeting rooms", "mvp", "2026-12-14T05:04:02Z"))
        self.assertEqual(
            [(phase["name"], phase["status"]) for phase in read["phases"]],
            [("initialization", "verified"), ("ideation", "active"), ("inception", "pending"), ("construction", "pending"), ("operation", "skipped")],
        )
        self.assertEqual(read["current"], {"phase": "ideation", "stage": "intent-capture", "next": "feasibility", "status": "Running", "updated": "2026-12-14T05:04:02Z"})
        self.assertIsNone(read["unit"])  # its Runtime State section names no unit


class ReadTest(unittest.TestCase):
    """The sample is made up, in the shape AI-DLC 2.11 writes; see docs/spec.md."""

    def test_the_stages_to_run_and_the_stages_left_out(self):
        read = progress.read(SAMPLE)
        run = [stage["name"] for stage in read["stages"] if stage["plan"] == "execute"]
        left_out = [stage["name"] for stage in read["stages"] if stage["plan"] == "skip"]
        self.assertEqual(len(read["stages"]), 33)
        self.assertEqual(len(run), 22)
        self.assertEqual(run[:5], ["workspace-scaffold", "workspace-detection", "state-init", "intent-capture", "feasibility"])
        self.assertEqual(
            left_out,
            [
                "market-research", "team-formation", "approval-handoff", "reverse-engineering", "deployment-pipeline",
                "environment-provisioning", "deployment-execution", "observability-setup", "incident-response",
                "performance-validation", "feedback-optimization",
            ],
        )
        self.assertEqual({stage["state"] for stage in read["stages"] if stage["plan"] == "skip"}, {"pending"})  # left out: the box never moves

    def test_each_stage_has_its_phase_and_how_far_it_is(self):
        read = stages(SAMPLE)
        self.assertEqual(read["intent-capture"], {"phase": "ideation", "name": "intent-capture", "state": "completed", "plan": "execute"})
        self.assertEqual(read["rough-mockups"], {"phase": "ideation", "name": "rough-mockups", "state": "skipped", "plan": "execute"})
        self.assertEqual(read["requirements-analysis"], {"phase": "inception", "name": "requirements-analysis", "state": "awaiting-approval", "plan": "execute"})
        self.assertEqual(read["user-stories"], {"phase": "inception", "name": "user-stories", "state": "pending", "plan": "execute"})
        self.assertEqual(read["ci-pipeline"]["phase"], "construction")
        self.assertEqual(read["feedback-optimization"], {"phase": "operation", "name": "feedback-optimization", "state": "pending", "plan": "skip"})

    def test_the_count_is_the_one_ai_dlcs_own_status_gives(self):
        # 22 stages are in the plan. Three are the setup, and one was skipped on the way: 18 are the work, and 4 are done.
        self.assertEqual(progress.read(SAMPLE)["counts"], {"planned": 18, "completed": 4})

    def test_the_setup_is_not_counted(self):
        text = "## Stage Progress\n### INITIALIZATION PHASE\n- [x] state-init — EXECUTE\n- [-] late-setup — EXECUTE\n### IDEATION PHASE\n- [x] a — EXECUTE\n- [ ] b — EXECUTE\n"
        self.assertEqual(progress.read(text)["counts"], {"planned": 2, "completed": 1})
        self.assertEqual(len(progress.read(text)["stages"]), 4)  # the setup is still listed

    def test_what_was_skipped_on_the_way_is_not_counted_and_what_was_done_is(self):
        text = state_with(
            "- [x] done — EXECUTE",
            "- [x] done-before-the-plan-dropped-it — SKIP",
            "- [S] skipped — EXECUTE",
            "- [S] skipped-and-dropped — SKIP",
            "- [?] waiting — EXECUTE",
            "- [R] revising — EXECUTE",
            "- [-] working — EXECUTE",
            "- [-] working-though-dropped — SKIP",
            "- [ ] to-come — EXECUTE",
            "- [ ] left-out — SKIP",
        )
        self.assertEqual(progress.read(text)["counts"], {"planned": 6, "completed": 2})

    def test_the_phases_the_current_stage_and_the_work_itself(self):
        read = progress.read(SAMPLE)
        self.assertEqual(
            read["phases"],
            [
                {"name": "initialization", "status": "verified"},
                {"name": "ideation", "status": "verified"},
                {"name": "inception", "status": "active"},
                {"name": "construction", "status": "pending"},
                {"name": "operation", "status": "skipped"},
            ],
        )
        self.assertEqual(
            read["current"],
            {"phase": "inception", "stage": "requirements-analysis", "next": "user-stories", "status": "Running", "updated": "2026-12-02T03:04:05Z"},
        )
        self.assertEqual((read["title"], read["scope"], read["started"]), ("社内の備品を予約できる小さな Web アプリ", "mvp", "2026-12-01T09:00:00Z"))
        self.assertIsNone(read["unit"])

    def test_every_box_has_its_own_state(self):
        boxes = {" ": "pending", "-": "in-progress", "?": "awaiting-approval", "R": "revising", "x": "completed", "S": "skipped"}
        self.assertEqual(progress.BOXES, boxes)
        text = state_with(*(f"- [{box}] stage-{number} — EXECUTE" for number, box in enumerate(boxes)))
        self.assertEqual([stage["state"] for stage in progress.read(text)["stages"]], list(boxes.values()))

    def test_a_line_of_another_shape_is_not_a_stage(self):
        text = state_with(
            "- [x] good — EXECUTE",
            "- [X] capital-box — EXECUTE",
            "- [y] unknown-box — EXECUTE",
            "- [] no-box — EXECUTE",
            "- [x] no-dash EXECUTE",
            "- [x] short-dash - EXECUTE",
            "- [x]  two-spaces — EXECUTE",
            "  - [x] indented — EXECUTE",
            "* [x] star — EXECUTE",
            "- [x] two words — EXECUTE",
            "<!-- - [x] in-a-comment — EXECUTE -->",
            "- **Depth**: Standard",
            "",
        )
        self.assertEqual([stage["name"] for stage in progress.read(text)["stages"]], ["good"])

    def test_the_plan_is_the_word_right_after_the_dash(self):
        text = state_with(
            "- [ ] a — EXECUTE",
            "- [ ] b — SKIP",
            "- [ ] c —SKIP (not needed here)",
            "- [x] d  —  EXECUTE",
            "- [ ] e — EXECUTED",
            "- [ ] f — maybe SKIP",
            "- [ ] g — skip",
            "- [ ] h — ",
        )
        self.assertEqual([stage["plan"] for stage in progress.read(text)["stages"]], ["execute", "skip", "skip", "execute", "", "", "", ""])
        self.assertEqual(progress.read(text)["counts"], {"planned": 2, "completed": 1})  # a plan that cannot be read is not counted in

    def test_only_the_stage_progress_section_holds_stages(self):
        text = "## Notes\n- [x] elsewhere — EXECUTE\n\n## Stage Progress\n- [x] before-any-phase — EXECUTE\n### INCEPTION PHASE\n- [-] inside — EXECUTE\n\n## Current Status\n- [x] after — EXECUTE\n"
        self.assertEqual(
            progress.read(text)["stages"],
            [
                {"phase": "", "name": "before-any-phase", "state": "completed", "plan": "execute"},
                {"phase": "inception", "name": "inside", "state": "in-progress", "plan": "execute"},
            ],
        )

    def test_the_first_section_and_the_first_line_of_a_name_count(self):
        text = "## Current Status\n- **Current Stage**: first\n- **Current Stage**: second\n\n## Current Status\n- **Current Stage**: third\n- **Status**: Completed\n"
        self.assertEqual((progress.read(text)["current"]["stage"], progress.read(text)["current"]["status"]), ("first", ""))

    def test_the_first_stage_line_of_a_name_counts(self):
        text = state_with("- [x] a — EXECUTE", "- [ ] b — EXECUTE", "- [ ] a — SKIP", "- [x] b — EXECUTE")
        read = progress.read(text)
        self.assertEqual([(stage["name"], stage["state"], stage["plan"]) for stage in read["stages"]], [("a", "completed", "execute"), ("b", "pending", "execute")])
        self.assertEqual(read["counts"], {"planned": 2, "completed": 1})

    def test_the_unit_in_work_is_read_when_there_is_one(self):
        text = "## Runtime State\n- **Revision Count**: 1\n\n- **Active Unit**: u2-booking\n\n- **Unit Stage**: code-generation\n\n- **Unit State**: in-progress\n"
        self.assertEqual(progress.read(text)["unit"], {"name": "u2-booking", "stage": "code-generation", "state": "in-progress"})
        self.assertIsNone(progress.read("## Runtime State\n- **Active Unit**:\n- **Unit Stage**: x\n")["unit"])

    def test_work_taken_one_unit_at_a_time_says_so_and_where_the_unit_is(self):
        def state(current="functional-design", run="- **Construction Iteration**: unit-major\n", construction=None):
            lines = construction or ["- [-] functional-design — EXECUTE", "- [ ] nfr-requirements — EXECUTE", "- [ ] nfr-design — SKIP", "- [ ] infrastructure-design — EXECUTE", "- [ ] code-generation — EXECUTE", "- [ ] build-and-test — EXECUTE"]
            return (
                f"## Runtime State\n{run}\n## Stage Progress\n### INCEPTION PHASE\n- [x] units-generation — EXECUTE\n### CONSTRUCTION PHASE\n"
                + "\n".join(lines)
                + f"\n\n## Current Status\n- **Current Stage**: {current}\n- **Next Stage**: nfr-requirements\n"
            )

        block = ["functional-design", "nfr-requirements", "infrastructure-design", "code-generation"]  # the plan leaves nfr-design out
        # Between a unit's steps the file names no unit: the work is in the stages, and the file does not say where.
        self.assertEqual(progress.read(state())["walk"], {"stages": block, "stage": ""})
        unit = "- **Construction Iteration**: unit-major\n- **Active Unit**: u2-booking\n- **Unit Stage**: {}\n- **Unit State**: in-progress\n"
        # The current stage stays on the first of them; the unit's own stage is the place.
        self.assertEqual(progress.read(state(run=unit.format("code-generation")))["walk"], {"stages": block, "stage": "code-generation"})
        self.assertEqual(progress.read(state(run=unit.format("Code Generation")))["walk"]["stage"], "code-generation")
        # A stage that is not one of them is not passed on as the place.
        for other in ("nfr-design", "build-and-test", "<b>x</b>", ""):
            self.assertEqual(progress.read(state(run=unit.format(other)))["walk"]["stage"], "", other)
        # A unit's stage without a unit is not read.
        self.assertEqual(progress.read(state(run="- **Construction Iteration**: unit-major\n- **Unit Stage**: code-generation\n"))["walk"]["stage"], "")
        # A stage skipped while the work ran is not one of them.
        skipped = ["- [-] functional-design — EXECUTE", "- [S] nfr-requirements — EXECUTE", "- [ ] code-generation — EXECUTE"]
        self.assertEqual(progress.read(state(construction=skipped))["walk"]["stages"], ["functional-design", "code-generation"])
        # Nor is one that is done: work that came back to a later stage goes through that one only.
        back = ["- [x] functional-design — EXECUTE", "- [x] nfr-requirements — EXECUTE", "- [-] code-generation — EXECUTE", "- [ ] build-and-test — EXECUTE"]
        self.assertEqual(progress.read(state(current="code-generation", construction=back))["walk"], {"stages": ["code-generation"], "stage": ""})
        self.assertIsNone(progress.read(state(current="functional-design", construction=back))["walk"])
        # The stages wait for approval as a whole with the box of the first: they are still those stages.
        asked = ["- [?] functional-design — EXECUTE", "- [ ] nfr-requirements — EXECUTE", "- [ ] code-generation — EXECUTE"]
        self.assertEqual(progress.read(state(construction=asked))["walk"]["stages"], ["functional-design", "nfr-requirements", "code-generation"])

    def test_work_is_not_taken_one_unit_at_a_time_unless_the_file_says_so_and_the_work_is_in_those_stages(self):
        def walk(current="functional-design", run="- **Construction Iteration**: unit-major\n", phase="CONSTRUCTION", units="- [x] units-generation — EXECUTE", status="Running"):
            text = f"## Runtime State\n{run}\n## Stage Progress\n### INCEPTION PHASE\n{units}\n### {phase} PHASE\n- [-] functional-design — EXECUTE\n- [ ] code-generation — EXECUTE\n- [ ] build-and-test — EXECUTE\n\n## Current Status\n- **Current Stage**: {current}\n- **Status**: {status}\n"
            return progress.read(text)["walk"]

        self.assertEqual(walk(), {"stages": ["functional-design", "code-generation"], "stage": ""})
        self.assertIsNone(walk(run=""))
        self.assertIsNone(walk(run="- **Construction Iteration**: stage-major\n"))
        # Work whose units a team owns keeps its boxes another way, which is not read.
        self.assertIsNone(walk(run="- **Construction Iteration**: unit-major\n- **Unit Ownership**: team\n"))
        self.assertEqual(walk(run="- **Construction Iteration**: unit-major\n- **Unit Ownership**: solo\n")["stage"], "")
        # Before and after those stages the file's own lines are the place.
        for current in ("units-generation", "build-and-test", ""):
            self.assertIsNone(walk(current=current), current)
        self.assertIsNone(walk(phase="INCEPTION"))
        self.assertIsNone(progress.read("")["walk"])
        # Work that is over is in no stage.
        for status in ("Completed", "Archived"):
            self.assertIsNone(walk(status=status), status)
        self.assertIsNotNone(walk(status="Parked"))
        # Without units made, AI-DLC runs these stages one after the other.
        for units in ("- [ ] units-generation — SKIP", "- [S] units-generation — EXECUTE", "- [ ] units-generation — EXECUTE", "- [-] units-generation — EXECUTE", ""):
            self.assertIsNone(walk(units=units), units)

    def test_work_set_aside_says_so_while_it_is_at_the_stage_it_was_set_aside_at(self):
        def parked(run, current="user-stories", status="Running"):
            return progress.read(f"## Current Status\n- **Current Stage**: {current}\n- **Status**: {status}\n\n## Runtime State\n- **Revision Count**: 0\n{run}")["parked"]

        mark = "- **Parked**: 2026-12-02T03:04:05Z\n- **Parked At Stage**: user-stories\n- **Parked By**: someone\n"
        self.assertIs(parked(mark), True)
        self.assertIs(parked(""), False)
        # AI-DLC takes the mark away when the person comes back to the work.
        self.assertIs(parked("- **Parked At Stage**: user-stories\n"), False)
        self.assertIs(parked("- **Parked**:\n- **Parked At Stage**: user-stories\n"), False)
        # A mark of a stage the work has moved past is a stale one, as AI-DLC itself takes it; so is one that names no stage.
        self.assertIs(parked(mark, current="units-generation"), False)
        self.assertIs(parked("- **Parked**: 2026-12-02T03:04:05Z\n"), False)
        # Work that is over is not set aside.
        for status in ("Completed", "Archived"):
            self.assertIs(parked(mark, status=status), False, status)
        self.assertIs(progress.read(SAMPLE)["parked"], False)

    def test_a_phase_status_that_is_not_one_of_the_four_is_not_passed_on(self):
        text = "## Phase Progress\n- **Ideation**: Verified\n- **Inception**: ACTIVE\n- **Construction**: Almost\n- **Operation**:\n"
        self.assertEqual([phase["status"] for phase in progress.read(text)["phases"]], ["verified", "active", "", ""])

    def test_every_kind_of_line_end_is_read(self):
        for end in ("\n", "\r\n", "\r"):
            with self.subTest(end=repr(end)):
                read = progress.read(SAMPLE.replace("\n", end))
                self.assertEqual((len(read["stages"]), read["counts"], read["current"]["stage"]), (33, {"planned": 18, "completed": 4}, "requirements-analysis"))

    def test_a_file_of_another_kind_gives_an_empty_answer(self):
        empty = {
            "title": "", "scope": "", "started": "", "phases": [], "stages": [], "counts": {"planned": 0, "completed": 0},
            "current": {"phase": "", "stage": "", "next": "", "status": "", "updated": ""}, "unit": None,
            "walk": None,
            "parked": False,
        }
        for text in ("", "# Just a heading\n\nSome words.\n", "## Stage Progress", "\x00\x01"):
            with self.subTest(text=text):
                self.assertEqual(progress.read(text), empty)

    def test_long_values_and_long_lists_are_cut(self):
        text = "## Project Information\n- **Project**: " + "p" * 5000 + "\n- **Scope**: " + "s" * 5000 + "\n\n## Stage Progress\n"
        text += "".join(f"- [x] {number}{'n' * 500} — EXECUTE\n" for number in range(500))
        text += "\n## Phase Progress\n" + "".join(f"- **P{number}**: Active\n" for number in range(50))
        read = progress.read(text)
        self.assertEqual((len(read["title"]), len(read["scope"])), (progress.MAX_TITLE_LENGTH, progress.MAX_WORD_LENGTH))
        self.assertEqual((len(read["stages"]), len(read["phases"])), (progress.MAX_STAGES, progress.MAX_PHASES))
        self.assertEqual(len(read["stages"][0]["name"]), progress.MAX_WORD_LENGTH)


class RecordsTest(unittest.TestCase):
    """Finding the state files of a project."""

    def test_every_piece_of_work_is_listed_newest_first_with_the_active_one_marked(self):
        with SampleProject() as project:
            before = project.snapshot()
            found = records.progress_records(str(project.path))
            self.assertEqual(project.snapshot(), before)  # reading changes nothing
        self.assertEqual([(record["space"], record["intent"], record["active"]) for record in found], [("default", "261201-sample", True), ("default", "261105-older", False)])
        self.assertEqual((found[0]["title"], found[0]["current"]["status"]), ("社内の備品を予約できる小さな Web アプリ", "Running"))
        self.assertEqual((found[1]["title"], found[1]["current"]["status"]), ("古い作業", "Completed"))
        self.assertEqual(found[0]["counts"], {"planned": 18, "completed": 4})
        self.assertEqual(len(found[0]["stages"]), 33)

    def test_the_one_in_work_says_what_it_was_begun_with(self):
        with SampleProject() as project:
            kept = project.records / RECORD / "project-description.json"

            def wishes():
                return [record["wish"] for record in records.progress_records(str(project.path))]

            self.assertEqual(wishes(), [WISH, ""])  # whole for the one in work; the other's file is not opened
            title = "社内の備品を予約できる小さな Web アプリ"
            for odd in (b"", b"{", b"[1]", b"7", b'"  "', b"\xff\xfe", b"[" * 100_000, b'"\\ud800 half"', b'"' + b"x" * records.MAX_FILE_BYTES + b'"'):
                kept.write_bytes(odd)
                self.assertEqual(wishes(), [title, ""], odd[:10])  # the state file's line stands in
            kept.write_text(json.dumps("あ" * (records.MAX_WISH_LENGTH + 1)), encoding="utf-8")
            self.assertEqual(wishes()[0], "あ" * (records.MAX_WISH_LENGTH - 1) + "…")
            kept.unlink()
            self.assertEqual(wishes(), [title, ""])
            outside = project.path.parent / "outside.json"
            outside.write_text('"outside"', encoding="utf-8")
            kept.symlink_to(outside)
            self.assertEqual(wishes(), [title, ""])  # a link out of the aidlc folder is not followed

    def test_the_active_one_follows_ai_dlcs_cursor_files(self):
        with SampleProject() as project:
            cursor = project.records / "spaces" / "default" / "intents" / "active-intent"
            active = lambda: [record["intent"] for record in records.progress_records(str(project.path)) if record["active"]]  # noqa: E731
            cursor.write_text("261105-older\n", encoding="utf-8")
            self.assertEqual(active(), ["261105-older"])
            too_long = "261105-older" + "\n" * records.MAX_CURSOR_BYTES  # a cursor file holds one name and little else
            for content in ("no-such-record\n", "", "../261105-older", "261105-older/x", ".hidden", "a\nb", too_long):
                with self.subTest(cursor=content[:20]):
                    cursor.write_text(content, encoding="utf-8")
                    self.assertEqual(active(), [])  # two records and no cursor that names one: none is marked
            cursor.unlink()
            self.assertEqual(active(), [])
            outside = project.path.parent / "cursor-outside"
            outside.write_text("261105-older\n", encoding="utf-8")
            cursor.symlink_to(outside)
            self.assertEqual(active(), [])  # a cursor that is a link out of the aidlc folder is not read
            cursor.unlink()
            (project.records / OLDER_RECORD / "aidlc-state.md").unlink()
            self.assertEqual(active(), ["261201-sample"])  # the only record of the space
            for content in ("no-such-record\n", "261105-older\n", "../261105-older"):
                with self.subTest(lone_record_and_cursor=content.strip()):
                    cursor.write_text(content, encoding="utf-8")
                    self.assertEqual(active(), ["261201-sample"])  # a cursor that names no work with a state file changes nothing

    def test_the_active_space_is_the_cursors_or_default(self):
        with SampleProject() as project:
            other = project.records / "spaces" / "team-b" / "intents" / "261210-other"
            other.mkdir(parents=True)
            (other / "aidlc-state.md").write_text(SAMPLE, encoding="utf-8")
            active = lambda: [(record["space"], record["intent"]) for record in records.progress_records(str(project.path)) if record["active"]]  # noqa: E731
            self.assertEqual(active(), [("default", "261201-sample")])
            (project.records / "active-space").write_text("team-b\n", encoding="utf-8")
            self.assertEqual(active(), [("team-b", "261210-other")])  # its only record
            (project.records / "spaces" / "Team-C" / "intents" / "261211-shouted").mkdir(parents=True)
            (project.records / "spaces" / "Team-C" / "intents" / "261211-shouted" / "aidlc-state.md").write_text(SAMPLE, encoding="utf-8")
            (project.path.parent / "space-outside").mkdir()
            (project.records / "spaces" / "linked").symlink_to(project.path.parent / "space-outside", target_is_directory=True)
            # No space of that name, not the shape of a space's name, a link out of the aidlc folder: the default space, as AI-DLC takes it.
            for content in ("../default", "team-b/x", "", "no-such-space", "Team-C", "9lives", "linked"):
                with self.subTest(active_space=content):
                    (project.records / "active-space").write_text(content, encoding="utf-8")
                    self.assertEqual(active(), [("default", "261201-sample")])
            (project.records / "active-space").unlink()
            self.assertEqual(active(), [("default", "261201-sample")])
            (project.records / "spaces" / "linked").unlink()
            listed = [(record["space"], record["intent"]) for record in records.progress_records(str(project.path))]
            self.assertEqual(listed, [("Team-C", "261211-shouted"), ("team-b", "261210-other"), ("default", "261201-sample"), ("default", "261105-older")])

    def test_a_record_put_away_is_not_taken_for_the_one_in_work(self):
        with SampleProject() as project:
            intents = project.records / "spaces" / "default" / "intents"
            registry = intents / "intents.json"
            active = lambda: [record["intent"] for record in records.progress_records(str(project.path)) if record["active"]]  # noqa: E731
            rows = lambda older, newer="in-flight": json.dumps([  # noqa: E731
                {"uuid": "01a272ef-b8e4-74c5-abf2-a040393e7a61", "slug": "older", "dirName": "261105-older", "scope": "mvp", "status": older},
                {"uuid": "01a272ef-b8e4-74c5-abf2-a040393e7a62", "slug": "sample", "dirName": "261201-sample", "scope": "mvp", "status": newer},
            ])
            (intents / "active-intent").unlink()  # as in a fresh clone: the cursor is not shared through git
            self.assertEqual(active(), [])  # two records, and nothing says which

            registry.write_text(rows("archived"), encoding="utf-8")
            self.assertEqual(active(), ["261201-sample"])  # the only one not put away
            registry.write_text("\ufeff" + rows(" Archived "), encoding="utf-8")
            self.assertEqual(active(), ["261201-sample"])
            registry.write_text(rows("archived", "archived"), encoding="utf-8")
            self.assertEqual(active(), [])
            registry.write_text(rows("complete"), encoding="utf-8")
            self.assertEqual(active(), [])  # finished is not put away

            # A cursor that names a record put away is still followed: someone chose it on this machine.
            registry.write_text(rows("archived"), encoding="utf-8")
            (intents / "active-intent").write_text("261105-older\n", encoding="utf-8")
            self.assertEqual(active(), ["261105-older"])
            (intents / "active-intent").unlink()

            # A registry that cannot be read says nothing about any record.
            for content in ("", "{", "7", "null", '{"status": "archived"}', '["archived"]', '[{"dirName": "261105-older", "status": 7}]', "[" * 100000, "<<<<<<< ours\n[]\n=======\n[]\n>>>>>>> theirs\n"):
                with self.subTest(registry=content[:24]):
                    registry.write_text(content, encoding="utf-8")
                    self.assertEqual(active(), [])
            registry.write_bytes(b"\xff\xfe")
            self.assertEqual(active(), [])
            outside = project.path.parent / "registry-outside.json"
            outside.write_text(rows("archived"), encoding="utf-8")
            registry.unlink()
            registry.symlink_to(outside)
            self.assertEqual(active(), [])  # a registry that is a link out of the aidlc folder is not read

    def test_a_row_without_a_folder_name_is_matched_by_the_end_of_its_id(self):
        with SampleProject() as project:
            intents = project.records / "spaces" / "default" / "intents"
            (intents / "active-intent").unlink()
            (project.records / OLDER_RECORD / "aidlc-state.md").unlink()
            old_style = intents / "billing-0393e7a6"  # <slug>-<the last 8 of the id>, as older AI-DLC named folders
            old_style.mkdir()
            (old_style / "aidlc-state.md").write_text(SAMPLE, encoding="utf-8")
            active = lambda: [record["intent"] for record in records.progress_records(str(project.path)) if record["active"]]  # noqa: E731
            row = lambda **changes: json.dumps([{"uuid": "01a272ef-b8e4-74c5-abf2-a0400393e7a6", "slug": "billing", "status": "archived", **changes}])  # noqa: E731
            self.assertEqual(active(), [])  # two records
            (intents / "intents.json").write_text(row(), encoding="utf-8")
            self.assertEqual(active(), ["261201-sample"])
            for other in ({"uuid": "01a272ef-b8e4-74c5-abf2-a0400393e7a7"}, {"slug": "bill"}, {"slug": "billing-0393"}, {"dirName": "another-folder"}, {"uuid": 7}, {"slug": None}):
                with self.subTest(row=other):
                    (intents / "intents.json").write_text(row(**other), encoding="utf-8")
                    self.assertEqual(active(), [])  # not this folder's row: it is not known to be put away

    def test_only_state_files_inside_the_aidlc_folder_are_read(self):
        with SampleProject() as project:
            outside = project.path.parent / "outside"
            (outside / "intents" / "261231-outside").mkdir(parents=True)
            (outside / "intents" / "261231-outside" / "aidlc-state.md").write_text(SAMPLE, encoding="utf-8")
            (outside / "state.md").write_text(SAMPLE, encoding="utf-8")
            (project.records / "spaces" / "linked").symlink_to(outside, target_is_directory=True)  # a space that is a link out
            linked = project.records / "spaces" / "default" / "intents" / "261230-linked"
            linked.mkdir()
            (linked / "aidlc-state.md").symlink_to(outside / "state.md")  # a state file that is a link out
            hidden = project.records / "spaces" / "default" / "intents" / ".aidlc-engine"
            hidden.mkdir()
            (hidden / "aidlc-state.md").write_text(SAMPLE, encoding="utf-8")
            folder = project.records / "spaces" / "default" / "intents" / "261229-folder" / "aidlc-state.md"
            folder.mkdir(parents=True)  # a folder by the file's name
            (project.records / "spaces" / "default" / "intents" / "261228-empty").mkdir()
            binary = project.records / "spaces" / "default" / "intents" / "261227-binary"
            binary.mkdir()
            (binary / "aidlc-state.md").write_bytes(b"\xff\xfe\x00")
            found = records.progress_records(str(project.path))
        self.assertEqual([record["intent"] for record in found], ["261201-sample", "261105-older"])

    def test_a_state_file_that_is_too_large_is_left_out(self):
        with SampleProject() as project:
            (project.records / RECORD / "aidlc-state.md").write_bytes(b"x" * (records.MAX_FILE_BYTES + 1))
            self.assertEqual([record["intent"] for record in records.progress_records(str(project.path))], ["261105-older"])

    def test_only_so_many_records_are_listed_and_the_newest_are_kept(self):
        with SampleProject() as project:
            for number in range(5):
                record = project.records / "spaces" / "default" / "intents" / f"27010{number}-more"
                record.mkdir()
                (record / "aidlc-state.md").write_text(SAMPLE, encoding="utf-8")
            limit = records.MAX_RECORDS
            records.MAX_RECORDS = 3
            try:
                found = records.progress_records(str(project.path))
            finally:
                records.MAX_RECORDS = limit
        self.assertEqual([record["intent"] for record in found], ["270104-more", "270103-more", "270102-more"])

    def test_the_project_must_be_a_folder_with_an_aidlc_folder(self):
        with SampleProject() as project:
            for bad, error in (("relative", records.BadRequest), ("", records.BadRequest), (str(project.path / "missing"), records.NotFound), (str(project.path.parent), records.NotFound)):
                with self.subTest(project=bad), self.assertRaises(error):
                    records.progress_records(bad)
            os.rename(project.records / "spaces", project.records / "spaces-gone")
            self.assertEqual(records.progress_records(str(project.path)), [])  # an aidlc folder with no work in it yet


class LineReadingTest(unittest.TestCase):
    """Headings and fields, line by line: what each kind of line is read as, at its edges."""

    def test_a_section_heading_is_its_words_without_the_blanks_around_them(self):
        for line, words in (
            ("## Stage Progress", "Stage Progress"),
            ("##   Stage Progress  \t", "Stage Progress"),
            ("## a  b", "a  b"),
            ("## \tname", "\tname"),  # only spaces come off the front
            ("## ", ""),
            ("##    ", ""),
            ("## \t", ""),
            ("##", None),
            ("##name", None),
            ("### name", None),
            (" ## name", None),
            ("# name", None),
        ):
            with self.subTest(line):
                self.assertEqual(progress._heading(line), words)

    def test_a_phase_heading_is_the_name_before_the_word(self):
        for line, name in (
            ("### INCEPTION PHASE", "INCEPTION"),
            ("###   INCEPTION   PHASE  ", "INCEPTION"),
            ("### INCEPTION\tPHASE\t", "INCEPTION"),
            ("### A B PHASE", "A B"),
            ("### A PHASE PHASE", "A PHASE"),
            ("###  PHASE", ""),  # a space after the marks and a blank before the word, with no name between
            ("### \tPHASE", ""),
            ("### PHASE", None),  # one space cannot be both
            ("### INCEPTIONPHASE", None),
            ("###INCEPTION PHASE", None),
            ("### INCEPTION PHASES", None),
            ("### INCEPTION phase", None),
            ("### INCEPTION PHASE x", None),
            ("## INCEPTION PHASE", None),
            ("#### INCEPTION PHASE", None),
            ("###", None),
            ("### ", None),
        ):
            with self.subTest(line):
                self.assertEqual(progress._phase(line), name)

    def test_a_field_is_its_name_and_its_value(self):
        for line, field in (
            ("- **Project**: demo", ("Project", "demo")),
            ("- **Project**:demo", ("Project", "demo")),
            ("- **Project**: \t demo  \t", ("Project", "demo")),
            ("- **Project**:", ("Project", "")),
            ("- **Project**:   ", ("Project", "")),
            ("- **a**:b**:c", ("a", "b**:c")),  # the name ends at the first such mark
            ("- ***a**: v", ("*a", "v")),
            ("- **a b**: v w", ("a b", "v w")),
            ("- ****: v", None),  # a name is one character or more
            ("- **Project** demo", None),
            ("**Project**: demo", None),
            ("-  **Project**: demo", None),
            ("- *Project*: demo", None),
            ("- **Project", None),
        ):
            with self.subTest(line):
                self.assertEqual(progress._field(line), field)


class LongLinesTest(unittest.TestCase):
    """The time to read a state file grows with its length, whatever is in it: one long line does not keep the backend busy.

    Each of these files took more than five seconds, and far longer when
    made longer, while its lines were read with patterns that try a run of
    blanks again from every place in it.
    """

    LIMIT = 2.0  # seconds of this process's own work: a machine that is busy elsewhere does not count

    def quick(self, text):
        begun = time.process_time()
        read = progress.read(text)
        self.assertLess(time.process_time() - begun, self.LIMIT)
        return read

    def test_a_phase_heading_of_blanks(self):
        read = self.quick("## Stage Progress\n### " + " " * 2500 + "x\n- [x] workspace-detection — EXECUTE\n")
        self.assertEqual([(stage["phase"], stage["name"]) for stage in read["stages"]], [("", "workspace-detection")])
        named = self.quick("## Stage Progress\n###" + " " * 200_000 + "INCEPTION" + " " * 200_000 + "PHASE" + " " * 200_000 + "\n- [x] workspace-detection — EXECUTE\n")
        self.assertEqual([(stage["phase"], stage["name"]) for stage in named["stages"]], [("inception", "workspace-detection")])

    def test_a_section_heading_of_blanks(self):
        blanks = " " * 40_000
        read = self.quick("## Stage Progress" + blanks + "x" + blanks + "\n- [x] workspace-detection — EXECUTE\n")
        self.assertEqual(read["stages"], [])  # the heading names another section
        read = self.quick("##" + blanks + "Stage Progress" + blanks + "\n- [x] workspace-detection — EXECUTE\n")
        self.assertEqual([stage["name"] for stage in read["stages"]], ["workspace-detection"])

    def test_a_field_of_blanks(self):
        blanks = " " * 40_000
        read = self.quick("## Project Information\n- **Project**:" + blanks + "demo" + blanks + "app" + blanks + "\n")
        self.assertEqual(read["title"], ("demo" + blanks + "app")[: progress.MAX_TITLE_LENGTH])


if __name__ == "__main__":
    unittest.main()
