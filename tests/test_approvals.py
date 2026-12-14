"""Reading what a piece of AI-DLC work waits on a person to approve."""
import hashlib
import json
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tests"))

import approvals  # noqa: E402
import records  # noqa: E402
from project import OLDER_RECORD, PLAN_CHOICES, PLAN_QUESTION, RECORD, STATE, WORK_ID, SampleProject, plan_ask, plan_step  # noqa: E402

GATE = {"kind": "gate", "phase": "inception", "stage": "requirements-analysis", "unit": ""}
PLAN = {
    "kind": "plan",
    "phase": "construction",
    "stage": "code-generation",
    "question": PLAN_QUESTION,
    "choices": PLAN_CHOICES,
    "units": ["u1-booking"],
    "asked": "2026-12-03T01:02:03.000Z",
}
WORK = {"space": "default", "intent": "261201-sample", "title": "社内の備品を予約できる小さな Web アプリ"}


def text(value):
    return json.dumps(value, ensure_ascii=False)


class StepTest(unittest.TestCase):
    """Which step is the code plan question, and whose."""

    def test_the_plan_question_names_its_work(self):
        self.assertEqual(approvals.asked_of(text(plan_step())), WORK_ID)
        self.assertEqual(approvals.asked_of("\ufeff" + text(plan_step())), WORK_ID)  # a file an editor saved with a mark at its start
        self.assertEqual(approvals.asked_of(text(plan_step(version=2.0))), WORK_ID)  # the same number, as JSON may spell it

    def test_work_without_an_id_is_filed_under_the_name_aidlc_uses(self):
        self.assertEqual(approvals.asked_of(text(plan_step(intent_uuid=None))), "bare-space")
        self.assertEqual(approvals.asked_of(text({**plan_step(), "intent_uuid": None})), "bare-space")  # written as null

    def test_any_other_step_is_no_question(self):
        for name, step in {
            "a stage being run": plan_step(kind="run-stage", ask_type=None),
            "another question": plan_step(ask_type="scope-confirm"),
            "no kind": plan_step(kind=None),
            "no type": plan_step(ask_type=None),
            "an older shape": plan_step(version=1),
            "no version": plan_step(version=None),
            "a version that is not a number": plan_step(version="2"),
            "true for a version": plan_step(version=True),
            "an id that is not text": plan_step(intent_uuid=7),
            "an id that cannot be bytes": plan_step(intent_uuid="\ud800"),
        }.items():
            with self.subTest(name):
                self.assertIsNone(approvals.asked_of(text(step)))

    def test_text_that_is_not_an_object_is_no_question(self):
        for raw in ("", "not json", "[]", "7", "null", '"ask"', "[" * 1_000_000):
            with self.subTest(raw[:20]):
                self.assertIsNone(approvals.asked_of(raw))


class AskFileTest(unittest.TestCase):
    def test_the_file_is_named_by_the_start_of_the_hash_of_the_works_id(self):
        self.assertEqual(approvals.ask_file(WORK_ID), f"ask-{hashlib.sha256(WORK_ID.encode()).hexdigest()[:24]}.json")
        self.assertEqual(approvals.ask_file("bare-space"), "ask-" + hashlib.sha256(b"bare-space").hexdigest()[:24] + ".json")
        self.assertEqual(len(approvals.ask_file("作業")), len("ask-.json") + 24)
        self.assertNotEqual(approvals.ask_file("a"), approvals.ask_file("b"))


class PlanQuestionTest(unittest.TestCase):
    """The question is shown while nobody has answered it, and only in the shape AI-DLC writes."""

    def read(self, **changes):
        return approvals.plan_question(text(plan_ask(**changes)), WORK_ID)

    def test_reads_the_question_its_choices_and_its_units(self):
        self.assertEqual(self.read(), {name: PLAN[name] for name in ("question", "choices", "units", "asked")})
        self.assertEqual(approvals.plan_question("\ufeff" + text(plan_ask()), WORK_ID)["question"], PLAN_QUESTION)

    def test_what_the_person_wrote_in_reply_is_not_passed_on(self):
        self.assertNotIn("この文は画面に出さない", text(self.read()))
        self.assertEqual(set(self.read()), {"question", "choices", "units", "asked"})

    def test_an_answered_question_is_not_shown(self):
        answered = [{"unit": "u1-booking", "choice": "approve", "fingerprint": "f" * 64}]
        self.assertIsNone(self.read(results=answered))
        self.assertIsNone(self.read(results={"choice": "approve"}))  # not the shape AI-DLC writes: not known to be open
        for nothing in ([], {}, "", 0):  # no answer in it, as AI-DLC reads it
            with self.subTest(results=nothing):
                self.assertEqual(self.read(results=nothing)["choices"], PLAN_CHOICES)

    def test_a_plan_the_person_is_editing_is_not_a_question_to_answer(self):
        self.assertIsNone(self.read(mode="editing"))
        self.assertIsNone(self.read(mode=None))

    def test_the_question_of_another_piece_of_work_is_not_this_ones(self):
        self.assertIsNone(approvals.plan_question(text(plan_ask()), "another-id"))
        self.assertIsNone(self.read(intentId=None))

    def test_a_shape_aidlc_does_not_write_is_no_question(self):
        for name, changes in {
            "a newer shape": {"version": 2},
            "no version": {"version": None},
            "true for a version": {"version": True},
            "no id of its own": {"askId": None},
            "an id of its own that is not one": {"askId": "A" * 32},
            "an id with more after it": {"askId": "a" * 32 + "\n"},
            "no question": {"question": None},
            "an empty question": {"question": " \n"},
            "a question that is not text": {"question": ["?"]},
            "no choices": {"choices": []},
            "choices that are not a list": {"choices": "Approve Plan"},
            "choices that are a short text": {"choices": "ok"},
            "choices that are an object": {"choices": {"Approve Plan": "yes"}},
            "a choice that is not text": {"choices": ["Approve Plan", 2]},
            "an empty choice": {"choices": ["Approve Plan", " "]},
            "too many choices": {"choices": [f"choice {number}" for number in range(approvals.MAX_CHOICES + 1)]},
            "no plan asked about": {"targets": []},
            "targets that are not a list": {"targets": {"unit": "u1"}},
            "a target that is not an object": {"targets": ["u1"]},
        }.items():
            with self.subTest(name):
                self.assertIsNone(self.read(**changes))
        for raw in ("", "not json", "[]", "null", "[" * 1_000_000):
            with self.subTest(raw[:20]):
                self.assertIsNone(approvals.plan_question(raw, WORK_ID))

    def test_as_many_choices_as_the_limit_are_read(self):
        choices = [f"choice {number}" for number in range(approvals.MAX_CHOICES)]
        self.assertEqual(self.read(choices=choices)["choices"], choices)

    def test_a_plan_of_the_whole_work_has_no_unit(self):
        whole = [{"unit": None, "targetId": "construction/code-generation", "fingerprint": "f" * 64}]
        self.assertEqual(self.read(targets=whole)["units"], [])
        self.assertEqual(self.read(targets=[{"targetId": "x"}, {"unit": " "}, {"unit": 3}, {"unit": "u2"}])["units"], ["u2"])

    def test_several_units_are_named_in_the_files_order(self):
        targets = [{"unit": name} for name in ("u2-admin", "u1-booking")]
        self.assertEqual(self.read(targets=targets)["units"], ["u2-admin", "u1-booking"])

    def test_long_values_are_cut(self):
        read = self.read(
            question="  " + "問" * (approvals.MAX_QUESTION_LENGTH + 10),
            choices=["  " + "c" * (approvals.MAX_CHOICE_LENGTH + 10)],
            targets=[{"unit": "u" * (approvals.MAX_NAME_LENGTH + 10)}] * (approvals.MAX_UNITS + 5),
            issuedAt="t" * (approvals.MAX_NAME_LENGTH + 10),
        )
        self.assertEqual(read["question"], "問" * approvals.MAX_QUESTION_LENGTH)
        self.assertEqual(read["choices"], ["c" * approvals.MAX_CHOICE_LENGTH])
        self.assertEqual(read["units"], ["u" * approvals.MAX_NAME_LENGTH] * approvals.MAX_UNITS)
        self.assertEqual(read["asked"], "t" * approvals.MAX_NAME_LENGTH)

    def test_a_time_that_is_not_text_is_left_out(self):
        self.assertEqual(self.read(issuedAt=None)["asked"], "")
        self.assertEqual(self.read(issuedAt=1700000000)["asked"], "")


class ProjectApprovalsTest(unittest.TestCase):
    """What the project's work in hand waits for, read from its files and nothing else."""

    def test_an_open_gate_is_read_from_the_state_file(self):
        with SampleProject() as project:
            before = project.snapshot()
            self.assertEqual(records.approvals(str(project.path)), {"work": WORK, "approvals": [GATE]})
            self.assertEqual(project.snapshot(), before)

    def test_the_plan_question_comes_after_the_gates(self):
        with SampleProject() as project:
            project.ask_about_the_plan()
            before = project.snapshot()
            self.assertEqual(records.approvals(str(project.path)), {"work": WORK, "approvals": [GATE, PLAN]})
            self.assertEqual(project.snapshot(), before)

    def test_nothing_waits_when_no_gate_is_open(self):
        with SampleProject() as project:
            state = project.file(f"{RECORD}/aidlc-state.md")
            state.write_text(STATE.read_text(encoding="utf-8").replace("- [?] requirements-analysis", "- [-] requirements-analysis"), encoding="utf-8")
            self.assertEqual(records.approvals(str(project.path)), {"work": WORK, "approvals": []})

    def test_a_stage_in_any_other_state_does_not_wait(self):
        with SampleProject() as project:
            state = project.file(f"{RECORD}/aidlc-state.md")
            for box in ("-", "R", "x", "S", " "):
                with self.subTest(box=box):
                    state.write_text(STATE.read_text(encoding="utf-8").replace("- [?] requirements-analysis", f"- [{box}] requirements-analysis"), encoding="utf-8")
                    self.assertEqual(records.approvals(str(project.path))["approvals"], [])

    def test_every_open_gate_is_listed_in_the_files_order(self):
        with SampleProject() as project:
            state = project.file(f"{RECORD}/aidlc-state.md")
            state.write_text(STATE.read_text(encoding="utf-8").replace("- [ ] functional-design", "- [?] functional-design"), encoding="utf-8")
            self.assertEqual(
                [(one["phase"], one["stage"]) for one in records.approvals(str(project.path))["approvals"]],
                [("inception", "requirements-analysis"), ("construction", "functional-design")],
            )

    def test_a_gate_of_the_unit_in_hand_names_the_unit(self):
        with SampleProject() as project:
            state = project.file(f"{RECORD}/aidlc-state.md")
            written = STATE.read_text(encoding="utf-8").replace("- [ ] functional-design", "- [?] functional-design")
            for stage, unit in (("functional-design", "u1-booking"), ("Functional Design", "u1-booking"), ("nfr-design", ""), ("", "")):
                with self.subTest(stage=stage):
                    state.write_text(written.replace("## Runtime State\n", f"## Runtime State\n- **Active Unit**: u1-booking\n- **Unit Stage**: {stage}\n"), encoding="utf-8")
                    found = {one["stage"]: one["unit"] for one in records.approvals(str(project.path))["approvals"]}
                    self.assertEqual(found, {"requirements-analysis": "", "functional-design": unit})

    def test_only_the_work_aidlc_is_on_is_read(self):
        with SampleProject() as project:
            cursor = project.file("spaces/default/intents/active-intent")
            cursor.write_text("261105-older\n", encoding="utf-8")
            older = records.approvals(str(project.path))
            self.assertEqual((older["work"]["intent"], older["work"]["title"]), ("261105-older", "古い作業"))
            self.assertEqual([one["stage"] for one in older["approvals"]], ["requirements-analysis"])
            project.ask_about_the_plan()  # the newer work's question: not the older work's
            self.assertEqual(records.approvals(str(project.path)), older)
            project.ask_about_the_plan(record=OLDER_RECORD)
            self.assertEqual([one["kind"] for one in records.approvals(str(project.path))["approvals"]], ["gate", "plan"])

    def test_with_no_work_in_hand_nothing_is_listed(self):
        with SampleProject() as project:
            project.ask_about_the_plan()
            project.file("spaces/default/intents/active-intent").unlink()  # two pieces of work, and no cursor: AI-DLC is on neither
            self.assertEqual(records.approvals(str(project.path)), {"work": None, "approvals": []})

    def test_a_project_without_records_is_not_found(self):
        with SampleProject() as project:
            with self.assertRaises(records.NotFound):
                records.approvals(str(project.path.parent))
            with self.assertRaises(records.BadRequest):
                records.approvals("relative/path")

    def test_the_plan_question_needs_both_files(self):
        with SampleProject() as project:
            project.ask_about_the_plan()
            project.ask_file().unlink()
            self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])
            project.ask_about_the_plan()
            project.step_file().unlink()
            self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])

    def test_the_question_read_is_the_one_filed_under_the_steps_work(self):
        with SampleProject() as project:
            project.ask_about_the_plan(step=plan_step(intent_uuid="another-id"))  # the question on file is another work's
            self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])
            project.ask_about_the_plan(step=plan_step(kind="run-stage"))
            self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])
            project.ask_about_the_plan(ask=plan_ask(results=[{"choice": "approve"}]))
            self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])

    def test_files_that_cannot_be_read_are_no_question(self):
        with SampleProject() as project:
            for name, step, ask in (
                ("a step that is not JSON", "{", plan_ask()),
                ("a question that is not JSON", plan_step(), "{"),
                ("a step that is not text", b"\xff\xfe".decode("latin-1"), plan_ask()),
            ):
                with self.subTest(name):
                    project.ask_about_the_plan(step=step, ask=ask)
                    self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])
            project.ask_about_the_plan()
            project.ask_file().write_bytes(b"\xff\xfe{}")  # not UTF-8
            self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])
            project.ask_about_the_plan()
            project.ask_file().write_text(" " * (records.MAX_FILE_BYTES + 1), encoding="utf-8")  # too large to be one
            self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])
            project.ask_file().unlink()
            project.ask_file().mkdir()  # a folder where the file would be
            self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])

    def test_files_outside_the_projects_records_are_not_read(self):
        with SampleProject() as project:
            project.ask_about_the_plan()
            outside = project.path.parent / "outside"
            outside.mkdir()
            for linked in (project.ask_file(), project.step_file()):
                with self.subTest(linked.name):
                    kept = outside / linked.name
                    os.replace(linked, kept)
                    os.symlink(kept, linked)
                    self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])
                    linked.unlink()
                    os.replace(kept, linked)
                    self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE, PLAN])

    def test_a_linked_folder_of_questions_outside_is_not_read(self):
        with SampleProject() as project:
            project.ask_about_the_plan()
            outside = project.path.parent / "asks"
            os.replace(project.ask_file().parent, outside)
            os.symlink(outside, project.ask_file().parent, target_is_directory=True)
            self.assertEqual(records.approvals(str(project.path))["approvals"], [GATE])


if __name__ == "__main__":
    unittest.main()
