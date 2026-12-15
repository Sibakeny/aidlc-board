"""Reading, from a work's audit log, what AI-DLC asked in the chat and still waits to hear."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tests"))

import decisions  # noqa: E402
from project import audit_log, audit_row  # noqa: E402

STAGE = "requirements-analysis"
SUMMARY_QUESTION = "Does this all look correct before I generate the artifact?"


def started(at, stage=STAGE, **more):
    return audit_row("STAGE_STARTED", at, Stage=stage, **more)


def asked(at, decision="Q4: 通知はいつ送りますか", options="朝にまとめて,すぐ送る,Other", stage=STAGE, **more):
    return audit_row("DECISION_RECORDED", at, Stage=stage, Decision=decision, Options=options, **more)


def answered(at, details="すぐ送る", stage=STAGE, event="QUESTION_ANSWERED", **more):
    return audit_row(event, at, Stage=stage, Details=details, **more)


def way_asked(at, stage=STAGE, **more):
    return asked(at, "How would you like to answer the questions?", "Guide me,I'll edit the file,Chat", stage, Question_Kind="answer-mode", Question_Type="answer-mode", **more)


def summary_asked(at, stage=STAGE, **more):
    return asked(at, SUMMARY_QUESTION, "Looks correct,Request changes", stage, Checkpoint="Consolidated Summary Confirmation", Question_Type="summary-confirmation", **more)


def read(*rows):
    return decisions.rows([audit_log(*rows)])


def open_in(*rows, stage=STAGE, revising=False):
    return decisions.open_question(read(*rows), stage, revising)


class RowsTest(unittest.TestCase):
    def test_a_row_is_its_event_its_time_and_its_fields(self):
        (row,) = read(asked("03:00:01", Question_Id="ab12cd34"))
        self.assertEqual((row.event, row.time, row.stage), ("DECISION_RECORDED", "2026-12-02T03:00:01Z", STAGE))
        self.assertEqual(row.get("Question Id"), "ab12cd34")
        self.assertIsNone(row.get("Unit"))

    def test_rows_are_put_in_the_order_of_their_times_then_file_then_place(self):
        first = audit_log(started("03:00:05", "b"), started("03:00:01", "a"), started("03:00:09", "e"))
        second = audit_log(started("03:00:05", "c"), started("03:00:05", "d"))
        self.assertEqual([row.stage for row in decisions.rows([first, second])], ["a", "b", "c", "d", "e"])

    def test_windows_line_ends_and_list_marks_are_read(self):
        text = audit_log(asked("03:00:01")).replace("\n", "\r\n").replace("**Stage**", "- **Stage**")
        (row,) = decisions.rows([text])
        self.assertEqual((row.event, row.stage, row.get("Options")), ("DECISION_RECORDED", STAGE, "朝にまとめて,すぐ送る,Other"))

    def test_the_first_line_of_a_name_is_the_one_that_counts(self):
        (row,) = decisions.rows([audit_log(asked("03:00:01") .replace("\n\n---\n", "\n**Stage**: another\n**Decision**: 別の問い\n\n---\n"))])
        self.assertEqual((row.stage, row.get("Decision")), (STAGE, "Q4: 通知はいつ送りますか"))

    def test_text_that_is_no_row_is_left_out(self):
        self.assertEqual(decisions.rows(["", "# AI-DLC Audit Log\n", "\n---\n\n---\n", "**Stage**: x\n\n---\n", "not a log at all"]), [])
        self.assertEqual(decisions.rows([]), [])


class OpenQuestionTest(unittest.TestCase):
    """A question is open from the row that asks it to the row that answers it, in the stage's turn in hand."""

    def test_a_question_asked_and_not_answered_is_open(self):
        self.assertEqual(
            open_in(started("03:00:00"), asked("03:00:01", Question_Type="stage-question")),
            {"type": "stage-question", "unit": "", "question": "Q4: 通知はいつ送りますか", "choices": ["朝にまとめて", "すぐ送る", "Other"], "file": "", "asked": "2026-12-02T03:00:01Z", "more": 0},
        )

    def test_nothing_is_open_before_anything_is_asked_or_after_the_answer(self):
        self.assertIsNone(open_in())
        self.assertIsNone(open_in(started("03:00:00")))
        self.assertIsNone(open_in(started("03:00:00"), asked("03:00:01"), answered("03:00:02")))
        self.assertIsNone(open_in(started("03:00:00"), answered("03:00:02")))

    def test_each_answering_row_closes_the_question(self):
        for event in sorted(decisions.CLOSING):
            with self.subTest(event):
                self.assertIsNone(open_in(started("03:00:00"), asked("03:00:01"), answered("03:00:02", event=event)))

    def test_any_other_row_leaves_it_open(self):
        for event in ("HUMAN_TURN", "ARTIFACT_UPDATED", "STAGE_AWAITING_APPROVAL", "QUESTION_SHOWN", "GATE_APPROVED", "GATE_REJECTED"):
            with self.subTest(event):
                self.assertIsNotNone(open_in(started("03:00:00"), asked("03:00:01"), audit_row(event, "03:00:02", Stage=STAGE)))

    def test_the_question_asked_last_is_the_one_given_with_the_number_that_wait_with_it(self):
        found = open_in(started("03:00:00"), asked("03:00:01", "Q1: 一つめ"), asked("03:00:02", "Q2: 二つめ"), asked("03:00:03", "Q3: 三つめ"))
        self.assertEqual((found["question"], found["more"]), ("Q3: 三つめ", 2))
        found = open_in(started("03:00:00"), asked("03:00:01", "Q1: 一つめ"), summary_asked("03:00:02"))
        self.assertEqual((found["type"], found["more"]), ("summary-confirmation", 1))
        self.assertEqual(open_in(started("03:00:00"), summary_asked("03:00:02"))["more"], 0)

    def test_one_answer_closes_every_question_that_waited(self):
        self.assertIsNone(open_in(started("03:00:00"), asked("03:00:01"), asked("03:00:02"), answered("03:00:03")))
        found = open_in(started("03:00:00"), asked("03:00:01"), asked("03:00:02"), answered("03:00:03"), asked("03:00:04", "Q9: 次の問い"))
        self.assertEqual((found["question"], found["more"]), ("Q9: 次の問い", 0))

    def test_the_rows_of_another_stage_neither_ask_nor_answer(self):
        self.assertIsNone(open_in(started("03:00:00"), asked("03:00:01", stage="user-stories")))
        self.assertIsNotNone(open_in(started("03:00:00"), asked("03:00:01"), answered("03:00:02", stage="user-stories")))
        self.assertIsNotNone(open_in(started("03:00:00"), asked("03:00:01"), audit_row("QUESTION_ANSWERED", "03:00:02", Details="no stage")))

    def test_only_what_was_asked_since_the_stage_last_began_is_open(self):
        self.assertIsNone(open_in(asked("03:00:01")))  # nothing says when the stage began
        self.assertIsNone(open_in(started("03:00:00"), asked("03:00:01"), started("03:00:02")))
        self.assertIsNone(open_in(started("03:00:00", "user-stories"), asked("03:00:01")))
        # A stage run on its own is not the work's own turn at the stage.
        self.assertIsNone(open_in(started("03:00:00", Workflow="single-stage:requirements-analysis"), asked("03:00:01")))
        self.assertIsNotNone(open_in(started("03:00:00"), asked("03:00:01"), started("03:00:02", Workflow="single-stage:requirements-analysis")))

    def test_a_stage_being_revised_reads_from_its_last_request_for_changes(self):
        rejected = audit_row("GATE_REJECTED", "03:00:05", Stage=STAGE)
        before = (started("03:00:00"), asked("03:00:01"))
        self.assertIsNone(open_in(*before, rejected, revising=True))  # the question the person moved past at the gate
        self.assertIsNotNone(open_in(*before, rejected))  # the same rows, read as a stage in progress
        found = open_in(*before, rejected, asked("03:00:06", "Keep that for next time?", "Yes, for this project,Yes, for the team,No", Question_Kind="learnings-note"), revising=True)
        self.assertEqual((found["type"], found["question"]), ("learnings-note", "Keep that for next time?"))
        self.assertIsNone(open_in(*before, asked("03:00:06"), revising=True))  # no request for changes on record

    def test_a_gate_row_answers_only_the_question_of_its_own_checkpoint(self):
        batch = asked("03:00:01", "Approve batch 2?", "Approve,Reject", Checkpoint="Swarm Batch Approval", Batch_number="2")
        unit = asked("03:00:01", "Approve the unit?", "Approve,Reject", Checkpoint="Construction Unit Approval", Unit="u1-booking", Kind="unit", Fingerprint="sha256:aa")

        def gate(event="GATE_APPROVED", **fields):
            return audit_row(event, "03:00:02", Stage=STAGE, **fields)

        for name, question, row, closed in (
            ("the batch's gate", batch, gate(Checkpoint="swarm-batch", Batch_number="2"), True),
            ("the batch rejected", batch, gate("GATE_REJECTED", Checkpoint="swarm-batch", Batch_number="2"), True),
            ("another batch", batch, gate(Checkpoint="swarm-batch", Batch_number="3"), False),
            ("a stage's gate", batch, gate(), False),
            ("another checkpoint", batch, gate(Checkpoint="construction-unit", Batch_number="2"), False),
            ("the unit's gate", unit, gate(Checkpoint="construction-unit", Unit="u1-booking", Fingerprint="sha256:aa"), True),
            ("another unit", unit, gate(Checkpoint="construction-unit", Unit="u2-admin", Fingerprint="sha256:aa"), False),
            ("the skeleton's gate for a unit's question", unit, gate(Checkpoint="walking-skeleton", Unit="u1-booking", Fingerprint="sha256:aa"), False),
            ("other evidence", unit, gate(Checkpoint="construction-unit", Unit="u1-booking", Fingerprint="sha256:bb"), False),
            ("no evidence named", unit, gate(Checkpoint="construction-unit", Unit="u1-booking"), False),
        ):
            with self.subTest(name):
                self.assertEqual(open_in(started("03:00:00"), question, row) is None, closed)
        plain = asked("03:00:01")
        self.assertIsNotNone(open_in(started("03:00:00"), plain, gate(Checkpoint="swarm-batch", Batch_number="2")))
        skeleton = asked("03:00:01", "Approve the skeleton?", "Approve,Reject", Checkpoint="Construction Unit Approval", Unit="u1-booking", Kind="skeleton")
        self.assertIsNone(open_in(started("03:00:00"), skeleton, gate(Checkpoint="walking-skeleton", Unit="u1-booking")))

    def test_the_type_is_the_rows_own_word_or_else_what_its_other_fields_say(self):
        for name, more, kind in (
            ("its type", {"Question_Type": "assumption-confirmation"}, "assumption-confirmation"),
            ("its type before its kind", {"Question_Type": "stage-question", "Question_Kind": "answer-mode"}, "stage-question"),
            ("its checkpoint", {"Checkpoint": "Construction Verification Command"}, "verification-command"),
            ("a checkpoint not known here", {"Checkpoint": "Something New"}, "stage-question"),
            ("its kind", {"Question_Kind": "learnings-note"}, "learnings-note"),
            ("a type that is no word of AI-DLC's", {"Question_Type": "<b>bold</b>"}, "stage-question"),
            ("nothing", {}, "stage-question"),
        ):
            with self.subTest(name):
                self.assertEqual(open_in(started("03:00:00"), asked("03:00:01", **more))["type"], kind)
        old = asked("03:00:01", "How would you like to answer the questions?", "Chat, guide me ,I’ll edit the file")
        self.assertEqual(open_in(started("03:00:00"), old)["type"], "answer-mode")

    def test_the_summary_question_names_its_question_file(self):
        found = open_in(started("03:00:00"), summary_asked("03:00:01", Questions_File="aidlc/spaces/default/intents/261201-sample/inception/requirements-analysis/requirements-analysis-questions.md"))
        self.assertEqual(found["type"], "summary-confirmation")
        self.assertEqual(found["choices"], ["Looks correct", "Request changes"])
        self.assertTrue(found["file"].endswith("requirements-analysis-questions.md"))

    def test_choices_are_parted_by_commas_or_by_bars(self):
        self.assertEqual(decisions.options("A, B ,C"), ["A", "B", "C"])
        self.assertEqual(decisions.options("|Yes, for this project|No"), ["Yes, for this project", "No"])
        self.assertEqual(decisions.options(None), [""])
        self.assertEqual(open_in(started("03:00:00"), asked("03:00:01", options="| はい、進める | いいえ"))["choices"], ["はい、進める", "いいえ"])
        self.assertEqual(open_in(started("03:00:00"), asked("03:00:01", options=""))["choices"], [])
        self.assertEqual(open_in(started("03:00:00"), asked("03:00:01", options="A,,B, "))["choices"], ["A", "B"])

    def test_a_line_break_aidlc_wrote_as_two_letters_is_a_line_break_again(self):
        self.assertEqual(open_in(started("03:00:00"), asked("03:00:01", "一行め\\n二行め"))["question"], "一行め\n二行め")

    def test_long_values_are_cut(self):
        found = open_in(
            started("03:00:00"),
            asked("03:00:01", "問" * (decisions.MAX_QUESTION_LENGTH + 5), ",".join(["c" * (decisions.MAX_CHOICE_LENGTH + 5)] * (decisions.MAX_CHOICES + 3)), Unit="u" * (decisions.MAX_NAME_LENGTH + 5)),
        )
        self.assertEqual(found["question"], "問" * decisions.MAX_QUESTION_LENGTH)
        self.assertEqual(found["choices"], ["c" * decisions.MAX_CHOICE_LENGTH] * decisions.MAX_CHOICES)
        self.assertEqual(found["unit"], "u" * decisions.MAX_NAME_LENGTH)

    def test_a_question_without_words_is_still_a_question(self):
        found = open_in(started("03:00:00"), audit_row("DECISION_RECORDED", "03:00:01", Stage=STAGE))
        self.assertEqual((found["question"], found["choices"]), ("", []))


class AnswerWayTest(unittest.TestCase):
    """The way the person answers is their last recorded answer to AI-DLC's question about it."""

    def way(self, *rows):
        return decisions.answer_way(read(*rows))

    def test_each_label_names_its_way(self):
        for details, way in (("Guide me", "guide"), ("I'll edit the file", "file"), ("Chat", "chat"), ("i’ll EDIT the file", "file"), ('"Chat"', "chat"), (" `Guide me` ", "guide")):
            with self.subTest(details):
                self.assertEqual(self.way(way_asked("03:00:01"), answered("03:00:02", details)), way)

    def test_a_number_names_the_way_aidlc_lists_under_it(self):
        for details, way in (("1", "guide"), ("2", "file"), ("3", "chat"), ("2. I'll edit the file", "file"), ("3) Chat", "chat"), ("1: Guide me", "guide")):
            with self.subTest(details):
                self.assertEqual(self.way(way_asked("03:00:01"), answered("03:00:02", details)), way)

    def test_anything_else_names_no_way(self):
        for details in ("", "4", "2. Chat", "ファイルで答えます", "I'll edit the file, please", "Guide", "0"):
            with self.subTest(details):
                self.assertIsNone(self.way(way_asked("03:00:01"), answered("03:00:02", details)))
        self.assertIsNone(self.way())
        self.assertIsNone(self.way(way_asked("03:00:01")))  # asked, not answered

    def test_the_last_answer_that_names_a_way_is_the_one(self):
        rows = (way_asked("03:00:01"), answered("03:00:02", "Guide me"), way_asked("03:00:03", "user-stories"), answered("03:00:04", "I'll edit the file", "user-stories"))
        self.assertEqual(self.way(*rows), "file")
        self.assertEqual(self.way(*rows, way_asked("03:00:05"), answered("03:00:06", "わかりません")), "file")

    def test_only_an_answer_to_that_question_counts(self):
        self.assertIsNone(self.way(asked("03:00:01"), answered("03:00:02", "Chat")))  # an answer to a stage's own question
        self.assertIsNone(self.way(answered("03:00:02", "Chat")))
        self.assertIsNone(self.way(way_asked("03:00:01"), answered("03:00:02", "Chat", event="SUMMARY_CONFIRMATION_RECORDED")))
        self.assertIsNone(self.way(way_asked("03:00:01"), answered("03:00:02", "Chat", stage="user-stories")))
        self.assertIsNone(self.way(way_asked("03:00:01", Unit="u1"), answered("03:00:02", "Chat")))  # a question of a unit, an answer of none
        self.assertEqual(self.way(way_asked("03:00:01", Unit="u1"), answered("03:00:02", "Chat", Unit="u1")), "chat")
        self.assertIsNone(self.way(summary_asked("03:00:01"), answered("03:00:02", "Chat")))

    def test_a_question_from_before_kinds_is_told_by_its_three_choices(self):
        old = asked("03:00:01", "How would you like to answer the questions?", "Guide me,I'll edit the file,Chat")
        self.assertEqual(self.way(old, answered("03:00:02", "Chat")), "chat")
        four = asked("03:00:01", "How would you like to answer the questions?", "Guide me,I'll edit the file,Chat,Other")
        self.assertIsNone(self.way(four, answered("03:00:02", "Chat")))
        another = asked("03:00:01", "How would you like to answer support tickets?", "Guide me,I'll edit the file,Chat", Question_Kind="stage")
        self.assertIsNone(self.way(another, answered("03:00:02", "Chat")))

    def test_a_stage_run_on_its_own_is_not_the_works_choice(self):
        alone = {"Workflow": "single-stage:requirements-analysis"}
        self.assertIsNone(self.way(way_asked("03:00:01", **alone), answered("03:00:02", "Chat", **alone)))
        self.assertEqual(self.way(way_asked("03:00:01"), answered("03:00:02", "Guide me"), way_asked("03:00:03", **alone), answered("03:00:04", "Chat", **alone)), "guide")


class ConfirmedTest(unittest.TestCase):
    def confirmed(self, *rows):
        return decisions.confirmed(read(*rows), STAGE)

    def test_the_answers_are_confirmed_once_the_person_said_they_look_correct(self):
        said = answered("03:00:03", "Looks correct", event="SUMMARY_CONFIRMATION_RECORDED")
        self.assertTrue(self.confirmed(started("03:00:00"), summary_asked("03:00:02"), said))
        self.assertTrue(self.confirmed(started("03:00:00"), answered("03:00:03", " looks correct. ", event="SUMMARY_CONFIRMATION_RECORDED")))

    def test_they_are_not_while_nothing_or_a_change_is_on_record(self):
        self.assertFalse(self.confirmed())
        self.assertFalse(self.confirmed(started("03:00:00"), summary_asked("03:00:02")))
        self.assertFalse(self.confirmed(started("03:00:00"), answered("03:00:03", "Request changes: Q2 を直す", event="SUMMARY_CONFIRMATION_RECORDED")))
        self.assertFalse(self.confirmed(started("03:00:00"), answered("03:00:03", "Looks correct")))  # an answer to another question
        self.assertFalse(self.confirmed(started("03:00:00"), answered("03:00:03", "Looks correct", "user-stories", "SUMMARY_CONFIRMATION_RECORDED")))

    def test_the_last_word_since_the_stage_last_began_is_the_one(self):
        looks = answered("03:00:03", "Looks correct", event="SUMMARY_CONFIRMATION_RECORDED")
        change = answered("03:00:05", "Request changes", event="SUMMARY_CONFIRMATION_RECORDED")
        self.assertFalse(self.confirmed(started("03:00:00"), looks, change))
        self.assertTrue(self.confirmed(started("03:00:00"), answered("03:00:02", "Request changes", event="SUMMARY_CONFIRMATION_RECORDED"), looks))
        self.assertFalse(self.confirmed(started("03:00:00"), looks, started("03:00:09")))  # the stage began again
        self.assertTrue(self.confirmed(started("03:00:00"), looks, started("03:00:09", Workflow="single-stage:requirements-analysis")))


if __name__ == "__main__":
    unittest.main()
