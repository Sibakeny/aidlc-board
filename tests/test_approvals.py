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
from project import OLDER_RECORD, PLAN_CHOICES, PLAN_QUESTION, QUESTIONS, RECORD, STATE, WORK_ID, SampleProject, audit_row, plan_ask, plan_step  # noqa: E402

GATE = {"kind": "gate", "phase": "inception", "stage": "requirements-analysis", "unit": "", "together": []}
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

    def test_a_question_of_aidlcs_own_is_named_by_its_type(self):
        self.assertEqual(approvals.asked_in_chat(text(plan_step(ask_type="scope-confirm", stage=None, unit=None))), {"type": "scope-confirm", "stage": ""})
        self.assertEqual(approvals.asked_in_chat(text(plan_step(ask_type="unit-paused", stage="functional-design"))), {"type": "unit-paused", "stage": "functional-design"})
        self.assertEqual(approvals.asked_in_chat(text(plan_step(ask_type="intent-pick", stage="s" * 500)))["stage"], "s" * approvals.MAX_NAME_LENGTH)
        for name in sorted(approvals.CHAT_ASKS):
            with self.subTest(name):
                self.assertEqual(approvals.asked_in_chat(text(plan_step(ask_type=name)))["type"], name)

    def test_the_plan_question_and_other_steps_are_not_chat_questions(self):
        for name, step in {
            "the code plan question": plan_step(),
            "a stage being run": plan_step(kind="run-stage", ask_type="scope-confirm"),
            "a type not known here": plan_step(ask_type="something-new"),
            "a type that is not text": plan_step(ask_type=["scope-confirm"]),
            "no type": plan_step(ask_type=None),
            "an older shape": plan_step(ask_type="scope-confirm", version=1),
        }.items():
            with self.subTest(name):
                self.assertIsNone(approvals.asked_in_chat(text(step)))
        for raw in ("", "not json", "[]", "null"):
            with self.subTest(raw):
                self.assertIsNone(approvals.asked_in_chat(raw))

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
            self.assertEqual(records.approvals(str(project.path)), {"work": WORK, "way": None, "approvals": [GATE]})
            self.assertEqual(project.snapshot(), before)

    def test_the_plan_question_comes_after_the_gates(self):
        with SampleProject() as project:
            project.ask_about_the_plan()
            before = project.snapshot()
            self.assertEqual(records.approvals(str(project.path)), {"work": WORK, "way": None, "approvals": [GATE, PLAN]})
            self.assertEqual(project.snapshot(), before)

    def test_nothing_waits_when_no_gate_is_open(self):
        with SampleProject() as project:
            state = project.file(f"{RECORD}/aidlc-state.md")
            state.write_text(STATE.read_text(encoding="utf-8").replace("- [?] requirements-analysis", "- [-] requirements-analysis"), encoding="utf-8")
            project.file().unlink()  # the questions of the stage in hand wait too: see ProjectWaitingTest
            self.assertEqual(records.approvals(str(project.path)), {"work": WORK, "way": None, "approvals": []})

    def test_a_stage_in_any_other_state_does_not_wait(self):
        with SampleProject() as project:
            state = project.file(f"{RECORD}/aidlc-state.md")
            project.file().unlink()  # the questions of the stage in hand wait too: see ProjectWaitingTest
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
            self.assertEqual(records.approvals(str(project.path)), {"work": None, "way": None, "approvals": []})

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


STAGE = "requirements-analysis"
UNIT_STAGE = "functional-design"


def started(at, stage=STAGE, **more):
    return audit_row("STAGE_STARTED", at, Stage=stage, **more)


def asked(at, decision="Q4: 通知はいつ送りますか", options="朝にまとめて,すぐ送る,Other", stage=STAGE, **more):
    return audit_row("DECISION_RECORDED", at, Stage=stage, Decision=decision, Options=options, Question_Type="stage-question", **more)


def answered(at, details="すぐ送る", stage=STAGE, event="QUESTION_ANSWERED", **more):
    return audit_row(event, at, Stage=stage, Details=details, **more)


WAY_ASKED = audit_row("DECISION_RECORDED", "02:00:01", Stage=STAGE, Decision="How would you like to answer the questions?", Options="Guide me,I'll edit the file,Chat", Question_Kind="answer-mode", Question_Type="answer-mode")
ASK = {"kind": "ask", "type": "stage-question", "phase": "inception", "stage": STAGE, "unit": "", "question": "Q4: 通知はいつ送りますか", "choices": ["朝にまとめて", "すぐ送る", "Other"], "file": "", "asked": "2026-12-02T03:00:01Z", "more": 0, "summary": ""}
ANSWERS = {"kind": "answers", "phase": "inception", "stage": STAGE, "unit": "", "path": QUESTIONS, "total": 3, "open": 0}


class ProjectWaitingTest(unittest.TestCase):
    """What the stage in hand waits for beyond its gate: a question asked in the chat, or word that the answers are written."""

    def waiting(self, project):
        return records.approvals(str(project.path))["approvals"]

    def test_a_question_asked_in_the_chat_and_not_answered_waits(self):
        with SampleProject() as project:
            project.box("-")
            project.log(started("03:00:00"), asked("03:00:01"))
            before = project.snapshot()
            self.assertEqual(records.approvals(str(project.path)), {"work": WORK, "way": None, "approvals": [ASK]})
            self.assertEqual(project.snapshot(), before)
            project.log(started("03:00:00"), asked("03:00:01"), answered("03:00:02"))
            self.assertEqual(self.waiting(project), [])

    def test_the_question_is_the_stage_in_hands_and_only_while_the_stage_is_worked_on(self):
        with SampleProject() as project:
            project.log(started("03:00:00"), asked("03:00:01"))
            for box, kinds in (("-", ["ask"]), ("R", []), ("?", ["gate"]), ("x", []), (" ", []), ("S", [])):
                with self.subTest(box=box):
                    project.box(box)
                    self.assertEqual([one["kind"] for one in self.waiting(project)], kinds)
            project.box("-")
            project.log(started("03:00:00", "user-stories"), asked("03:00:01", stage="user-stories"))  # a stage the work is not on
            self.assertEqual(self.waiting(project), [{**ANSWERS, "open": 1}])  # its question is not shown: the question file of the stage in hand is what waits

    def test_a_stage_being_revised_reads_from_its_request_for_changes(self):
        with SampleProject() as project:
            project.box("R")
            rejected = audit_row("GATE_REJECTED", "03:00:05", Stage=STAGE)
            project.log(started("03:00:00"), asked("03:00:01"), rejected)
            self.assertEqual(self.waiting(project), [])
            project.log(started("03:00:00"), asked("03:00:01"), rejected, asked("03:00:06", "Keep that for next time?", "Yes, for this project,No"))
            self.assertEqual([(one["kind"], one["question"]) for one in self.waiting(project)], [("ask", "Keep that for next time?")])

    def test_the_summary_question_names_the_question_file_by_its_path_under_the_records(self):
        with SampleProject() as project:
            project.box("-")
            summary = {"Checkpoint": "Consolidated Summary Confirmation", "Question_Type": "summary-confirmation"}

            def asked_about(file):
                project.log(started("03:00:00"), audit_row("DECISION_RECORDED", "03:00:01", Stage=STAGE, Decision="Does this all look correct before I generate the artifact?", Options="Looks correct,Request changes", Questions_File=file, **summary))
                (found,) = self.waiting(project)
                return found

            found = asked_about(f"aidlc/{QUESTIONS}")
            self.assertEqual((found["kind"], found["type"], found["file"], found["choices"]), ("ask", "summary-confirmation", QUESTIONS, ["Looks correct", "Request changes"]))
            # The summary is the entry AI-DLC wrote into that file, without the question the page asks in its own words.
            self.assertEqual(found["summary"], "- 通知: 急ぎだけすぐ送る（Q1）\n- 上限: その日は止める（Q2）\n  - 止めたことは知らせる")
            for name, file in (
                ("a file that is not there", f"aidlc/{QUESTIONS}".replace("requirements-analysis-questions", "missing-questions")),
                ("a file that is no question file", f"aidlc/{RECORD}/aidlc-state.md"),
                ("a path out of the records", "aidlc/../outside-questions.md"),
                ("a path from the machine's root", str(project.outside)),
                ("no path", ""),
            ):
                with self.subTest(name):
                    found = asked_about(file)
                    self.assertEqual((found["file"], found["summary"]), ("", ""))

    def test_the_summary_is_read_only_for_the_question_about_it_and_is_cut_when_long(self):
        with SampleProject() as project:
            project.box("-")
            # Another kind of question names the same file: its card shows no summary.
            project.log(started("03:00:00"), audit_row("DECISION_RECORDED", "03:00:01", Stage=STAGE, Decision="Q4: 通知はいつ送りますか", Options="朝,すぐ", Questions_File=f"aidlc/{QUESTIONS}"))
            (found,) = self.waiting(project)
            self.assertEqual((found["type"], found["file"], found["summary"]), ("stage-question", QUESTIONS, ""))

            summary = {"Checkpoint": "Consolidated Summary Confirmation", "Question_Type": "summary-confirmation", "Questions_File": f"aidlc/{QUESTIONS}"}
            project.log(started("03:00:00"), audit_row("DECISION_RECORDED", "03:00:01", Stage=STAGE, Decision="Another question than the file's", Options="Looks correct,Request changes", **summary))
            (found,) = self.waiting(project)
            self.assertTrue(found["summary"].endswith("Does this all look correct before I generate the artifact?"))  # kept: it is not the question asked

            text = project.file().read_text(encoding="utf-8")
            project.file().write_text(text.replace("- 通知: 急ぎだけすぐ送る（Q1）", "- " + "長" * 9000), encoding="utf-8")
            (found,) = self.waiting(project)
            self.assertEqual(len(found["summary"]), records.MAX_SUMMARY_LENGTH)

            # The two answers written as plain lines, with or without the question above them, are not part of the summary.
            asked_it = audit_row("DECISION_RECORDED", "03:00:01", Stage=STAGE, Decision="Does this all look correct before I generate the artifact?", Options="Looks correct,Request changes", **summary)
            project.log(started("03:00:00"), asked_it)
            for written in ("Does this all look correct before I generate the artifact?\n\nLooks correct\nRequest changes", "looks correct\n\nRequest changes  "):
                project.file().write_text(text.replace("Does this all look correct before I generate the artifact?\n\n- Looks correct\n- Request changes", written), encoding="utf-8")
                (found,) = self.waiting(project)
                self.assertEqual(found["summary"], "- 通知: 急ぎだけすぐ送る（Q1）\n- 上限: その日は止める（Q2）\n  - 止めたことは知らせる", written)

            # A file without the entry has no summary.
            project.file().write_text(text[: text.index("## Consolidated Summary Confirmation")], encoding="utf-8")
            (found,) = self.waiting(project)
            self.assertEqual((found["file"], found["summary"]), (QUESTIONS, ""))

    def test_the_question_file_waits_for_its_answers_and_then_to_be_told(self):
        with SampleProject() as project:
            project.box("-")
            project.log(started("03:00:00"))
            before = project.snapshot()
            self.assertEqual(self.waiting(project), [{**ANSWERS, "open": 1}])  # one question is still open in the file
            self.assertEqual(project.snapshot(), before)
            project.answer_all()
            before = project.snapshot()
            self.assertEqual(self.waiting(project), [ANSWERS])
            self.assertEqual(project.snapshot(), before)

    def test_open_answers_wait_only_where_the_person_writes_them_in_the_file(self):
        with SampleProject() as project:
            project.box("-")
            for said, kinds in (("I'll edit the file", ["answers"]), ("Guide me", []), ("Chat", [])):
                with self.subTest(said):
                    # Asked one at a time in the chat, or talked through there, the next question comes from AI-DLC: the file is not what waits.
                    project.log(started("03:00:00"), WAY_ASKED, answered("03:00:02", said))
                    self.assertEqual([one["kind"] for one in self.waiting(project)], kinds)
            project.log(started("03:00:00"))
            self.assertEqual([one["kind"] for one in self.waiting(project)], ["answers"])  # no way was named: the page's own way is the file
            # Once every answer is written, AI-DLC is to be told whatever the way: it does not read the file by itself.
            project.answer_all()
            project.log(started("03:00:00"), WAY_ASKED, answered("03:00:02", "Guide me"))
            self.assertEqual(self.waiting(project), [ANSWERS])

    def test_every_entry_without_an_answer_is_counted(self):
        with SampleProject() as project:
            project.box("-")
            text = project.file().read_text(encoding="utf-8")
            self.assertEqual(text.count("[Answer]: C\n"), 1)
            # A second question loses its answer.
            project.file().write_text(text.replace("[Answer]: C\n", "[Answer]:\n"), encoding="utf-8")
            self.assertEqual(self.waiting(project), [{**ANSWERS, "open": 2}])

    def test_only_the_questions_are_counted(self):
        with SampleProject() as project:
            project.box("-")
            project.answer_all()
            text = project.file().read_text(encoding="utf-8")
            self.assertEqual(text.count("[Answer]: Looks correct\n"), 1)
            # AI-DLC empties the entry that asks whether its summary is right when it adds questions to a stage: it asks that in the chat, and writes the answer itself.
            project.file().write_text(text.replace("[Answer]: Looks correct\n", "[Answer]:\n"), encoding="utf-8")
            self.assertEqual(self.waiting(project), [ANSWERS])
            # Nor is what AI-DLC records for itself the person's to write.
            project.file().write_text(text.replace("[Answer]: Plan approval off\n", "[Answer]:\n"), encoding="utf-8")
            self.assertEqual(self.waiting(project), [ANSWERS])

    def test_a_line_of_underscores_is_no_answer(self):
        with SampleProject() as project:
            project.box("-")
            text = project.file().read_text(encoding="utf-8")
            for written, still in (("[Answer]: ____", 1), ("[Answer]:____", 1), ("[Answer]: _", 1), ("[Answer]: A", 0), ("[Answer]: _A_", 0), ("[Answer]: _ _", 0)):
                with self.subTest(written):
                    project.file().write_text(text.replace("[Answer]:\n", written + "\n"), encoding="utf-8")
                    self.assertEqual(self.waiting(project), [{**ANSWERS, "open": still}])

    def test_they_do_not_while_something_else_is_the_next_thing(self):
        with SampleProject() as project:
            project.answer_all()
            looks = answered("03:00:03", "Looks correct", event="SUMMARY_CONFIRMATION_RECORDED")
            took = answered("03:00:02", "Q1: A, Q2: B, Q3: A")
            way = audit_row("DECISION_RECORDED", "03:00:01", Stage=STAGE, Decision="How would you like to answer the questions?", Options="Guide me,I'll edit the file,Chat", Question_Kind="answer-mode")
            for name, box, rows, kinds in (
                ("a question is open in the chat", "-", (started("03:00:00"), asked("03:00:01")), ["ask"]),
                # The person said so already, and AI-DLC works with the answers: in a scope without a summary no other row follows.
                ("AI-DLC logged the answers it read", "-", (started("03:00:00"), took), []),
                ("the answers are confirmed", "-", (started("03:00:00"), took, looks), []),
                ("a change to the answers was asked for", "-", (started("03:00:00"), took, answered("03:00:03", "Request changes", event="SUMMARY_CONFIRMATION_RECORDED")), []),
                ("only the way to answer was said", "-", (started("03:00:00"), way, answered("03:00:02", "I'll edit the file")), ["answers"]),
                ("the stage began again after they were confirmed", "-", (started("03:00:00"), took, looks, started("03:00:09")), ["answers"]),
                ("the stage is being revised", "R", (started("03:00:00"),), []),
                ("the stage waits at its gate", "?", (started("03:00:00"),), ["gate"]),
                ("the stage is done", "x", (started("03:00:00"),), []),
                ("no log", "-", (), ["answers"]),
            ):
                with self.subTest(name):
                    project.box(box)
                    project.log(*rows)
                    self.assertEqual([one["kind"] for one in self.waiting(project)], kinds)

    def test_a_stage_without_questions_has_nothing_to_tell(self):
        with SampleProject() as project:
            project.box("-")
            project.file().unlink()
            self.assertEqual(self.waiting(project), [])
            project.file().write_text("# 質問はありません\n", encoding="utf-8")
            self.assertEqual(self.waiting(project), [])
            project.file().unlink()
            project.file().mkdir()
            self.assertEqual(self.waiting(project), [])

    def test_the_unit_in_hands_own_file_is_the_one_read(self):
        with SampleProject() as project:
            unit = "- **Active Unit**: u1-booking\n- **Unit Stage**: Functional Design\n"
            state = project.file(f"{RECORD}/aidlc-state.md")
            written = STATE.read_text(encoding="utf-8").replace("- [?] requirements-analysis", "- [x] requirements-analysis").replace("- [ ] functional-design", "- [-] functional-design")
            written = written.replace("- **Current Stage**: requirements-analysis", "- **Current Stage**: functional-design").replace("## Runtime State\n", f"## Runtime State\n{unit}")
            state.write_text(written, encoding="utf-8")
            of_unit = f"{RECORD}/construction/u1-booking/{UNIT_STAGE}/{UNIT_STAGE}-questions.md"
            of_stage = f"{RECORD}/construction/{UNIT_STAGE}/{UNIT_STAGE}-questions.md"
            self.assertEqual(self.waiting(project), [])  # the stage has no question file
            for relative in (of_unit, of_stage):
                project.file(relative).parent.mkdir(parents=True, exist_ok=True)
                project.file(relative).write_text(project.file().read_text(encoding="utf-8"), encoding="utf-8")
            project.answer_all(of_stage)
            told = {"kind": "answers", "phase": "construction", "stage": UNIT_STAGE, "unit": "u1-booking", "path": of_unit, "total": 3, "open": 0}
            self.assertEqual(self.waiting(project), [{**told, "open": 1}])  # the unit's own file has a question open
            project.answer_all(of_unit)
            self.assertEqual(self.waiting(project), [told])
            project.file(of_unit).unlink()
            self.assertEqual(self.waiting(project), [{**told, "unit": "", "path": of_stage}])

    def test_a_question_of_aidlcs_own_is_told_by_its_type_after_the_rest(self):
        with SampleProject() as project:
            project.ask_about_the_plan(step=plan_step(ask_type="unit-paused", stage="functional-design"))
            self.assertEqual(self.waiting(project), [GATE, {"kind": "chat", "type": "unit-paused", "stage": "functional-design"}])
            project.ask_about_the_plan()
            self.assertEqual(self.waiting(project), [GATE, PLAN])
            project.step_file().write_text("{", encoding="utf-8")
            self.assertEqual(self.waiting(project), [GATE])

    def test_the_way_the_person_answers_is_read_from_the_log(self):
        with SampleProject() as project:
            project.log(WAY_ASKED, answered("02:00:02", "I'll edit the file"))
            self.assertEqual(records.approvals(str(project.path))["way"], "file")
            project.log(WAY_ASKED, answered("02:00:02", "1"))
            self.assertEqual(records.approvals(str(project.path))["way"], "guide")
            project.log(WAY_ASKED)
            self.assertIsNone(records.approvals(str(project.path))["way"])

    def test_every_file_of_the_log_is_read_in_the_order_of_the_rows_times(self):
        with SampleProject() as project:
            project.box("-")
            project.log(started("03:00:00"), asked("03:00:01"))
            project.log(answered("03:00:02"), name="machine-2.md")
            self.assertEqual(self.waiting(project), [])
            project.log(answered("02:59:59"), name="machine-2.md")  # an answer from before the question
            self.assertEqual(self.waiting(project), [ASK])

    def test_what_is_not_a_file_of_the_log_is_not_read(self):
        with SampleProject() as project:
            project.box("-")
            project.log(started("03:00:00"), asked("03:00:01"))
            for name in (".hidden.md", "notes.txt", "machine-2.md.bak"):
                project.log(answered("03:00:02"), name=name)
            (project.records / RECORD / "audit" / "folder.md").mkdir()
            self.assertEqual(self.waiting(project), [ASK])
            outside = project.path.parent / "outside-log.md"
            os.replace(project.log(answered("03:00:02"), name="machine-2.md"), outside)
            os.symlink(outside, project.records / RECORD / "audit" / "machine-2.md")
            self.assertEqual(self.waiting(project), [ASK])  # a link out of the records is not followed
            (project.records / RECORD / "audit" / "machine-3.md").write_bytes(b"\xff\xfe not text \xff")
            self.assertEqual(self.waiting(project), [ASK])

    def test_a_log_folder_that_leads_out_of_the_records_is_not_read(self):
        with SampleProject() as project:
            project.box("-")
            project.file().unlink()  # without its question file, only what the log asks could wait
            project.log(started("03:00:00"), asked("03:00:01"))
            self.assertEqual(self.waiting(project), [ASK])
            log = project.records / RECORD / "audit"
            outside = project.path.parent / "outside-audit"
            os.replace(log, outside)
            os.symlink(outside, log, target_is_directory=True)
            self.assertEqual(self.waiting(project), [])  # the folder's files are not listed, and none is read

    def test_without_a_log_nothing_is_asked(self):
        with SampleProject() as project:
            project.box("-")
            project.file().unlink()  # without its question file, only what the log asks could wait
            log = project.records / RECORD / "audit"
            (log / "machine-1.md").unlink()
            self.assertEqual(self.waiting(project), [])
            log.rmdir()
            self.assertEqual(self.waiting(project), [])
            log.write_text("a file where the folder would be\n", encoding="utf-8")
            self.assertEqual(self.waiting(project), [])

    def test_of_a_long_file_the_end_is_read(self):
        with SampleProject() as project:
            project.box("-")
            project.file().unlink()  # without its question file, only what the log asks could wait
            rows = [answered("02:59:00", "前の段階の答え", "practices-discovery"), started("03:00:00"), asked("03:00:01", "Q1: はじめの問い"), answered("03:00:02"), asked("03:00:03", "Q2: あとの問い")]
            project.log(*rows)
            size = lambda kept: len("".join(kept).encode("utf-8"))  # noqa: E731
            limit = records.MAX_AUDIT_BYTES
            try:
                # The end that is read begins inside a row: what is left of that row is dropped, and the rows after it are read.
                records.MAX_AUDIT_BYTES = size(rows[1:]) + 20
                self.assertEqual([one["question"] for one in self.waiting(project)], ["Q2: あとの問い"])
                records.MAX_AUDIT_BYTES = size(rows[2:]) + 20  # the row that says when the stage began is the one cut
                self.assertEqual(self.waiting(project), [])
                records.MAX_AUDIT_BYTES = size(rows[4:]) - 20  # nothing whole is left
                self.assertEqual(self.waiting(project), [])
            finally:
                records.MAX_AUDIT_BYTES = limit
            self.assertEqual([one["question"] for one in self.waiting(project)], ["Q2: あとの問い"])

    def test_only_so_many_files_of_the_log_are_read(self):
        with SampleProject() as project:
            project.box("-")
            limit = records.MAX_AUDIT_FILES
            try:
                records.MAX_AUDIT_FILES = 2
                project.log(started("03:00:00"), name="a.md")
                project.log(asked("03:00:01"), name="b.md")
                project.log(answered("03:00:02"), name="c.md")
                (project.records / RECORD / "audit" / "machine-1.md").unlink()
                self.assertEqual(self.waiting(project), [ASK])
            finally:
                records.MAX_AUDIT_FILES = limit


class UnitWalkWaitingTest(unittest.TestCase):
    """While Construction takes one unit at a time through its stages, the state file stays on the first of them: what waits is read for the stage the unit is on."""

    FD, NR = "functional-design", "nfr-requirements"

    def waiting(self, project):
        return records.approvals(str(project.path))["approvals"]

    def walk(self, project, run="", first="-", walked=True):
        """Put the work into those stages, as AI-DLC writes it: the stages before them done, the first of them in hand."""
        written = STATE.read_text(encoding="utf-8").replace("- [?] requirements-analysis", "- [x] requirements-analysis")
        for name in ("user-stories", "refined-mockups", "domain-design", "units-generation", "contract-design", "delivery-planning"):
            written = written.replace(f"- [ ] {name} — EXECUTE", f"- [x] {name} — EXECUTE")
        written = written.replace("- [ ] functional-design", f"- [{first}] functional-design").replace("- **Current Stage**: requirements-analysis", "- **Current Stage**: functional-design")
        written = written.replace("## Runtime State\n", "## Runtime State\n- **Construction Iteration**: unit-major\n" + run)
        project.file(f"{RECORD}/aidlc-state.md").write_text(written, encoding="utf-8")
        self.assertEqual(records.progress.read(written)["walk"] is not None, walked)

    def unit(self, name, stage, state="in-progress"):
        return f"- **Active Unit**: {name}\n- **Unit Stage**: {stage}\n- **Unit State**: {state}\n"

    def test_a_question_of_the_stage_the_unit_is_on_waits(self):
        with SampleProject() as project:
            self.walk(project, self.unit("u2-admin", self.NR))
            project.log(started("03:00:00", self.FD), asked("03:00:01", stage=self.NR, Unit="u2-admin"))
            self.assertEqual(self.waiting(project), [{**ASK, "phase": "construction", "stage": self.NR, "unit": "u2-admin"}])
            # Between a unit's steps the state file names no unit: the log still says whose question it is.
            self.walk(project)
            self.assertEqual(self.waiting(project), [{**ASK, "phase": "construction", "stage": self.NR, "unit": "u2-admin"}])
            project.log(started("03:00:00", self.FD), asked("03:00:01", stage=self.NR, Unit="u2-admin"), answered("03:00:02", stage=self.NR, Unit="u2-admin"))
            self.assertEqual(self.waiting(project), [])

    def test_work_that_is_not_taken_one_unit_at_a_time_reads_its_own_stage_only(self):
        with SampleProject() as project:
            self.walk(project, "- **Unit Ownership**: team\n", walked=False)
            project.log(started("03:00:00", self.FD), asked("03:00:01", stage=self.NR, Unit="u2-admin"))
            self.assertEqual(self.waiting(project), [])

    def test_a_units_checkpoint_waits_between_its_steps(self):
        with SampleProject() as project:
            self.walk(project)
            checkpoint = audit_row("DECISION_RECORDED", "03:00:09", Checkpoint="Construction Unit Approval", Unit="u1-booking", Kind="unit", Stage="code-generation", Options="Approve,Request Changes")
            project.log(started("03:00:00", self.FD), checkpoint)
            (found,) = self.waiting(project)
            self.assertEqual((found["kind"], found["type"], found["stage"], found["unit"], found["phase"]), ("ask", "unit-checkpoint", "code-generation", "u1-booking", "construction"))

    def test_answers_written_for_the_stage_the_unit_is_on_wait_to_be_told(self):
        with SampleProject() as project:
            of_unit = f"{RECORD}/construction/u2-admin/{self.NR}/{self.NR}-questions.md"
            project.file(of_unit).parent.mkdir(parents=True)
            project.file(of_unit).write_text(project.file().read_text(encoding="utf-8"), encoding="utf-8")
            project.answer_all(of_unit)
            project.log(started("03:00:00", self.FD), audit_row("UNIT_COMPLETED", "03:00:05", Stage=self.FD, Unit="u2-admin"))
            told = {"kind": "answers", "phase": "construction", "stage": self.NR, "unit": "u2-admin", "path": of_unit, "total": 3, "open": 0}
            self.walk(project, self.unit("u2-admin", self.NR))
            self.assertEqual(self.waiting(project), [told])
            # Between a unit's steps the file does not say whose answers they would be: nothing is said to wait.
            self.walk(project)
            self.assertEqual(self.waiting(project), [])
            # The unit is on another stage, which has no question file.
            self.walk(project, self.unit("u2-admin", "nfr-design"))
            self.assertEqual(self.waiting(project), [])
            # Once AI-DLC took the answers up in this unit's turn, there is nothing to tell.
            self.walk(project, self.unit("u2-admin", self.NR))
            project.log(
                started("03:00:00", self.FD),
                audit_row("UNIT_COMPLETED", "03:00:05", Stage=self.FD, Unit="u2-admin"),
                asked("03:00:06", stage=self.NR, Unit="u2-admin"),
                answered("03:00:07", stage=self.NR, Unit="u2-admin"),
            )
            self.assertEqual(self.waiting(project), [])

    def test_answers_the_unit_before_gave_at_the_same_stage_are_not_this_units(self):
        with SampleProject() as project:
            of_unit = f"{RECORD}/construction/u2-admin/{self.NR}/{self.NR}-questions.md"
            project.file(of_unit).parent.mkdir(parents=True)
            project.file(of_unit).write_text(project.file().read_text(encoding="utf-8"), encoding="utf-8")
            project.answer_all(of_unit)
            self.walk(project, self.unit("u2-admin", self.NR))
            project.log(
                started("03:00:00", self.FD),
                asked("03:00:01", stage=self.NR),  # the first unit's rows name no unit
                answered("03:00:02", stage=self.NR),
                audit_row("UNIT_COMPLETED", "03:00:03", Stage=self.NR, Unit="u1-booking"),
                audit_row("UNIT_COMPLETED", "03:00:05", Stage=self.FD, Unit="u2-admin"),
            )
            self.assertEqual([one["kind"] for one in self.waiting(project)], ["answers"])

    def test_a_gate_one_approval_covers_several_stages_of_lists_them(self):
        with SampleProject() as project:
            self.walk(project, first="?")
            waits = lambda listed: audit_row("STAGE_AWAITING_APPROVAL", "03:00:09", Stage=self.FD, Approves_Together=listed)  # noqa: E731
            project.log(started("03:00:00", self.FD), waits("functional-design, nfr-requirements, code-generation"))
            gate = {"kind": "gate", "phase": "construction", "stage": self.FD, "unit": "", "together": [self.FD, self.NR, "code-generation"]}
            self.assertEqual(self.waiting(project), [gate])
            # A name that is no stage of this work is not passed on.
            project.log(started("03:00:00", self.FD), waits("functional-design, nfr-requirements, <script>"))
            self.assertEqual(self.waiting(project), [{**gate, "together": [self.FD, self.NR]}])
            # One stage of this work left: the approval is of that stage, as any gate's.
            project.log(started("03:00:00", self.FD), waits("functional-design, <script>"))
            self.assertEqual(self.waiting(project), [{**gate, "together": []}])
            project.log(started("03:00:00", self.FD), audit_row("STAGE_AWAITING_APPROVAL", "03:00:09", Stage=self.FD))
            self.assertEqual(self.waiting(project), [{**gate, "together": []}])

    def test_one_approval_of_several_stages_names_no_unit(self):
        with SampleProject() as project:
            # A file that still names a unit at the stage: the approval is of every unit's work, not of that unit's.
            self.walk(project, self.unit("u3-reports", self.FD), first="?")
            waits = audit_row("STAGE_AWAITING_APPROVAL", "03:00:09", Stage=self.FD, Approves_Together="functional-design, nfr-requirements")
            project.log(started("03:00:00", self.FD), waits)
            (gate,) = self.waiting(project)
            self.assertEqual((gate["unit"], gate["together"]), ("", [self.FD, self.NR]))
            # The stage's own gate is the unit's, as before.
            project.log(started("03:00:00", self.FD), audit_row("STAGE_AWAITING_APPROVAL", "03:00:09", Stage=self.FD))
            (gate,) = self.waiting(project)
            self.assertEqual((gate["unit"], gate["together"]), ("u3-reports", []))

    def test_answers_of_a_step_sent_back_for_changes_do_not_wait(self):
        with SampleProject() as project:
            # The unit's question file, with the answers of its first time through the stage: opening the step again changes no file.
            of_unit = f"{RECORD}/construction/u2-admin/{self.NR}/{self.NR}-questions.md"
            project.file(of_unit).parent.mkdir(parents=True)
            project.file(of_unit).write_text(project.file().read_text(encoding="utf-8"), encoding="utf-8")
            project.answer_all(of_unit)
            self.walk(project, self.unit("u2-admin", self.NR))
            first = (
                started("03:00:00", self.FD),
                asked("03:00:01", stage=self.NR, Unit="u2-admin"),
                answered("03:00:02", stage=self.NR, Unit="u2-admin"),
                audit_row("UNIT_COMPLETED", "03:00:03", Stage=self.NR, Unit="u2-admin"),
                audit_row("UNIT_COMPLETED", "03:00:04", Stage="code-generation", Unit="u2-admin"),
                audit_row("UNIT_COMPLETED", "03:00:05", Stage="code-generation", Unit="u3-reports"),
            )
            again = audit_row("GATE_REJECTED", "03:00:06", Stage=self.NR, Unit="u2-admin", Gate_Stages=f"{self.NR}, code-generation", Reopen="change")
            project.log(*first, again)
            self.assertEqual(self.waiting(project), [])
            # A question AI-DLC asks while the unit takes the step again is shown all the same.
            project.log(*first, again, asked("03:00:07", stage=self.NR, Unit="u2-admin"))
            self.assertEqual([one["kind"] for one in self.waiting(project)], ["ask"])

    def test_answers_of_a_step_done_from_scratch_wait_to_be_told(self):
        with SampleProject() as project:
            # The person asked for the unit's step to be done from scratch: AI-DLC asks its questions afresh, in the file.
            of_unit = f"{RECORD}/construction/u2-admin/{self.NR}/{self.NR}-questions.md"
            project.file(of_unit).parent.mkdir(parents=True)
            project.file(of_unit).write_text(project.file().read_text(encoding="utf-8"), encoding="utf-8")
            self.walk(project, self.unit("u2-admin", self.NR))
            first = (
                started("03:00:00", self.FD),
                asked("03:00:01", stage=self.NR, Unit="u2-admin"),
                answered("03:00:02", stage=self.NR, Unit="u2-admin"),
                audit_row("UNIT_COMPLETED", "03:00:03", Stage=self.NR, Unit="u2-admin"),
            )
            redo = audit_row("GATE_REJECTED", "03:00:04", Stage=self.NR, Unit="u2-admin", Gate_Stages=self.NR, Reopen="redo")
            project.log(*first, redo)
            self.assertEqual([(one["kind"], one["open"]) for one in self.waiting(project)], [("answers", 1)])  # the new questions are not all answered yet
            project.answer_all(of_unit)
            self.assertEqual([(one["kind"], one["open"]) for one in self.waiting(project)], [("answers", 0)])
            # Before the step was begun again, it was over: there was nothing to tell.
            project.log(*first)
            self.assertEqual(self.waiting(project), [])
            # Once AI-DLC took the new answers up, there is nothing to tell either.
            project.log(*first, redo, asked("03:00:05", stage=self.NR, Unit="u2-admin"), answered("03:00:06", stage=self.NR, Unit="u2-admin"))
            self.assertEqual(self.waiting(project), [])

    def test_answers_of_a_step_aidlc_was_told_to_redo_wait_to_be_told(self):
        with SampleProject() as project:
            of_unit = f"{RECORD}/construction/u2-admin/{self.NR}/{self.NR}-questions.md"
            project.file(of_unit).parent.mkdir(parents=True)
            project.file(of_unit).write_text(project.file().read_text(encoding="utf-8"), encoding="utf-8")
            self.walk(project, self.unit("u2-admin", self.NR))
            first = (
                started("03:00:00", self.FD),
                asked("03:00:01", stage=self.NR, Unit="u2-admin"),
                answered("03:00:02", stage=self.NR, Unit="u2-admin"),
                audit_row("UNIT_COMPLETED", "03:00:03", Stage=self.NR, Unit="u2-admin"),
            )
            # The step is opened again for a change: the answers in the file are those AI-DLC has.
            again = audit_row("GATE_REJECTED", "03:00:04", Stage=self.NR, Unit="u2-admin", Gate_Stages=self.NR, Reopen="change")
            project.log(*first, again)
            self.assertEqual(self.waiting(project), [])
            # Asked what to do with the documents that are there, the person has the step done from scratch: its questions are asked afresh, in the file.
            redo = audit_row("ARTIFACT_REUSED", "03:00:05", Stage=self.NR, Decision="redo", Artifacts=f"construction/u2-admin/{self.NR}/")
            project.log(*first, again, redo)
            self.assertEqual([(one["kind"], one["unit"], one["open"]) for one in self.waiting(project)], [("answers", "u2-admin", 1)])
            project.answer_all(of_unit)
            self.assertEqual([(one["kind"], one["open"]) for one in self.waiting(project)], [("answers", 0)])
            # Another unit's step done from scratch changes nothing for this one.
            project.log(*first, again, audit_row("ARTIFACT_REUSED", "03:00:05", Stage=self.NR, Decision="redo", Artifacts=f"construction/u3-reports/{self.NR}/"))
            self.assertEqual(self.waiting(project), [])
            # Once AI-DLC took the new answers up, there is nothing to tell.
            project.log(*first, again, redo, asked("03:00:06", stage=self.NR, Unit="u2-admin"), answered("03:00:07", stage=self.NR, Unit="u2-admin"))
            self.assertEqual(self.waiting(project), [])


if __name__ == "__main__":
    unittest.main()
