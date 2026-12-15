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

    def test_a_row_that_a_copy_of_a_file_repeats_is_read_once(self):
        log = audit_log(started("03:00:00"), asked("03:00:01"), asked("03:00:02", "Q5: 上限は"))
        # A copy left by a sync tool: the same file, as it was before its last row.
        copy = audit_log(started("03:00:00"), asked("03:00:01"))
        for files in ([log, copy], [copy, log], [log, copy.replace("\n", "\r\n")], [log, log, copy]):
            read_ = decisions.rows(files)
            self.assertEqual([row.time[-9:-1] for row in read_], ["03:00:00", "03:00:01", "03:00:02"])
            self.assertEqual(decisions.open_question(read_, STAGE)["more"], 1)

    def test_rows_alike_in_files_that_start_differently_are_each_read(self):
        # Two machines wrote the same row: neither file is a copy of the other.
        first = audit_log(started("03:00:00"), asked("03:00:01"))
        second = audit_log(started("03:00:00", "another-stage"), asked("03:00:01"))
        self.assertEqual(len(decisions.rows([first, second])), 4)
        # Files that start with no row (no time in the first block) are not compared either.
        bare = "# AI-DLC Audit Log\n\n---\n" + asked("03:00:01")
        self.assertEqual(len(decisions.rows([bare, bare])), 2)

    def test_a_row_repeated_inside_one_file_stays(self):
        log = audit_log(started("03:00:00"), asked("03:00:01"), asked("03:00:01"))
        self.assertEqual(len(decisions.rows([log])), 3)
        self.assertEqual(len(decisions.rows([log, log])), 3)  # as often as the fuller file holds it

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


FD, NR, CG = "functional-design", "nfr-requirements", "code-generation"
BLOCK = (FD, NR, "nfr-design", "infrastructure-design", CG)


def unit_row(event, at, stage, unit, **more):
    return audit_row(event, at, Stage=stage, Unit=unit, **more)


def checkpoint_asked(at, unit, kind="unit", stage=CG):
    return audit_row("DECISION_RECORDED", at, Checkpoint="Construction Unit Approval", Unit=unit, Kind=kind, Stage=stage, Options="Approve,Request Changes")


class UnitWalkTest(unittest.TestCase):
    """While one unit at a time is taken through a row of stages, AI-DLC logs a start for the first of them only, and names the stage and the unit in each row."""

    def open_in(self, *rows, stage=FD, revising=False):
        return decisions.open_question(read(*rows), stage, revising, BLOCK)

    def test_a_question_of_the_stage_the_unit_is_on_is_open_though_the_work_stays_on_the_first(self):
        rows = (started("03:00:00", FD), unit_row("UNIT_STARTED", "03:00:01", NR, "u1"), asked("03:00:02", stage=NR, Unit="u1"))
        found = self.open_in(*rows)
        self.assertEqual((found["stage"], found["unit"], found["question"]), (NR, "u1", "Q4: 通知はいつ送りますか"))
        # Read for the first stage alone, as before the walk was known, the question is not seen.
        self.assertIsNone(decisions.open_question(read(*rows), FD))
        self.assertIsNone(self.open_in(*rows, answered("03:00:03", stage=NR, Unit="u1")))

    def test_a_question_asked_before_the_units_step_is_logged_is_open_too(self):
        # AI-DLC may ask a unit's question before it logs that the unit began the stage.
        found = self.open_in(started("03:00:00", FD), unit_row("UNIT_COMPLETED", "03:00:01", FD, "u2"), asked("03:00:02", stage=NR, Unit="u2"))
        self.assertEqual((found["stage"], found["unit"]), (NR, "u2"))

    def test_the_question_asked_last_is_the_one_given_whichever_unit_and_stage_it_is_of(self):
        found = self.open_in(
            started("03:00:00", FD),
            asked("03:00:01", stage=FD, Unit="u1"),
            answered("03:00:02", stage=FD, Unit="u1"),
            unit_row("UNIT_COMPLETED", "03:00:03", FD, "u1"),
            asked("03:00:04", "Q9: 保存先は", "A,B", stage=NR, Unit="u1"),
        )
        self.assertEqual((found["stage"], found["unit"], found["question"], found["more"]), (NR, "u1", "Q9: 保存先は", 0))

    def test_a_units_checkpoint_waits_until_its_own_gate_row(self):
        rows = (started("03:00:00", FD), unit_row("UNIT_COMPLETED", "03:00:01", CG, "u1"), checkpoint_asked("03:00:02", "u1"))
        found = self.open_in(*rows)
        self.assertEqual((found["type"], found["stage"], found["unit"], found["choices"]), ("unit-checkpoint", CG, "u1", ["Approve", "Request Changes"]))
        # Another unit's approval does not answer it; its own does.
        self.assertIsNotNone(self.open_in(*rows, unit_row("GATE_APPROVED", "03:00:03", CG, "u2", Checkpoint="construction-unit")))
        self.assertIsNone(self.open_in(*rows, unit_row("GATE_APPROVED", "03:00:03", CG, "u1", Checkpoint="construction-unit")))

    def test_rows_of_stages_outside_the_walk_and_from_before_it_do_not_count(self):
        self.assertIsNone(self.open_in(started("03:00:00", FD), asked("03:00:01", stage="build-and-test")))
        self.assertIsNone(self.open_in(asked("02:59:59", stage=NR, Unit="u1"), started("03:00:00", FD)))
        self.assertIsNone(self.open_in(asked("03:00:01", stage=NR, Unit="u1")))  # nothing says when the walk began

    def test_a_walk_being_revised_reads_from_the_request_for_changes(self):
        rows = (started("03:00:00", FD), asked("03:00:01", stage=NR, Unit="u1"), audit_row("GATE_REJECTED", "03:00:05", Stage=FD))
        self.assertIsNone(self.open_in(*rows, revising=True))
        self.assertEqual(self.open_in(*rows, asked("03:00:06", stage=CG, Unit="u2"), revising=True)["stage"], CG)

    def heard(self, *rows, stage=NR, unit="u2"):
        return decisions.heard(read(*rows), stage, unit, walking=True)

    def test_answers_are_heard_for_the_units_own_turn_at_the_stage(self):
        before = (
            started("03:00:00", FD),
            # The unit before went through the same stage, and its rows name no unit, as AI-DLC writes them for the first.
            asked("03:00:01", stage=NR),
            answered("03:00:02", stage=NR),
            unit_row("UNIT_COMPLETED", "03:00:03", NR, "u1"),
            unit_row("UNIT_COMPLETED", "03:00:04", FD, "u2"),
        )
        self.assertFalse(self.heard(*before))
        self.assertFalse(self.heard(*before, asked("03:00:05", stage=NR, Unit="u2")))  # asked, not answered
        self.assertTrue(self.heard(*before, asked("03:00:05", stage=NR, Unit="u2"), answered("03:00:06", stage=NR, Unit="u2")))
        self.assertTrue(self.heard(*before, summary_asked("03:00:05", NR, Unit="u2")))
        # Another unit's answer, or another stage's, is not this turn's.
        self.assertFalse(self.heard(*before, asked("03:00:05", stage=NR, Unit="u3"), answered("03:00:06", stage=NR, Unit="u3")))
        self.assertFalse(self.heard(*before, asked("03:00:05", stage=FD, Unit="u2"), answered("03:00:06", stage=FD, Unit="u2")))

    def test_the_first_units_turn_is_counted_from_where_the_walk_began(self):
        self.assertFalse(self.heard(started("03:00:00", FD), stage=FD, unit="u1"))
        self.assertTrue(self.heard(started("03:00:00", FD), asked("03:00:01", stage=FD), answered("03:00:02", stage=FD), stage=FD, unit="u1"))
        self.assertFalse(self.heard(asked("03:00:01", stage=FD), answered("03:00:02", stage=FD), stage=FD, unit="u1"))  # nothing says when it began

    def test_a_step_that_is_over_has_nothing_left_to_hear(self):
        self.assertTrue(self.heard(started("03:00:00", FD), unit_row("UNIT_COMPLETED", "03:00:04", NR, "u2")))
        self.assertFalse(self.heard(started("03:00:00", FD), unit_row("UNIT_COMPLETED", "03:00:04", NR, "u1")))

    def test_outside_a_walk_a_units_step_ending_is_no_start(self):
        rows = read(started("03:00:00", NR), asked("03:00:01", stage=NR), answered("03:00:02", stage=NR), unit_row("UNIT_COMPLETED", "03:00:03", NR, "u1"))
        self.assertTrue(decisions.heard(rows, NR))


class SentBackTest(unittest.TestCase):
    """A unit's step that was sent back for changes: AI-DLC logs a rejection that names the unit and the stages it takes again."""

    def rejected(self, at, unit, stage, stages="", **more):
        return audit_row("GATE_REJECTED", at, Stage=stage, Unit=unit, **({"Gate_Stages": stages} if stages else {}), **more)

    def sent_back(self, rows, stage, unit="gamma"):
        return decisions.sent_back(read(*rows), stage, unit)

    def test_a_step_opened_again_is_sent_back_until_it_ends_again(self):
        done = unit_row("UNIT_COMPLETED", "03:00:01", CG, "gamma")
        again = self.rejected("03:00:02", "gamma", CG, CG, Reopen="change")
        self.assertFalse(self.sent_back([done], CG))
        self.assertTrue(self.sent_back([done, again], CG))
        self.assertFalse(self.sent_back([done, again, unit_row("UNIT_COMPLETED", "03:00:03", CG, "gamma")], CG))

    def test_a_rejection_at_the_units_checkpoint_sends_back_every_stage_it_lists(self):
        rows = [unit_row("UNIT_COMPLETED", "03:00:01", FD, "gamma"), unit_row("UNIT_COMPLETED", "03:00:02", CG, "gamma"), self.rejected("03:00:03", "gamma", CG, f"{FD}, {NR}, {CG}", Checkpoint="construction-unit")]
        for stage in (FD, NR, CG):
            self.assertTrue(self.sent_back(rows, stage), stage)
        self.assertFalse(self.sent_back(rows, "nfr-design"))
        # The stage done again is no longer one sent back; the others still are.
        rows.append(unit_row("UNIT_COMPLETED", "03:00:04", FD, "gamma"))
        self.assertFalse(self.sent_back(rows, FD))
        self.assertTrue(self.sent_back(rows, CG))

    def test_a_row_that_lists_no_stages_sends_back_the_stage_it_names(self):
        self.assertTrue(self.sent_back([self.rejected("03:00:01", "gamma", CG)], CG))
        self.assertFalse(self.sent_back([self.rejected("03:00:01", "gamma", CG)], FD))

    def test_a_step_done_from_scratch_is_not_one_sent_back(self):
        # AI-DLC asks the questions of such a step afresh: the answers to them are still to be told.
        done = unit_row("UNIT_COMPLETED", "03:00:01", CG, "gamma")
        redo = self.rejected("03:00:02", "gamma", CG, CG, Reopen="redo")
        self.assertFalse(self.sent_back([done, redo], CG))
        # The row that comes last says which it is.
        self.assertTrue(self.sent_back([done, redo, self.rejected("03:00:03", "gamma", CG, CG, Reopen="change")], CG))
        self.assertFalse(self.sent_back([done, self.rejected("03:00:02", "gamma", CG, CG, Reopen="change"), self.rejected("03:00:03", "gamma", CG, CG, Reopen="redo")], CG))

    def test_the_answers_of_a_step_done_from_scratch_are_heard_from_its_new_start(self):
        heard = lambda *rows: decisions.heard(read(*rows), CG, "gamma", walking=True)  # noqa: E731
        first = (started("03:00:00", FD), asked("03:00:01", stage=CG, Unit="gamma"), answered("03:00:02", stage=CG, Unit="gamma"), unit_row("UNIT_COMPLETED", "03:00:03", CG, "gamma"))
        redo = self.rejected("03:00:04", "gamma", CG, CG, Reopen="redo")
        self.assertTrue(heard(*first))  # the step is over
        self.assertFalse(heard(*first, redo))  # begun again: what was heard before does not count
        self.assertTrue(heard(*first, redo, asked("03:00:05", stage=CG, Unit="gamma"), answered("03:00:06", stage=CG, Unit="gamma")))
        # A change asked for, and another unit's step done from scratch, begin nothing for this unit's answers.
        self.assertTrue(heard(*first, self.rejected("03:00:04", "gamma", CG, CG, Reopen="change")))
        self.assertTrue(heard(*first, self.rejected("03:00:04", "beta", CG, CG, Reopen="redo")))

    def reused(self, at, stage, decision="redo", **more):
        return audit_row("ARTIFACT_REUSED", at, Stage=stage, Decision=decision, **more)

    def test_a_step_aidlc_was_told_to_redo_is_not_one_sent_back(self):
        # Asked what to do with the documents that are there, the person had the step done from scratch.
        again = self.rejected("03:00:02", "gamma", CG, CG, Reopen="change")
        ways = (
            {"Artifacts": f"construction/gamma/{CG}/"},  # the row names the unit only in its folders
            {"Unit": "gamma", "Artifacts": f"construction/gamma/{CG}/", "Source": "reopen"},
            {"Unit": "gamma"},
            {"Artifacts": f"aidlc/spaces/default/intents/261201-sample/construction/gamma/{CG}/plan.md, construction\\gamma\\{CG}\\"},
        )
        for named in ways:
            with self.subTest(named):
                self.assertFalse(self.sent_back([again, self.reused("03:00:03", CG, **named)], CG))
        # The row that comes last says which it is.
        redo = self.reused("03:00:03", CG, Artifacts=f"construction/gamma/{CG}/")
        self.assertTrue(self.sent_back([again, redo, self.rejected("03:00:04", "gamma", CG, CG, Reopen="change")], CG))

    def test_a_redo_of_another_step_and_another_answer_leave_the_step_sent_back(self):
        again = self.rejected("03:00:02", "gamma", CG, CG, Reopen="change")
        others = (
            self.reused("03:00:03", CG, Artifacts=f"construction/beta/{CG}/"),  # another unit's
            self.reused("03:00:03", CG, Unit="beta", Artifacts=f"construction/gamma/{CG}/"),  # the unit the row names comes first
            self.reused("03:00:03", CG, Artifacts=f"construction/gamma/{CG}/, construction/beta/{CG}/"),  # not this unit's alone
            self.reused("03:00:03", CG),  # of no unit
            self.reused("03:00:03", CG, Artifacts=f"inception/{CG}/"),
            self.reused("03:00:03", CG, Artifacts="construction/gamma"),  # no folder of the unit
            self.reused("03:00:03", FD, Artifacts=f"construction/gamma/{FD}/"),  # another stage
            self.reused("03:00:03", CG, "keep", Artifacts=f"construction/gamma/{CG}/"),
            self.reused("03:00:03", CG, "modify", Artifacts=f"construction/gamma/{CG}/"),
            self.reused("03:00:03", CG, Artifacts=f"construction/gamma/{CG}/", Workflow=f"single-stage:{CG}"),
        )
        for other in others:
            with self.subTest(other):
                self.assertTrue(self.sent_back([again, other], CG))

    def test_the_answers_of_a_step_aidlc_was_told_to_redo_are_heard_from_that_row(self):
        heard = lambda *rows: decisions.heard(read(*rows), CG, "gamma", walking=True)  # noqa: E731
        first = (started("03:00:00", FD), asked("03:00:01", stage=CG, Unit="gamma"), answered("03:00:02", stage=CG, Unit="gamma"), unit_row("UNIT_COMPLETED", "03:00:03", CG, "gamma"))
        again = self.rejected("03:00:04", "gamma", CG, CG, Reopen="change")
        redo = self.reused("03:00:05", CG, Artifacts=f"construction/gamma/{CG}/")
        self.assertTrue(heard(*first, again))  # opened for a change: the step still counts as heard
        self.assertFalse(heard(*first, again, redo))  # done from scratch: what was heard before does not count
        self.assertTrue(heard(*first, again, redo, asked("03:00:06", stage=CG, Unit="gamma"), answered("03:00:07", stage=CG, Unit="gamma")))
        # Another unit's step done from scratch, and documents kept, begin nothing for this unit's answers.
        self.assertTrue(heard(*first, again, self.reused("03:00:05", CG, Artifacts=f"construction/beta/{CG}/")))
        self.assertTrue(heard(*first, again, self.reused("03:00:05", CG, "keep", Artifacts=f"construction/gamma/{CG}/")))
        # A stage of the work's own flow begins with its start, whatever such a row says.
        own = (started("03:00:00", CG), asked("03:00:01", stage=CG), answered("03:00:02", stage=CG), redo)
        self.assertTrue(decisions.heard(read(*own), CG, "gamma"))

    def test_another_units_rejection_and_one_that_names_no_unit_do_not_count(self):
        self.assertFalse(self.sent_back([self.rejected("03:00:01", "beta", CG, CG)], CG))
        self.assertFalse(self.sent_back([audit_row("GATE_REJECTED", "03:00:01", Stage=CG)], CG))
        self.assertFalse(self.sent_back([audit_row("GATE_REJECTED", "03:00:01", Stage=CG)], CG, unit=""))


class ApprovesTogetherTest(unittest.TestCase):
    """One approval may cover several stages: the row that says the first of them waits lists them."""

    def together(self, *rows, stage=FD):
        return decisions.approves_together(read(*rows), stage)

    def waiting(self, at, stage=FD, **more):
        return audit_row("STAGE_AWAITING_APPROVAL", at, Stage=stage, **more)

    def test_the_stages_listed_are_read_from_the_row_that_says_the_stage_waits(self):
        listed = "functional-design, nfr-requirements, code-generation"
        self.assertEqual(self.together(started("03:00:00", FD), self.waiting("03:00:09", Approves_Together=listed)), [FD, NR, CG])

    def test_an_ordinary_gate_covers_its_own_stage_only(self):
        self.assertEqual(self.together(started("03:00:00", FD), self.waiting("03:00:09")), [])
        self.assertEqual(self.together(started("03:00:00", FD), self.waiting("03:00:09", Approves_Together=FD)), [])  # one stage is no list
        self.assertEqual(self.together(started("03:00:00", FD), self.waiting("03:00:09", Approves_Together="nfr-requirements, code-generation")), [])  # a list without the stage
        self.assertEqual(self.together(started("03:00:00", FD)), [])
        self.assertEqual(self.together(), [])

    def test_the_last_row_since_the_stage_began_is_the_one_read(self):
        listed = "functional-design, nfr-requirements"
        # Asked again after changes, for that stage alone.
        self.assertEqual(self.together(started("03:00:00", FD), self.waiting("03:00:05", Approves_Together=listed), audit_row("GATE_REJECTED", "03:00:06", Stage=FD), self.waiting("03:00:09")), [])
        # A row from before the stage began again says nothing of this turn.
        self.assertEqual(self.together(self.waiting("02:00:00", Approves_Together=listed), started("03:00:00", FD)), [])
        # Another stage's row is not this stage's.
        self.assertEqual(self.together(started("03:00:00", FD), self.waiting("03:00:09", NR, Approves_Together="nfr-requirements, code-generation")), [])
        self.assertEqual(self.together(started("03:00:00", FD), self.waiting("03:00:05", Approves_Together=listed), self.waiting("03:00:09", NR)), [FD, NR])


class OpenQuestionTest(unittest.TestCase):
    """A question is open from the row that asks it to the row that answers it, in the stage's turn in hand."""

    def test_a_question_asked_and_not_answered_is_open(self):
        self.assertEqual(
            open_in(started("03:00:00"), asked("03:00:01", Question_Type="stage-question")),
            {"type": "stage-question", "stage": STAGE, "unit": "", "question": "Q4: 通知はいつ送りますか", "choices": ["朝にまとめて", "すぐ送る", "Other"], "file": "", "asked": "2026-12-02T03:00:01Z", "more": 0},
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

    def test_a_later_stage_names_the_way_it_took_over(self):
        took = lambda at, way, stage="user-stories", **more: started(at, stage, Answer_Mode=f"{way} (reused from {STAGE})", **more)  # noqa: E731
        # The question about the way may be too far back in a long log to have been read.
        self.assertEqual(self.way(took("03:00:01", "file")), "file")
        self.assertEqual(self.way(way_asked("03:00:01"), answered("03:00:02", "Guide me"), took("03:00:03", "guide")), "guide")
        # Whichever comes last is the way: a change of way after that start, or the start after an answer.
        self.assertEqual(self.way(took("03:00:01", "guide"), way_asked("03:00:02", "user-stories"), answered("03:00:03", "Chat", "user-stories")), "chat")
        self.assertEqual(self.way(way_asked("03:00:01"), answered("03:00:02", "Chat"), took("03:00:03", "file")), "file")
        for other in ("", "edit", "File (reused from x)", "(reused from x)", "guide,file"):
            with self.subTest(other):
                self.assertEqual(self.way(way_asked("03:00:01"), answered("03:00:02", "Chat"), started("03:00:03", "user-stories", Answer_Mode=other)), "chat")
        self.assertIsNone(self.way(started("03:00:01")))
        self.assertIsNone(self.way(took("03:00:01", "file", Workflow="single-stage:user-stories")))

    def test_a_stage_run_on_its_own_is_not_the_works_choice(self):
        alone = {"Workflow": "single-stage:requirements-analysis"}
        self.assertIsNone(self.way(way_asked("03:00:01", **alone), answered("03:00:02", "Chat", **alone)))
        self.assertEqual(self.way(way_asked("03:00:01"), answered("03:00:02", "Guide me"), way_asked("03:00:03", **alone), answered("03:00:04", "Chat", **alone)), "guide")


class HeardTest(unittest.TestCase):
    def heard(self, *rows, unit=""):
        return decisions.heard(read(*rows), STAGE, unit)

    def test_aidlc_took_the_answers_up_once_it_logged_an_answer_to_a_question_of_the_stage(self):
        # The answers read from the question file are logged without a question row before them.
        self.assertTrue(self.heard(started("03:00:00"), answered("03:00:05", "Q1: A, Q2: B")))
        # An answer given in the chat follows its question.
        self.assertTrue(self.heard(started("03:00:00"), asked("03:00:01"), answered("03:00:02")))
        self.assertTrue(self.heard(started("03:00:00"), way_asked("03:00:01"), asked("03:00:02"), answered("03:00:03", "1")))  # one reply to both

    def test_it_did_once_it_asked_whether_its_summary_is_right_or_logged_the_reply(self):
        self.assertTrue(self.heard(started("03:00:00"), summary_asked("03:00:02")))
        for reply in ("Looks correct", "Request changes: Q2 を直す"):
            self.assertTrue(self.heard(started("03:00:00"), answered("03:00:03", reply, event="SUMMARY_CONFIRMATION_RECORDED")))

    def test_saying_how_to_answer_is_no_answer_to_a_question_of_the_stage(self):
        self.assertFalse(self.heard(started("03:00:00"), way_asked("03:00:01"), answered("03:00:02", "I'll edit the file")))
        self.assertFalse(self.heard(started("03:00:00"), way_asked("03:00:01"), answered("03:00:02", "whatever it says")))  # it answers that question, whatever its words
        self.assertFalse(self.heard(started("03:00:00"), answered("03:00:02", "2. I'll edit the file")))  # a way named without being asked
        self.assertFalse(self.heard(started("03:00:00"), way_asked("03:00:01")))

    def test_nothing_else_says_so(self):
        self.assertFalse(self.heard())
        self.assertFalse(self.heard(started("03:00:00")))
        self.assertFalse(self.heard(started("03:00:00"), asked("03:00:01")))  # asked, not answered
        self.assertFalse(self.heard(answered("03:00:05", "Q1: A")))  # nothing says when the stage began
        self.assertFalse(self.heard(started("03:00:00"), answered("03:00:05", "Q1: A", "user-stories")))
        for event in ("VERIFICATION_COMMAND_RECORDED", "CONSTRUCTION_POLICY_RECORDED", "PLAN_APPROVAL_RECORDED", "GATE_APPROVED", "ARTIFACT_WRITTEN"):
            self.assertFalse(self.heard(started("03:00:00"), answered("03:00:05", "npm test", event=event)), event)

    def test_only_what_was_logged_since_the_stage_last_began_counts(self):
        took = answered("03:00:05", "Q1: A")
        self.assertFalse(self.heard(started("03:00:00"), took, started("03:00:09")))  # the stage began again
        self.assertTrue(self.heard(started("03:00:00"), took, started("03:00:09", Workflow="single-stage:requirements-analysis")))
        self.assertTrue(self.heard(started("03:00:00"), started("03:00:01", "user-stories"), took))

    def test_a_row_of_another_unit_is_not_of_this_units_run(self):
        rows = (started("03:00:00", Unit="u1"), answered("03:00:05", "Q1: A", Unit="u1"))
        self.assertTrue(self.heard(*rows, unit="u1"))
        self.assertFalse(self.heard(*rows, unit="u2"))
        self.assertTrue(self.heard(*rows))  # no unit in hand: every row of the stage counts
        self.assertTrue(self.heard(started("03:00:00"), answered("03:00:05", "Q1: A"), unit="u2"))  # a row that names no unit
        self.assertFalse(self.heard(started("03:00:00"), summary_asked("03:00:02", Unit="u1"), unit="u2"))


if __name__ == "__main__":
    unittest.main()
