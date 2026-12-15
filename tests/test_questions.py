"""S1: read an AI-DLC question file, and write back without disturbing it."""
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

import questions  # noqa: E402

FIXTURE = (ROOT / "tests" / "fixtures" / "sample-questions.md").read_bytes().decode("utf-8")


def by_id(text=FIXTURE):
    return {item.id: item for item in questions.parse(text)}


class ParseTest(unittest.TestCase):
    def test_items_come_back_in_file_order(self):
        self.assertEqual(
            [item.id for item in questions.parse(FIXTURE)],
            ["Q1", "Q2", "Q3", "section-5", "section-6"],
        )

    def test_numbered_question_fields(self):
        q1 = by_id()["Q1"]
        self.assertEqual(q1.kind, questions.QUESTION)
        self.assertEqual(q1.tag, "プロダクト")
        self.assertEqual(q1.title, "通知はいつ送りますか？")
        self.assertEqual(q1.context, "朝にまとめて送ると静かですが、急ぎの用件に気づくのが遅れます。")
        self.assertEqual([option.key for option in q1.options], ["A", "B", "C", "X"])
        self.assertEqual(q1.options[2].text, "急ぎだけすぐ送り、残りは朝に送る")
        self.assertEqual(q1.answer, "C")
        self.assertEqual((q1.selected, q1.note), (("C",), ""))
        self.assertFalse(q1.multiple)
        self.assertTrue(q1.answered)

    def test_answer_with_a_note_keeps_both_parts(self):
        q2 = by_id()["Q2"]
        self.assertEqual([option.key for option in q2.options], ["A", "B", "C", "X"])
        self.assertEqual(q2.selected, ("C",))
        self.assertEqual(q2.note, "（おすすめ: A。その日は止める）")

    def test_question_without_a_tag(self):
        self.assertIsNone(by_id()["Q3"].tag)

    def test_blank_answer_is_unanswered(self):
        q3 = by_id()["Q3"]
        self.assertEqual(q3.answer, "")
        self.assertEqual(q3.selected, ())
        self.assertFalse(q3.answered)

    def test_a_line_of_underscores_marks_where_to_write_and_is_no_answer(self):
        # AI-DLC takes an answer of nothing but underscores for one still to be given.
        for written in ("____", "_", "  ___  "):
            with self.subTest(written):
                q3 = by_id(FIXTURE.replace("[Answer]:\n", f"[Answer]: {written}\n"))["Q3"]
                self.assertFalse(q3.answered)
                self.assertEqual((q3.selected, q3.note), ((), ""))
        # Anything more than underscores is an answer, as AI-DLC reads it.
        for written, note in (("_A_", "_A_"), ("_ _", "_ _"), ("__init__ のままにする", "__init__ のままにする")):
            with self.subTest(written):
                q3 = by_id(FIXTURE.replace("[Answer]:\n", f"[Answer]: {written}\n"))["Q3"]
                self.assertTrue(q3.answered)
                self.assertEqual((q3.selected, q3.note), ((), note))
        # A question without options keeps no underscores as its text either.
        plain = by_id("## Q1. 自由に書く質問\n\n[Answer]: ____\n")["Q1"]
        self.assertEqual((plain.answered, plain.note), (False, ""))

    def test_fenced_code_is_not_read_as_a_question(self):
        items = by_id()
        self.assertNotIn("Q9", items)
        self.assertEqual([option.key for option in items["Q3"].options], ["A", "B", "X"])
        self.assertIn("## Q9.", items["Q3"].context)

    def test_section_without_an_answer_line_is_not_an_item(self):
        self.assertNotIn("計画", [item.title for item in questions.parse(FIXTURE)])

    def test_confirmation_uses_the_last_dash_block_as_options(self):
        confirmation = by_id()["section-5"]
        self.assertEqual(confirmation.kind, questions.CONFIRMATION)
        self.assertEqual(confirmation.title, "Consolidated Summary Confirmation")
        self.assertEqual(
            [option.text for option in confirmation.options],
            ["Looks correct", "Request changes"],
        )
        self.assertIn("止めたことは知らせる", confirmation.context)
        self.assertEqual(confirmation.selected, ("Looks correct",))

    def test_section_with_other_markers_is_a_read_only_record(self):
        record = by_id()["section-6"]
        self.assertEqual(record.kind, questions.RECORD)
        self.assertEqual(record.options, ())
        self.assertEqual(record.answer, "Plan approval off")

    def test_free_text_answer_selects_nothing(self):
        text = questions.set_answer(FIXTURE, "Q1", "夜に送る")
        q1 = by_id(text)["Q1"]
        self.assertEqual((q1.selected, q1.note), ((), "夜に送る"))

    def test_to_dict_is_plain_data(self):
        data = by_id()["Q1"].to_dict()
        self.assertEqual(data["options"][0], {"key": "A", "text": "朝にまとめて送る", "detail": ""})
        self.assertEqual(data["selected"], ("C",))
        self.assertTrue(data["answered"])
        self.assertNotIn("answer_line", data)


class WriteBackTest(unittest.TestCase):
    def test_same_answers_leave_the_file_identical(self):
        text = FIXTURE
        for item in questions.parse(FIXTURE):
            if item.kind != questions.RECORD:
                text = questions.set_answer(text, item.id, item.answer)
        self.assertEqual(text.encode("utf-8"), FIXTURE.encode("utf-8"))

    def test_new_answer_changes_exactly_one_line(self):
        before = FIXTURE.splitlines(keepends=True)
        after = questions.set_answer(FIXTURE, "Q3", "A").splitlines(keepends=True)
        self.assertEqual(len(before), len(after))
        changed = [(old, new) for old, new in zip(before, after) if old != new]
        self.assertEqual(changed, [("[Answer]:\n", "[Answer]: A\n")])
        self.assertEqual(by_id("".join(after))["Q3"].selected, ("A",))

    def test_clearing_an_answer_writes_the_blank_tag(self):
        text = questions.set_answer(FIXTURE, "Q1", "  ")
        self.assertIn("\n[Answer]:\n\n## Q2.", text)

    def test_windows_line_endings_survive(self):
        crlf = FIXTURE.replace("\n", "\r\n")
        self.assertEqual(questions.set_answer(crlf, "Q1", "C"), crlf)
        changed = questions.set_answer(crlf, "Q3", "B")
        self.assertIn("[Answer]: B\r\n", changed)
        self.assertNotRegex(changed, r"(?<!\r)\n")
        self.assertEqual(changed.count("\r\n"), crlf.count("\r\n"))

    def test_last_line_without_a_newline_survives(self):
        text = "## Q1. 最後の行\n\nA. はい\nB. いいえ\n\n[Answer]:"
        self.assertEqual(questions.set_answer(text, "Q1", "A"), text + " A")

    def test_unknown_item_is_refused(self):
        with self.assertRaises(questions.UnknownItem):
            questions.set_answer(FIXTURE, "Q99", "A")

    def test_record_is_read_only(self):
        with self.assertRaises(questions.ReadOnlyItem):
            questions.set_answer(FIXTURE, "section-6", "Approve")

    def test_answer_with_a_line_break_is_refused(self):
        with self.assertRaises(questions.QuestionFileError):
            questions.set_answer(FIXTURE, "Q1", "A\n\n## Q2. 偽の質問")

    def test_new_answer_to_a_confirmation_changes_exactly_one_line(self):
        before = FIXTURE.splitlines(keepends=True)
        after = questions.set_answer(FIXTURE, "section-5", "Request changes").splitlines(keepends=True)
        changed = [(old, new) for old, new in zip(before, after) if old != new]
        self.assertEqual(changed, [("[Answer]: Looks correct\n", "[Answer]: Request changes\n")])
        self.assertEqual(len(before), len(after))

    def test_characters_that_end_a_line_for_any_reader_are_refused(self):
        for char in ["\n", "\r", "\x0b", "\x0c", "\x1c", "\x1d", "\x1e", "\x85", "\u2028", "\u2029", "\x00"]:
            with self.subTest(char=repr(char)):
                with self.assertRaises(questions.QuestionFileError):
                    questions.set_answer(FIXTURE, "Q1", f"A{char}## Q7. 偽{char}A. x{char}[Answer]: Z")

    def test_an_accepted_answer_never_adds_an_item_or_a_line(self):
        ids = [item.id for item in questions.parse(FIXTURE)]
        lines = len(FIXTURE.splitlines())
        for answer in ["[Answer]: B", "## Q2. injected", "```", "A\tB", "- Looks correct", "X. Other", "~~~~"]:
            with self.subTest(answer=answer):
                text = questions.set_answer(FIXTURE, "Q3", answer)
                self.assertEqual([item.id for item in questions.parse(text)], ids)
                self.assertEqual(len(text.splitlines()), lines)
                self.assertEqual(by_id(text)["Q3"].answer, answer.strip())


class OddFilesTest(unittest.TestCase):
    def test_unicode_separator_inside_a_line_is_not_a_line_break(self):
        text = "## Q1. t\n\nA. a\nB. b\n\nnote\u2028[Answer]: Z\n\n[Answer]: A\n"
        (item,) = questions.parse(text)
        self.assertEqual(item.answer, "A")
        self.assertIsNone(item.problem)

    def test_repeated_numbers_get_ids_of_their_own(self):
        text = "## Q1. first\n\nA. a\nB. b\n\n[Answer]: A\n\n## Q1. second\n\nA. a\nB. b\n\n[Answer]:\n"
        self.assertEqual([item.id for item in questions.parse(text)], ["Q1", "Q1-2"])
        changed = questions.set_answer(text, "Q1-2", "B")
        self.assertEqual(changed, text[:-1] + " B\n")

    def test_several_answer_lines_in_one_section_are_not_writable(self):
        text = "## Q1. t\n\nA. a\nB. b\n\n[Answer]: A\n[Answer]: B\n"
        (item,) = questions.parse(text)
        self.assertEqual(item.problem, questions.SEVERAL_ANSWERS)
        self.assertFalse(item.to_dict()["writable"])
        with self.assertRaises(questions.AmbiguousItem):
            questions.set_answer(text, "Q1", "B")

    def test_prose_that_looks_like_an_option_stays_in_the_context(self):
        text = "## Q1. t\n\nE. g. this is prose, not an option.\n\nA. a\nB. b\n\n[Answer]:\n"
        (item,) = questions.parse(text)
        self.assertEqual([option.key for option in item.options], ["A", "B"])
        self.assertEqual(item.context, "E. g. this is prose, not an option.")

    def test_indented_line_under_the_last_option_belongs_to_it(self):
        text = (
            "## Consolidated Summary Confirmation\n\n- summary\n\nLooks right?\n\n"
            "- Looks correct\n- Request changes\n  - say what to change\n\n[Answer]:\n"
        )
        (item,) = questions.parse(text)
        self.assertEqual([option.text for option in item.options], ["Looks correct", "Request changes"])
        self.assertIn("- summary", item.context)

    def test_fence_rules(self):
        indented = "## Q1. t\n\n   ```\n## Q9. in code\n[Answer]: Z\n   ```\n\nA. a\n\n[Answer]: A\n"
        self.assertEqual([item.id for item in questions.parse(indented)], ["Q1"])
        longer = "## Q1. t\n\n````\n```\n## Q9. still code\n[Answer]: Z\n````\n\nA. a\n\n[Answer]: A\n"
        (item,) = questions.parse(longer)
        self.assertEqual((item.id, item.answer), ("Q1", "A"))

    def test_title_case_marker_makes_a_record_but_a_link_reference_does_not(self):
        for marker in ["[Approval Fingerprint]: sha256:v3:00ff", "[Planned Source]: 4282", "[Plan 2 Fingerprint]: abc"]:
            with self.subTest(marker=marker):
                record = f"## Plan Approval\n\n{marker}\n\n[Answer]: off\n"
                self.assertEqual(questions.parse(record)[0].kind, questions.RECORD)
        for reference in [
            "[docs]: https://example.com/a",
            "[docs]: ./README.md",
            "[docs]: mailto:someone@example.com",
            "[Docs]: ../guide.md",
            "[1]: #section",
        ]:
            with self.subTest(reference=reference):
                linked = f"## Q1. t\n\nSee [docs].\n\n{reference}\n\nA. a\nB. b\n\n[Answer]:\n"
                (item,) = questions.parse(linked)
                self.assertEqual(item.kind, questions.QUESTION)
                self.assertTrue(item.writable)

    def test_section_without_a_number_can_have_lettered_options(self):
        text = (
            "## Assumption Confirmation\n\n- [assumption] one\n- [assumption] two\n\n"
            "A. Accept assumptions\nB. Request changes\n\n[Answer]: A. Accept assumptions\n"
        )
        (item,) = questions.parse(text)
        self.assertEqual(item.kind, questions.CONFIRMATION)
        self.assertEqual([(o.key, o.text) for o in item.options], [("A", "Accept assumptions"), ("B", "Request changes")])
        self.assertTrue(item.lettered)
        self.assertEqual((item.selected, item.note), (("A",), ""))  # the option's own words are no note
        self.assertIn("- [assumption] two", item.context)
        changed = questions.set_answer(text, item.id, "B")
        self.assertEqual(questions.parse(changed)[0].selected, ("B",))

    def test_lettered_prose_around_the_options_is_not_an_option(self):
        cases = {
            "after the options": "A. a\nB. b\nX. Other (please specify)\n\nI. e. choose wisely.\n",
            "inside an option": "A. a\nE. g. like this\nB. b\nX. Other (please specify)\n",
            "inside the last option before X": "A. a\nB. b\nE. g. like this\nX. Other (please specify)\n",
            "a letter that is not the next one": "A. a\nB. b\nD. d\nX. Other (please specify)\n",
            "an A line after the options": "A. a\nB. b\nX. Other (please specify)\n\nA. Smith wrote the plan.\n",
        }
        for name, body in cases.items():
            with self.subTest(case=name):
                (item,) = questions.parse(f"## Q1. t\n\n{body}\n[Answer]: A\n")
                self.assertEqual([option.key for option in item.options], ["A", "B", "X"])
                self.assertEqual(item.selected, ("A",))
        (inside,) = questions.parse(f"## Q1. t\n\n{cases['inside an option']}\n[Answer]: A\n")
        self.assertEqual(inside.options[0].detail, "E. g. like this")

    def test_numbered_question_without_lettered_options_has_none(self):
        (item,) = questions.parse("## Q1. Why?\n\n- a thought\n- another\n\n[Answer]: because\n")
        self.assertEqual(item.options, ())
        self.assertEqual((item.selected, item.note), ((), "because"))

    def test_which_answers_pick_an_option(self):
        base = "## Q1. t\n\nA. a\nB. b\nC. c\nX. Other (please specify)\n\n[Answer]: {}\n"
        cases = {
            "c": (("C",), ""),
            "Cでお願いします": (("C",), "でお願いします"),
            "A. with a note": (("A",), "with a note"),
            "X: 自分の案": (("X",), "自分の案"),
            "B - weekdays only": (("B",), "weekdays only"),
            "A, C": (("A", "C"), ""),
            "a、c": (("A", "C"), ""),
            "C, B, X. 自分の案": (("C", "B", "X"), "自分の案"),
            "A, A": (("A",), ""),
            "A and C": (("A", "C"), ""),
            "AとC": (("A", "C"), ""),
            "A・C": (("A", "C"), ""),
            "B, I agree": (("B",), "I agree"),
            "B because A is slow": (("B",), "because A is slow"),
            "A 案でお願いします": (("A",), "案でお願いします"),
            "A, B and more": (("A", "B"), "and more"),
            "A quick note": ((), "A quick note"),
            "I think both": ((), "I think both"),
            "A, Z": ((), "A, Z"),
            "Z": ((), "Z"),
        }
        for answer, expected in cases.items():
            with self.subTest(answer=answer):
                (item,) = questions.parse(base.format(answer))
                self.assertEqual((item.selected, item.note), expected)

    def test_lines_under_an_option_are_its_detail(self):
        text = (
            "## Q1. t\n\nA. keep or delete, chosen each time\n- keep: the plan stays\n- delete: the plan goes\n\n"
            "Either way the log is removed.\nB. always keep\nX. Other (please specify)\n\n[Answer]: A\n"
        )
        (item,) = questions.parse(text)
        self.assertEqual([option.key for option in item.options], ["A", "B", "X"])
        self.assertEqual(
            item.options[0].detail,
            "- keep: the plan stays\n- delete: the plan goes\n\nEither way the log is removed.",
        )
        self.assertEqual(item.options[1].detail, "")
        self.assertEqual(item.selected, ("A",))
        self.assertEqual(item.context, "")

    def test_select_all_that_apply_marks_a_multiple_choice_question(self):
        text = "## Q4. Which ones? (select all that apply)\n\nA. a\nB. b\nC. c\n\n[Answer]: A, C\n"
        (item,) = questions.parse(text)
        self.assertTrue(item.multiple)
        self.assertEqual(item.selected, ("A", "C"))

    def test_the_mark_for_several_answers_is_read_in_the_question_text_too(self):
        # AI-DLC adds the words "to the question text". A file written in Japanese has them
        # under the heading, in full-width brackets.
        shapes = {
            "under the heading": "## Q3. [プロダクト] 困っていること\n\n何に困っていますか。(select all that apply)\n\n",
            "in full-width brackets": "## Q3. [プロダクト] 困っていること\n\n何に困っていますか。（select all that apply）\n\n",
            "full-width, in the heading": "## Q3. 困っていること（select all that apply）\n\n",
            "in other letter case": "## Q3. Which?\n\nPick them. (Select All That Apply)\n\n",
            "with room inside the brackets": "## Q3. Which?\n\nPick them. ( select all that apply )\n\n",
            "on a later line of the text": "## Q3. Which?\n\nFirst line.\n\nSecond line.\n(select all that apply)\n\n",
        }
        for name, head in shapes.items():
            with self.subTest(name):
                text = head + "A. a\nB. b\nC. c\n\n[Answer]: A, C\n"
                (item,) = questions.parse(text)
                self.assertTrue(item.multiple)
                self.assertEqual(item.selected, ("A", "C"))
                self.assertEqual(questions.compose_answer(item, ["C", "A"], ""), "A, C")

    def test_words_that_are_not_the_mark_leave_a_question_with_one_answer(self):
        shapes = {
            "no brackets": "## Q3. Which?\n\nselect all that apply\n\nA. a\nB. b\n\n[Answer]:\n",
            "other words": "## Q3. Which?\n\n(select one)\n\nA. a\nB. b\n\n[Answer]:\n",
            "in an option": "## Q3. Which?\n\nA. a (select all that apply)\nB. b\n\n[Answer]:\n",
            "under an option": "## Q3. Which?\n\nA. a\n   (select all that apply)\nB. b\n\n[Answer]:\n",
        }
        for name, text in shapes.items():
            with self.subTest(name):
                (item,) = questions.parse(text)
                self.assertFalse(item.multiple)
                with self.assertRaises(questions.QuestionFileError):
                    questions.compose_answer(item, ["A", "B"], "")

    def test_the_mark_does_not_make_options_of_dashes_take_several(self):
        text = "## Summary (select all that apply)\n\n- Looks correct\n- Request changes\n\n[Answer]:\n"
        (item,) = questions.parse(text)
        self.assertFalse(item.multiple)

    def test_dash_options_right_above_the_answer_win_over_lettered_lines(self):
        text = (
            "## Consolidated Summary Confirmation\n\nA. 朝にまとめて送る (Q1)\nB. その日は止める (Q2)\n\n"
            "- Looks correct\n- Request changes\n\n[Answer]: Looks correct\n"
        )
        (item,) = questions.parse(text)
        self.assertFalse(item.lettered)
        self.assertEqual([option.key for option in item.options], ["Looks correct", "Request changes"])
        self.assertEqual(item.selected, ("Looks correct",))
        self.assertIn("B. その日は止める (Q2)", item.context)


QUESTION = "## Q1. t\n\nA. a\nB. b\nC. c\nX. Other (please specify)\n\n[Answer]:{}\n"
SEVERAL = "## Q1. t (select all that apply)\n\nA. a\nB. b\nC. c\nX. Other (please specify)\n\n[Answer]:{}\n"
SUMMARY = "## Consolidated Summary Confirmation\n\n- one\n\n- Looks correct\n- Request changes\n\n[Answer]:{}\n"
OPEN = "## Q1. Why?\n\n[Answer]:{}\n"


def only(text):
    (item,) = questions.parse(text)
    return item


class ChooseTest(unittest.TestCase):
    def test_answers_are_written_the_way_a_person_writes_them(self):
        cases = [
            (QUESTION, ["C"], "", "C"),
            (QUESTION, [], "", ""),
            (QUESTION, ["X"], "自分の案", "X. 自分の案"),
            (QUESTION, [], "自分の案", "X. 自分の案"),  # free text alone is the Other option
            (QUESTION, ["B"], "ただし来月から", "B. ただし来月から"),
            (SEVERAL, ["C", "A"], "", "A, C"),  # in the options' order
            (SEVERAL, ["X", "A"], "それと別の案", "A, X. それと別の案"),
            (SUMMARY, ["Looks correct"], "", "Looks correct"),
            (SUMMARY, ["Request changes"], "", "Request changes"),
            (SUMMARY, [], "", ""),
            (OPEN, [], "速いから", "速いから"),
        ]
        for template, selected, note, expected in cases:
            with self.subTest(selected=selected, note=note):
                item = only(template.format(""))
                self.assertEqual(questions.compose_answer(item, selected, note), expected)

    def test_a_written_answer_reads_back_as_the_same_choice(self):
        cases = [
            (QUESTION, ["C"], ""),
            (QUESTION, ["X"], "自分の案"),
            (QUESTION, ["A"], "B is also fine"),
            (SEVERAL, ["A", "C"], "and D maybe"),
            (SEVERAL, ["A", "C", "X"], "別の案"),
            (SUMMARY, ["Request changes"], ""),
        ]
        for template, selected, note in cases:
            with self.subTest(selected=selected, note=note):
                text = template.format("")
                after = only(questions.choose(text, only(text).id, selected, note))
                self.assertEqual((list(after.selected), after.note), (selected, note))

    def test_choices_that_do_not_fit_the_item_are_refused(self):
        cases = [
            (QUESTION, ["Z"], ""),  # not an option
            (QUESTION, ["A", "B"], ""),  # takes one
            (QUESTION, ["X"], ""),  # Other needs its text
            (QUESTION, ["A"], "two\nlines"),
            (QUESTION, ["A"], "x" * (questions.MAX_NOTE_LENGTH + 1)),
            (SUMMARY, ["Looks correct"], "with a note"),
            (SUMMARY, ["Looks correct", "Request changes"], ""),
            (SUMMARY, [], "free text"),
            (OPEN, ["A"], ""),
        ]
        for template, selected, note in cases:
            with self.subTest(selected=selected, note=note[:20]):
                text = template.format("")
                with self.assertRaises(questions.QuestionFileError):
                    questions.choose(text, only(text).id, selected, note)

    def test_choosing_changes_only_that_answer_line(self):
        changed = questions.choose(FIXTURE, "Q3", ["B"])
        before, after = FIXTURE.splitlines(keepends=True), changed.splitlines(keepends=True)
        self.assertEqual(len(before), len(after))
        self.assertEqual([b for a, b in zip(before, after) if a != b], ["[Answer]: B\n"])

    def test_a_choice_is_written_over_the_underscores(self):
        marked = FIXTURE.replace("[Answer]:\n", "[Answer]: ____\n")
        self.assertEqual(marked.count("[Answer]: ____\n"), 1)
        self.assertEqual(questions.choose(marked, "Q3", ["B"]), marked.replace("[Answer]: ____\n", "[Answer]: B\n"))
        # Nothing chosen leaves the mark as it is written.
        self.assertEqual(questions.choose(marked, "Q3", []), marked)

    def test_the_same_choice_leaves_the_written_answer_as_it_is(self):
        text = QUESTION.format(" X — 自分の案")  # a person's own way of writing it
        self.assertEqual(questions.choose(text, "Q1", ["X"], "自分の案"), text)
        accepted = (
            "## Assumption Confirmation\n\n- [assumption] one\n\nA. Accept assumptions\n"
            "B. Convert to follow-up questions\n\n[Answer]: A. Accept assumptions\n"
        )
        item = only(accepted)
        self.assertEqual(questions.choose(accepted, item.id, ["A"]), accepted)
        self.assertIn("[Answer]: B\n", questions.choose(accepted, item.id, ["B"]))

    def test_records_and_unknown_items_are_refused(self):
        with self.assertRaises(questions.ReadOnlyItem):
            questions.choose(FIXTURE, "section-6", [], "x")
        with self.assertRaises(questions.UnknownItem):
            questions.choose(FIXTURE, "Q99", ["A"])

    def test_item_data_says_whether_options_are_lettered(self):
        data = only(QUESTION.format(" A")).to_dict()
        self.assertEqual((data["lettered"], data["multiple"], data["selected"]), (True, False, ("A",)))
        self.assertFalse(only(SUMMARY.format("")).to_dict()["lettered"])


class LineReadingTest(unittest.TestCase):
    """Headings and option lines, line by line: what each kind of line is read as, at its edges."""

    def test_a_section_heading_is_what_follows_the_marks_and_one_space(self):
        for line, heading in (
            ("## Q1. 題\n", "Q1. 題"),
            ("## Q1. 題  \t\r\n", "Q1. 題"),
            ("## Q1. 題", "Q1. 題"),  # the last line of a file may have no end
            ("##  二つ目の空白は題のうち\n", " 二つ目の空白は題のうち"),
            ("##  \n", " "),  # a line of blanks is a heading of one blank
            ("## \t\n", "\t"),
            ("## \n", None),
            ("## ", None),
            ("##\n", None),
            ("##題\n", None),
            ("### 題\n", None),
            (" ## 題\n", None),
            ("# 題\n", None),
        ):
            with self.subTest(line):
                self.assertEqual(questions._section(line), heading)

    def test_a_lettered_option_is_a_capital_letter_a_dot_a_space_and_words(self):
        for line, option in (
            ("A. はい\n", ("A", "はい")),
            ("X. Other (please specify)  \r\n", ("X", "Other (please specify)")),
            ("Z. z", ("Z", "z")),
            ("A.  二つ目の空白は文のうち\n", ("A", " 二つ目の空白は文のうち")),
            ("A. \n", None),
            ("A.\n", None),
            ("A.はい\n", None),
            ("a. はい\n", None),
            ("Ａ. 全角\n", None),
            ("É. はい\n", None),
            ("1. はい\n", None),
            (" A. はい\n", None),
            ("AB. はい\n", None),
            ("", None),
        ):
            with self.subTest(line):
                self.assertEqual(questions._letter_option(line), option)

    def test_a_dash_option_is_a_dash_a_space_and_words(self):
        for line, words in (
            ("- Looks correct\n", "Looks correct"),
            ("- Request changes \t\n", "Request changes"),
            ("- 最後の行", "最後の行"),
            ("- \n", None),
            ("-\n", None),
            ("-Looks correct\n", None),
            ("  - 字下げ\n", None),
            ("* 星\n", None),
        ):
            with self.subTest(line):
                self.assertEqual(questions._dash_option(line), words)


class LongLinesTest(unittest.TestCase):
    """The time to read a question file grows with its length, whatever is in it: one long line, or very many short ones, do not keep the backend busy.

    Each of these files took more than five seconds, and far longer when
    made longer, before headings and options were read without patterns
    and without looking at every other heading for each one.
    """

    LIMIT = 2.0  # seconds of this process's own work: a machine that is busy elsewhere does not count

    def quick(self, text):
        begun = time.process_time()
        items = questions.parse(text)
        self.assertLess(time.process_time() - begun, self.LIMIT)
        return items

    def test_a_heading_of_blanks(self):
        blanks = " " * 30_000
        (item,) = self.quick("## Q1. 題" + blanks + "x" + blanks + "\n\nA. はい\nB. いいえ\n\n[Answer]: A\n")
        self.assertEqual((item.id, item.title, item.selected), ("Q1", "題" + blanks + "x", ("A",)))

    def test_an_option_of_blanks(self):
        blanks = " " * 30_000
        (item,) = self.quick("## Q1. 題\n\nA. はい" + blanks + "x" + blanks + "\nB. いいえ\n\n[Answer]: B\n")
        self.assertEqual(([option.key for option in item.options], item.options[0].text, item.selected), (["A", "B"], "はい" + blanks + "x", ("B",)))
        (item,) = self.quick("## 確認\n\n- はい" + blanks + "x" + blanks + "\n- いいえ\n\n[Answer]: いいえ\n")
        self.assertEqual(([len(option.text) for option in item.options], item.selected), ([len("はい") + 30_001, 3], ("いいえ",)))

    def test_very_many_headings(self):
        self.assertEqual(self.quick("## 見出しだけ\n" * 40_000), [])
        items = self.quick("## Q1. 題\n[Answer]: A\n# 上の見出し\n" * 20_000)
        self.assertEqual((len(items), items[0].id, items[-1].id), (20_000, "Q1", "Q1-20000"))

    def test_very_many_lettered_lines_in_one_question(self):
        (item,) = self.quick("## Q1. 題\n\n" + "A. はい\n" * 30_000 + "\n[Answer]: A\n")
        self.assertEqual(([option.key for option in item.options], item.selected), (["A"], ("A",)))
        (item,) = self.quick("## Q1. 題\n\n" + "A. はい\n" * 30_000 + "B. いいえ\n\n[Answer]: B\n")
        self.assertEqual(([option.key for option in item.options], item.selected), (["A", "B"], ("B",)))


if __name__ == "__main__":
    unittest.main()
