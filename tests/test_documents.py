"""Finding and reading the documents of a piece of AI-DLC work."""
import contextlib
import os
import signal
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tests"))

import records  # noqa: E402
from project import DOCUMENTS, NOT_DOCUMENTS, OLDER_RECORD, QUESTIONS, RECORD, REQUIREMENTS, STAGE, STATE, UNIT_QUESTIONS, SampleProject  # noqa: E402

SAMPLE_STATE = STATE.read_text(encoding="utf-8")


def listed(project, *work):
    return records.documents(str(project.path), *work)["documents"]


def places(project, *work):
    """Each listed document as phase / unit / stage / folder / name, with its kind."""
    return [("/".join((file["phase"], file["unit"], file["stage"], file["folder"], file["name"])), file["kind"]) for file in listed(project, *work)]


def paths(project, *work):
    return [file["path"] for file in listed(project, *work)]


@contextlib.contextmanager
def no_longer_than(seconds: int):
    """Fails the test when the work inside waits longer, as it would on a pipe nobody writes to."""

    def late(_signal, _frame):
        raise AssertionError(f"still waiting after {seconds} s")

    before = signal.signal(signal.SIGALRM, late)
    signal.alarm(seconds)
    try:
        yield
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, before)


class ListTest(unittest.TestCase):
    def test_lists_the_documents_of_the_work_in_hand_in_the_order_the_work_goes(self):
        with SampleProject() as project:
            before = project.snapshot()
            answer = records.documents(str(project.path))
            self.assertEqual(project.snapshot(), before)  # reading changes nothing
        self.assertEqual((answer["space"], answer["intent"], answer["cut"]), ("default", "261201-sample", False))
        self.assertEqual(
            answer["records"],
            [
                {"space": "default", "intent": "261201-sample", "active": True, "title": "社内の備品を予約できる小さな Web アプリ"},
                {"space": "default", "intent": "261105-older", "active": False, "title": "古い作業"},
            ],
        )
        # Phase by phase as the state file lists them; in a phase unit by unit, then what belongs to no unit;
        # in a unit stage by stage; in a stage the documents, then reviews, questions, the diary.
        self.assertEqual(
            [("/".join((file["phase"], file["unit"], file["stage"], file["folder"], file["name"])), file["kind"]) for file in answer["documents"]],
            [
                ("ideation//intent-capture//intent-statement", "document"),
                ("ideation//intent-capture//memory", "memory"),
                ("ideation//feasibility//constraint-register", "document"),
                ("inception//requirements-analysis//requirements", "document"),
                ("inception//requirements-analysis/reviews/review-01", "review"),
                ("inception//requirements-analysis//requirements-analysis-questions", "questions"),
                ("construction/u1-booking/functional-design//functional-spec", "document"),
                ("construction/u1-booking/code-generation//code-summary", "document"),
                ("construction/u2-admin/functional-design//functional-spec", "document"),
                ("construction//build-and-test//test-results", "document"),
            ],
        )
        self.assertEqual(sorted(file["path"] for file in answer["documents"]), sorted([*DOCUMENTS, QUESTIONS]))

    def test_each_document_has_its_path_title_and_size(self):
        with SampleProject() as project:
            files = {file["path"]: file for file in listed(project)}
        self.assertEqual(
            files[REQUIREMENTS],
            {
                "path": REQUIREMENTS, "phase": "inception", "unit": "", "stage": "requirements-analysis", "folder": "", "name": "requirements",
                "kind": "document", "title": "要件", "bytes": len(DOCUMENTS[REQUIREMENTS].encode("utf-8")),
            },
        )
        titles = {f"{file['unit']}/{file['name']}".lstrip("/"): file["title"] for file in files.values()}
        self.assertEqual(titles["intent-statement"], "やりたいこと")
        self.assertEqual(titles["constraint-register"], "")  # a document without a heading has no title
        self.assertEqual(titles["u1-booking/functional-spec"], "予約の機能")  # not the line in the code block
        self.assertEqual(titles["u2-admin/functional-spec"], "管理の機能")
        self.assertEqual(titles["review-01"], "レビュー 1")  # without the closing marks

    def test_another_piece_of_work_is_listed_when_it_is_named(self):
        with SampleProject() as project:
            answer = records.documents(str(project.path), "default", "261105-older")
            self.assertEqual((answer["space"], answer["intent"]), ("default", "261105-older"))
            self.assertEqual([file["path"] for file in answer["documents"]], [UNIT_QUESTIONS])
            self.assertEqual(places(project, "default", "261105-older"), [("construction/u1-first/functional-design//functional-design-questions", "questions")])
            self.assertEqual(len(answer["records"]), 2)
            for work in (("default", "no-such-work"), ("no-such-space", "261201-sample"), ("default", ""), ("", ""), ("default", "../261201-sample"), ("default", None), (None, "261201-sample")):
                with self.subTest(work=work), self.assertRaises(records.NotFound):
                    records.documents(str(project.path), *work)

    def test_without_a_cursor_the_newest_work_is_listed(self):
        with SampleProject() as project:
            (project.records / "spaces" / "default" / "intents" / "active-intent").write_text("261105-older\n", encoding="utf-8")
            self.assertEqual(records.documents(str(project.path))["intent"], "261105-older")  # the one AI-DLC is on
            (project.records / "spaces" / "default" / "intents" / "active-intent").unlink()
            answer = records.documents(str(project.path))
            self.assertEqual((answer["intent"], [record["active"] for record in answer["records"]]), ("261201-sample", [False, False]))

    def test_a_project_without_work_has_no_documents(self):
        with SampleProject() as project:
            for record in (RECORD, OLDER_RECORD):
                (project.records / record / "aidlc-state.md").unlink()  # a folder without a state file is not a piece of work
            self.assertEqual(records.documents(str(project.path)), {"space": "", "intent": "", "records": [], "documents": [], "cut": False})
            with self.assertRaises(records.NotFound):
                records.documents(str(project.path), "default", "261201-sample")
            with self.assertRaises(records.NotFound):
                records.documents(str(project.path.parent))  # no aidlc folder at all

    def test_only_markdown_files_under_the_works_phases_are_documents(self):
        with SampleProject() as project:
            self.assertFalse(set(paths(project)) & set(NOT_DOCUMENTS))
            record = project.records / RECORD
            outside = project.path.parent / "outside-docs"
            outside.mkdir()
            (outside / "leak.md").write_text("# Outside\n", encoding="utf-8")
            (record / "ideation" / "intent-capture" / "link.md").symlink_to(outside / "leak.md")  # a file that is a link out
            (record / "ideation" / "linked").symlink_to(outside, target_is_directory=True)  # a folder that is a link out
            (record / "ideation" / "intent-capture" / "folder.md").mkdir()  # a folder by a document's name
            (record / "ideation" / "intent-capture" / "UPPER.MD").write_text("# Upper\n", encoding="utf-8")
            (record / "aidlc-state.md.md").write_text("# Beside the state file\n", encoding="utf-8")
            (record / "extras" / "stage").mkdir(parents=True)
            (record / "extras" / "stage" / "note.md").write_text("# Not a phase of this work\n", encoding="utf-8")
            self.assertEqual(sorted(paths(project)), sorted([*DOCUMENTS, QUESTIONS]))

            (record / "inception").rename(record / "inception-moved")
            (record / "inception").symlink_to(outside, target_is_directory=True)  # a phase folder that is a link out
            self.assertEqual([path for path in paths(project) if "/inception/" in path], [])
            (record / "inception").unlink()
            (record / "inception").symlink_to(record / "audit", target_is_directory=True)  # and one that leads to a folder that is no phase
            self.assertEqual([path for path in paths(project) if "/inception/" in path], [])

    def test_a_link_inside_the_aidlc_folder_is_listed_by_the_path_that_leads_to_it(self):
        with SampleProject() as project:
            record = project.records / RECORD
            (record / "ideation" / "intent-capture" / "also.md").symlink_to(project.records / REQUIREMENTS)
            path = f"{RECORD}/ideation/intent-capture/also.md"
            self.assertIn(path, paths(project))
            self.assertEqual(records.document(str(project.path), path)["text"], DOCUMENTS[REQUIREMENTS])

            # A link by a document's name to a file that is no document is neither listed nor read.
            (record / "ideation" / "intent-capture" / "text.md").symlink_to(project.records / RECORD / "ideation" / "intent-capture" / "notes.txt")
            path = f"{RECORD}/ideation/intent-capture/text.md"
            self.assertNotIn(path, paths(project))
            with self.assertRaises(records.BadRequest):
                records.document(str(project.path), path)

            # A folder that is a link is not walked, wherever it leads: one that leads back up would have no end.
            (record / "ideation" / "audit-link").symlink_to(record / "audit", target_is_directory=True)
            (record / "ideation" / "intent-capture" / "round").symlink_to(record / "ideation", target_is_directory=True)
            self.assertEqual([path for path in paths(project) if "/audit-link/" in path or "/round/" in path], [])

    def test_the_stage_is_the_first_folder_with_a_stages_name(self):
        with SampleProject() as project:
            record = project.records / RECORD
            for relative in (
                "inception/overview.md",  # right under the phase
                "inception/notes/meeting.md",  # a folder that is no stage
                "construction/u1-booking/extras/reading.md",  # a unit's folder that is no stage
                "construction/u1-booking/functional-design/reviews/round-2/review-03.md",
                "construction/u1-booking/functional-design/code-generation/odd.md",  # a stage's name inside a stage
                "construction/reviews/review-09.md",  # reviews of no stage
                "construction/u1-booking/functional-design/drafts/reviews/review-04.md",  # reviews further down are another folder's
            ):
                (record / relative).parent.mkdir(parents=True, exist_ok=True)
                (record / relative).write_text("text\n", encoding="utf-8")
            found = dict(places(project))
            self.assertEqual(found["inception////overview"], "document")
            self.assertEqual(found["inception///notes/meeting"], "document")
            self.assertEqual(found["construction///u1-booking/extras/reading"], "document")
            self.assertEqual(found["construction/u1-booking/functional-design/reviews/round-2/review-03"], "review")
            self.assertEqual(found["construction/u1-booking/functional-design/code-generation/odd"], "document")
            self.assertEqual(found["construction///reviews/review-09"], "review")
            self.assertEqual(found["construction/u1-booking/functional-design/drafts/reviews/review-04"], "document")
            # What has no stage comes after the stages of its unit.
            inception = [place for place, _ in places(project) if place.startswith("inception/")]
            self.assertEqual(inception[-2:], ["inception////overview", "inception///notes/meeting"])

    def test_the_phases_and_stages_are_the_ones_the_state_file_names(self):
        with SampleProject() as project:
            record = project.records / RECORD
            state = record / "aidlc-state.md"
            (record / "rollout" / "canary-watch").mkdir(parents=True)
            (record / "rollout" / "canary-watch" / "plan.md").write_text("# Canary\n", encoding="utf-8")
            self.assertNotIn(f"{RECORD}/rollout/canary-watch/plan.md", paths(project))
            state.write_text(SAMPLE_STATE + "\n", encoding="utf-8")
            text = SAMPLE_STATE.replace("## Current Status", "### ROLLOUT PHASE\n- [ ] canary-watch — EXECUTE\n\n## Current Status")
            state.write_text(text, encoding="utf-8")
            self.assertEqual(dict(places(project))["rollout//canary-watch//plan"], "document")
            self.assertEqual(paths(project)[-1], f"{RECORD}/rollout/canary-watch/plan.md")  # after the phases named before it

            # A phase name that could not be a folder of the work is not followed.
            for name in ("..", "../../../..", ".aidlc-engine", "a/b", "audit\x00", ""):
                with self.subTest(phase=name):
                    state.write_text(SAMPLE_STATE.replace("### OPERATION PHASE", f"### {name} PHASE"), encoding="utf-8")
                    self.assertEqual(sorted(paths(project)), sorted([*DOCUMENTS, QUESTIONS]))

    def test_files_deeper_than_the_folders_ai_dlc_makes_are_not_listed(self):
        with SampleProject() as project:
            deep = project.records / RECORD / "ideation"
            for depth in range(1, records.MAX_DOCUMENT_FOLDERS + 2):
                deep = deep / f"f{depth}"
                deep.mkdir()
                (deep / "note.md").write_text("text\n", encoding="utf-8")
            deepest = [path.count("/") for path in paths(project) if path.endswith("/note.md")]
            # <record> is 4 parts; then the phase and the folders under it, MAX_DOCUMENT_FOLDERS in all; then the file.
            self.assertEqual(max(deepest), 3 + records.MAX_DOCUMENT_FOLDERS + 1)
            self.assertEqual(len(deepest), records.MAX_DOCUMENT_FOLDERS - 1)
            for path in paths(project):
                records.document(str(project.path), path)  # every listed path can be read
            too_deep = f"{RECORD}/ideation/" + "/".join(f"f{depth}" for depth in range(1, records.MAX_DOCUMENT_FOLDERS + 1)) + "/note.md"
            self.assertTrue((project.records / too_deep).is_file())
            with self.assertRaises(records.NotFound):
                records.document(str(project.path), too_deep)  # what the list leaves out, the reader does not read

    def test_a_long_list_is_cut_and_says_so(self):
        with SampleProject() as project, mock.patch.object(records, "MAX_FILES", 4):
            answer = records.documents(str(project.path))
            self.assertEqual((len(answer["documents"]), answer["cut"]), (4, True))
            self.assertEqual({file["phase"] for file in answer["documents"]}, {"ideation", "inception"})  # the first ones, in the work's order
        with SampleProject() as project, mock.patch.object(records, "MAX_FILES", len(DOCUMENTS) + 1):
            answer = records.documents(str(project.path))
            self.assertEqual((len(answer["documents"]), answer["cut"]), (len(DOCUMENTS) + 1, False))  # exactly as many as there are


class TitleTest(unittest.TestCase):
    def test_the_title_is_the_first_top_heading(self):
        for text, title in (
            ("# 題\n本文\n", "題"),
            ("\n\n#   空白つき   \n", "空白つき"),
            ("前書き\n\n# 後から来る題\n# 二つ目\n", "後から来る題"),
            ("# 閉じる印 ##\n", "閉じる印"),
            ("# C# の話\n", "C# の話"),
            ("# 題\r\n本文\r\n", "題"),
            ("## 二段目だけ\n", ""),
            ("#題ではない\n", ""),
            ("#\n", ""),
            ("    # 字下げは題ではない\n", ""),
            ("```\n# コード\n```\n", ""),
            ("~~~text\n# コード\n```\n# まだコード\n~~~\n# 題\n", "題"),
            ("````\n```\n# まだコード\n````\n# 題\n", "題"),
            ("```python\n# コード\n```python\n# まだコード\n```\n# 題\n", "題"),  # a fence with a word after it closes nothing
            ("```\n# コード\n~~~\n# まだコード\n", ""),  # nor do the other marks
            ("```a`b```\n# 一行のコードは囲みではない\n", "一行のコードは囲みではない"),
            ("   # 少しの字下げ\n", "少しの字下げ"),
            ("\ufeff# 印のあとの題\n", "印のあとの題"),
            ("", ""),
            ("# 閉じる印 ###   \n", "閉じる印"),
            ("# 題#\n", "題#"),  # a mark that no space sets off is of the words
            ("# 題 # #\n", "題 #"),  # only the last run closes
            ("# ###\n", "###"),  # marks alone are the words
            ("# \n# 空の題の次\n", "空の題の次"),
            ("#\t題ではない\n", ""),  # a space follows the mark, not a tab
            ("# 題\t \n", "題\t"),  # only spaces come off
            ("# " + " " * 1500 + "長い空白のあと" + " " * 1500 + "#" + " " * 900 + "\n", "長い空白のあと"),
        ):
            with self.subTest(text=text):
                self.assertEqual(records._title(text.encode("utf-8")), title)

    def test_only_the_start_of_the_file_is_searched(self):
        filler = "x" * 50 + "\n"
        near = filler * 10 + "# 近い題\n"
        far = filler * (records.TITLE_BYTES // len(filler) + 1) + "# 遠い題\n"
        self.assertEqual(records._title(near.encode("utf-8")), "近い題")
        self.assertEqual(records._title(far.encode("utf-8")), "")
        cut = ("y" * (records.TITLE_BYTES - 10) + "\n# 切れる題のつづきは見えない\n").encode("utf-8")
        self.assertEqual(records._title(cut), "")  # a heading the cut runs through is not shown in part
        plain = ("y" * (records.TITLE_BYTES - 10) + "\n# A heading the cut runs through\n").encode("utf-8")
        self.assertEqual(records._title(plain), "")  # nor when the cut falls between two letters
        whole = ("y" * (records.TITLE_BYTES - 10) + "\n# 題").encode("utf-8")[: records.TITLE_BYTES]
        self.assertEqual(records._title(whole), whole.decode("utf-8").split("# ")[1])  # the file ends there: the line is whole

    def test_a_long_title_is_cut_and_one_that_is_not_text_is_left_out(self):
        self.assertEqual(records._title(("# " + "長" * 500 + "\n").encode("utf-8")), "長" * records.MAX_TITLE_LENGTH)
        self.assertEqual(records._title(b"# caf\xe9\n"), "")
        self.assertEqual(records._title(b"\xff\xfe\n# after bytes that are not text\n"), "after bytes that are not text")


class ReadTest(unittest.TestCase):
    def test_reads_one_document(self):
        with SampleProject() as project:
            before = project.snapshot()
            read = records.document(str(project.path), REQUIREMENTS)
            self.assertEqual(project.snapshot(), before)
        self.assertEqual(
            read,
            {
                "path": REQUIREMENTS, "space": "default", "intent": "261201-sample", "phase": "inception", "unit": "", "stage": "requirements-analysis",
                "folder": "", "name": "requirements", "kind": "document", "title": "要件", "text": DOCUMENTS[REQUIREMENTS],
            },
        )

    def test_a_mark_at_the_head_of_the_file_is_not_part_of_the_text(self):
        with SampleProject() as project:
            (project.records / RECORD / "ideation" / "intent-capture" / "marked.md").write_bytes("\ufeff# 印つき\n本文\n".encode("utf-8"))
            read = records.document(str(project.path), f"{RECORD}/ideation/intent-capture/marked.md")
            self.assertEqual((read["title"], read["text"]), ("印つき", "# 印つき\n本文\n"))

    def test_every_listed_document_can_be_read_and_sits_where_the_list_says(self):
        with SampleProject() as project:
            for work in ((), ("default", "261105-older")):
                for file in listed(project, *work):
                    with self.subTest(path=file["path"]):
                        read = records.document(str(project.path), file["path"])
                        self.assertEqual({name: read[name] for name in ("path", "phase", "unit", "stage", "folder", "name", "kind", "title")}, {name: file[name] for name in file if name != "bytes"})
                        self.assertEqual(len(read["text"].encode("utf-8")), file["bytes"])

    def test_a_path_that_points_outside_is_400(self):
        with SampleProject() as project:
            outside = project.path.parent / "outside.md"
            outside.write_text("# Outside\n", encoding="utf-8")
            (project.records / RECORD / "ideation" / "intent-capture" / "link.md").symlink_to(outside)
            (project.records / RECORD / "ideation" / "linked").symlink_to(project.path.parent, target_is_directory=True)
            for path in (
                "../outside.md",
                f"{RECORD}/../../../../../outside.md",
                f"{RECORD}/ideation/../ideation/intent-capture/intent-statement.md",
                str(outside),
                "/etc/hosts.md",
                f"/{REQUIREMENTS}",
                REQUIREMENTS.replace("/", "\\"),
                f"C:{REQUIREMENTS}",
                f"{RECORD}//ideation/intent-capture/intent-statement.md",
                f"{RECORD}/./ideation/intent-capture/intent-statement.md",
                f"{RECORD}/ideation/intent-capture/link.md",  # a link out of the aidlc folder
                f"{RECORD}/ideation/linked/outside.md",
                f"{REQUIREMENTS}\x00",
                "",
            ):
                with self.subTest(path=path), self.assertRaises(records.BadRequest):
                    records.document(str(project.path), path)
            for path in (None, 7, ["x.md"]):
                with self.subTest(path=path), self.assertRaises(records.BadRequest):
                    records.document(str(project.path), path)

    def test_only_documents_of_a_piece_of_work_are_read(self):
        with SampleProject() as project:
            copy = project.records / "backup" / "default" / "intents" / "261201-sample" / "ideation" / "intent-capture"
            copy.mkdir(parents=True)
            (copy / "intent-statement.md").write_text("# A copy\n", encoding="utf-8")
            for path in (
                f"{RECORD}/ideation/intent-capture/notes.txt",  # not Markdown
                f"{RECORD}/ideation/intent-capture/intent-statement",
                f"{RECORD}/aidlc-state.md",  # the state file is not under a phase
                "spaces/default/memory/org.md",  # not in a piece of work
                "active-space.md",
                f"{RECORD}/ideation/.hidden/secret.md",
                f"{RECORD}/ideation/intent-capture/.draft.md",
                f".aidlc-sessions/x/intents/y/ideation/a.md",
                f"spaces/default/records/261201-sample/ideation/intent-capture/intent-statement.md",
                f"backup/default/intents/261201-sample/ideation/intent-capture/intent-statement.md",  # a copy kept beside the spaces
            ):
                with self.subTest(path=path), self.assertRaises(records.BadRequest):
                    records.document(str(project.path), path)
            for path in (
                f"{RECORD}/audit/machine-1.md",  # there, and Markdown, but not under a phase of the work
                f"{RECORD}/verification/phase-check-inception.md",
                f"{RECORD}/ideation/intent-capture/no-such-file.md",
                f"{RECORD}/ideation/intent-capture.md",
                "spaces/default/intents/no-such-work/ideation/intent-capture/intent-statement.md",
                "spaces/other/intents/261201-sample/ideation/intent-capture/intent-statement.md",
            ):
                with self.subTest(path=path), self.assertRaises(records.NotFound):
                    records.document(str(project.path), path)

    def test_a_file_that_is_no_text_or_too_large_is_refused(self):
        with SampleProject() as project:
            stage = project.records / RECORD / "ideation" / "intent-capture"
            (stage / "bytes.md").write_bytes(b"\xff\xfe\x00")
            (stage / "large.md").write_bytes(b"x" * (records.MAX_FILE_BYTES + 1))
            (stage / "just.md").write_bytes(b"x" * records.MAX_FILE_BYTES)
            (stage / "folder.md").mkdir()
            for name in ("bytes.md", "large.md"):
                with self.subTest(name=name), self.assertRaises(records.BadRequest):
                    records.document(str(project.path), f"{RECORD}/ideation/intent-capture/{name}")
            with self.assertRaises(records.NotFound):
                records.document(str(project.path), f"{RECORD}/ideation/intent-capture/folder.md")
            self.assertEqual(len(records.document(str(project.path), f"{RECORD}/ideation/intent-capture/just.md")["text"]), records.MAX_FILE_BYTES)
            # The list still names them, with their size: the reader says why one cannot be shown.
            sizes = {file["name"]: file["bytes"] for file in listed(project)}
            self.assertEqual((sizes["large"], sizes["bytes"]), (records.MAX_FILE_BYTES + 1, 3))
            self.assertNotIn("folder", sizes)

    def test_the_project_must_be_a_folder_with_an_aidlc_folder(self):
        with SampleProject() as project:
            with self.assertRaises(records.BadRequest):
                records.document("relative/project", REQUIREMENTS)
            with self.assertRaises(records.NotFound):
                records.document(str(project.path.parent), REQUIREMENTS)
            with self.assertRaises(records.NotFound):
                records.document(str(project.path / "missing"), REQUIREMENTS)

    @unittest.skipUnless(hasattr(os, "mkfifo"), "needs named pipes")
    def test_a_file_that_is_not_a_plain_file_is_not_opened(self):
        with SampleProject() as project:
            pipe = project.records / RECORD / "ideation" / "intent-capture" / "pipe.md"
            os.mkfifo(pipe)  # opening it would wait for a writer for ever
            with no_longer_than(5):
                self.assertNotIn(f"{RECORD}/ideation/intent-capture/pipe.md", paths(project))
            with no_longer_than(5), self.assertRaises(records.NotFound):
                records.document(str(project.path), f"{RECORD}/ideation/intent-capture/pipe.md")


if __name__ == "__main__":
    unittest.main()
