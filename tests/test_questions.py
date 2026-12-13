"""S1: read an AI-DLC question file, and write back without disturbing it."""
import sys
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
        self.assertEqual((q1.selected, q1.note), ("C", ""))
        self.assertTrue(q1.answered)

    def test_answer_with_a_note_keeps_both_parts(self):
        q2 = by_id()["Q2"]
        self.assertEqual(q2.selected, "D")
        self.assertEqual(q2.note, "（おすすめ: A。その日は止める）")

    def test_question_without_a_tag(self):
        self.assertIsNone(by_id()["Q3"].tag)

    def test_blank_answer_is_unanswered(self):
        q3 = by_id()["Q3"]
        self.assertEqual(q3.answer, "")
        self.assertIsNone(q3.selected)
        self.assertFalse(q3.answered)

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
        self.assertEqual(confirmation.selected, "Looks correct")

    def test_section_with_other_markers_is_a_read_only_record(self):
        record = by_id()["section-6"]
        self.assertEqual(record.kind, questions.RECORD)
        self.assertEqual(record.options, ())
        self.assertEqual(record.answer, "Plan approval off")

    def test_free_text_answer_selects_nothing(self):
        text = questions.set_answer(FIXTURE, "Q1", "夜に送る")
        q1 = by_id(text)["Q1"]
        self.assertEqual((q1.selected, q1.note), (None, "夜に送る"))

    def test_to_dict_is_plain_data(self):
        data = by_id()["Q1"].to_dict()
        self.assertEqual(data["options"][0], {"key": "A", "text": "朝にまとめて送る"})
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
        self.assertEqual(by_id("".join(after))["Q3"].selected, "A")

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


if __name__ == "__main__":
    unittest.main()
