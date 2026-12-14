"""Finding, reading and answering question files inside one project."""
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tests"))

import records  # noqa: E402
from project import QUESTIONS, SAMPLE, UNIT_QUESTIONS, SampleProject  # noqa: E402


class ListTest(unittest.TestCase):
    def test_lists_question_files_newest_work_first_with_counts(self):
        with SampleProject() as project:
            files = records.question_files(str(project.path))
        self.assertEqual([file["path"] for file in files], [QUESTIONS, UNIT_QUESTIONS])
        self.assertEqual(
            files[0],
            {
                "path": QUESTIONS, "space": "default", "intent": "261201-sample", "phase": "inception",
                "unit": "", "stage": "requirements-analysis", "total": 4, "unanswered": 1,
            },
        )
        self.assertEqual((files[1]["phase"], files[1]["unit"], files[1]["stage"]), ("construction", "u1-first", "functional-design"))

    def test_a_project_needs_an_absolute_path_and_an_aidlc_folder(self):
        with SampleProject() as project:
            for bad in ["", "relative/path", "project\x00"]:
                with self.subTest(project=bad), self.assertRaises(records.BadRequest):
                    records.question_files(bad)
            with self.assertRaises(records.NotFound):
                records.question_files(str(project.path.parent))
            with self.assertRaises(records.NotFound):
                records.question_files(str(project.path / "missing"))

    def test_hidden_files_and_odd_folder_names_do_not_break_the_list(self):
        with SampleProject() as project:
            (project.records / "spaces" / ".draft-questions.md").write_bytes(SAMPLE.read_bytes())
            odd = project.records / "spaces" / "default" / "intents" / "²²²²²²-digits-that-are-not-ascii" / "x-questions.md"
            odd.parent.mkdir(parents=True)
            odd.write_bytes(SAMPLE.read_bytes())
            files = records.question_files(str(project.path))
        paths = [file["path"] for file in files]
        self.assertNotIn("spaces/.draft-questions.md", paths)
        self.assertEqual(paths[:2], [QUESTIONS, UNIT_QUESTIONS])  # dated work first
        self.assertTrue(paths[2].endswith("/x-questions.md"))

    def test_a_link_that_leaves_the_folder_is_not_listed(self):
        with SampleProject() as project:
            link = project.records / "spaces" / "linked-questions.md"
            os.symlink(project.outside, link)
            paths = [file["path"] for file in records.question_files(str(project.path))]
            self.assertNotIn("spaces/linked-questions.md", paths)
            with self.assertRaises(records.BadRequest):
                records.question_file(str(project.path), "spaces/linked-questions.md")


class ReadTest(unittest.TestCase):
    def test_reads_one_file_with_its_version_and_items(self):
        with SampleProject() as project:
            view = records.question_file(str(project.path), QUESTIONS)
        self.assertEqual([item["id"] for item in view["items"]], ["Q1", "Q2", "Q3", "section-5", "section-6"])
        self.assertEqual((view["total"], view["unanswered"]), (4, 1))
        self.assertRegex(view["version"], r"^[0-9a-f]{64}$")
        self.assertEqual(view["items"][0]["selected"], ("C",))

    def test_paths_that_leave_the_aidlc_folder_are_refused(self):
        bad_paths = [
            "../outside-questions.md",
            "../../outside-questions.md",
            "spaces/../../outside-questions.md",
            QUESTIONS.replace("/inception/", "/ideation/../inception/"),  # it would lead to a real question file
            "/etc/passwd-questions.md",
            "spaces//x-questions.md",
            "./x-questions.md",
            "spaces\\x-questions.md",
            "C:x-questions.md",
            "x-questions.md\x00",
            "",
        ]
        with SampleProject() as project:
            for path in bad_paths:
                with self.subTest(path=path), self.assertRaises(records.BadRequest):
                    records.question_file(str(project.path), path)

    def test_only_question_files_are_read(self):
        with SampleProject() as project:
            stage = QUESTIONS.rsplit("/", 1)[0]
            with self.assertRaises(records.BadRequest):
                records.question_file(str(project.path), f"{stage}/requirements.md")
            with self.assertRaises(records.NotFound):
                records.question_file(str(project.path), f"{stage}/none-questions.md")
            with self.assertRaises(records.NotFound):
                (project.records / "folder-questions.md").mkdir()
                records.question_file(str(project.path), "folder-questions.md")

    def test_a_file_that_is_not_utf8_is_refused(self):
        with SampleProject() as project:
            project.file().write_bytes(b"## Q1. t\n\n[Answer]: \xff\n")
            with self.assertRaises(records.BadRequest):
                records.question_file(str(project.path), QUESTIONS)


class AnswerTest(unittest.TestCase):
    def test_answering_changes_only_that_answer_line(self):
        with SampleProject() as project:
            before = project.snapshot()
            version = records.question_file(str(project.path), QUESTIONS)["version"]
            view = records.answer(str(project.path), QUESTIONS, version, "Q3", ["B"], "")
            after = project.snapshot()
        changed = [name for name in before if before[name] != after[name]]
        self.assertEqual(changed, [f"project/aidlc/{QUESTIONS}"])
        self.assertEqual(sorted(before), sorted(after))  # no file added or left behind
        old, new = (data[changed[0]].splitlines(keepends=True) for data in (before, after))
        self.assertEqual(len(old), len(new))
        self.assertEqual([(a, b) for a, b in zip(old, new) if a != b], [(b"[Answer]:\n", b"[Answer]: B\n")])
        self.assertEqual((view["unanswered"], view["items"][2]["selected"]), (0, ("B",)))
        self.assertNotEqual(view["version"], version)

    def test_the_same_answer_writes_nothing(self):
        with SampleProject() as project:
            before = project.file().stat().st_mtime_ns
            version = records.question_file(str(project.path), QUESTIONS)["version"]
            view = records.answer(str(project.path), QUESTIONS, version, "Q1", ["C"], "")
            self.assertEqual(view["version"], version)
            self.assertEqual(project.file().stat().st_mtime_ns, before)

    def test_a_file_that_changed_since_it_was_read_is_not_written(self):
        with SampleProject() as project:
            version = records.question_file(str(project.path), QUESTIONS)["version"]
            project.file().write_bytes(SAMPLE.read_bytes() + b"\n## Q4. new\n\n[Answer]:\n")
            before = project.snapshot()
            with self.assertRaises(records.Conflict):
                records.answer(str(project.path), QUESTIONS, version, "Q3", ["B"], "")
            self.assertEqual(project.snapshot(), before)

    def test_refused_answers_write_nothing(self):
        cases = [
            ("Q99", ["A"], "", records.NotFound),
            ("section-6", [], "Approve", records.Conflict),  # a record AI-DLC wrote
            ("Q1", ["Z"], "", records.BadRequest),
            ("Q1", ["A", "B"], "", records.BadRequest),
            ("Q1", ["A"], "two\nlines", records.BadRequest),
            ("section-5", ["Looks correct"], "and a note", records.BadRequest),
        ]
        with SampleProject() as project:
            before = project.snapshot()
            version = records.question_file(str(project.path), QUESTIONS)["version"]
            for item_id, selected, note, error in cases:
                with self.subTest(item=item_id, selected=selected), self.assertRaises(error):
                    records.answer(str(project.path), QUESTIONS, version, item_id, selected, note)
            with self.assertRaises(records.BadRequest):
                records.answer(str(project.path), "../outside-questions.md", version, "Q3", ["B"], "")
            self.assertEqual(project.snapshot(), before)

    def test_a_leftover_temporary_file_does_not_stop_a_save(self):
        with SampleProject() as project:
            leftover = project.file().with_name(f".{project.file().name}.{os.getpid()}.tmp")
            leftover.write_bytes(b"left by an earlier run")
            version = records.question_file(str(project.path), QUESTIONS)["version"]
            view = records.answer(str(project.path), QUESTIONS, version, "Q3", ["A"], "")
            self.assertEqual(view["unanswered"], 0)
            self.assertEqual(leftover.read_bytes(), b"left by an earlier run")  # not ours to remove

    def test_the_file_keeps_its_permissions(self):
        with SampleProject() as project:
            os.chmod(project.file(), 0o640)
            version = records.question_file(str(project.path), QUESTIONS)["version"]
            records.answer(str(project.path), QUESTIONS, version, "Q3", ["A"], "")
            self.assertEqual(project.file().stat().st_mode & 0o777, 0o640)


if __name__ == "__main__":
    unittest.main()
