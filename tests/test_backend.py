"""Backend checks: start the real server on a free loopback port and call it."""
import contextlib
import importlib.util
import io
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))
MANIFEST = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))

from fake_aidlc import APPLY, calls_made, changing, choosing_aidlc, fake_aidlc, installing_aidlc, plan_token, recorded, unhurried  # noqa: E402
from project import DOCUMENTS, PLAN_CHOICES, PLAN_QUESTION, QUESTIONS, RECORD, REQUIREMENTS, SampleProject, plan_ask  # noqa: E402
from deep_json import DEEP, TooDeep  # noqa: E402
from signing import SECRET, gateway_headers  # noqa: E402


def _load_server():
    spec = importlib.util.spec_from_file_location(
        "aidlc_board_server", ROOT / MANIFEST["backend"]["entryPoint"]
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class BackendCase(unittest.TestCase):
    secret = SECRET
    tool_state = "chosen"  # which recorded state the stand-in `aidlc` answers with; None for no tool

    @classmethod
    def setUpClass(cls):
        cls.server_module = _load_server()
        cls.enterClassContext(unhurried(cls.server_module.aidlc_cli))
        tools = tempfile.TemporaryDirectory(prefix="aidlc-board-test-")
        cls.addClassCleanup(tools.cleanup)
        folder = Path(tools.name).resolve()
        program, cls.tool_calls = fake_aidlc(folder, cls.tool_state) if cls.tool_state else (str(folder / "no-aidlc"), folder / "none")
        cls.httpd = cls.server_module.Server(("127.0.0.1", 0), secret=cls.secret, cli=cls.server_module.aidlc_cli.Cli(program))
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=5)

    def call(self, method, target, data=None, *, kind="owner-session", sign=True, headers=None):
        """Send one request the way the gateway forwards it; return (status, JSON)."""
        body = b"" if data is None else (data if isinstance(data, bytes) else json.dumps(data).encode("utf-8"))
        sent = dict(gateway_headers(method, target, body, kind=kind) if sign else {})
        sent.update(headers or {})
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{target}", data=body if method == "POST" else None, method=method, headers=sent
        )
        try:
            # As long as Kiro Crew waits for an answer. A request that runs the stand-in takes seconds on a busy machine.
            with urllib.request.urlopen(request, timeout=self.server_module.aidlc_cli.GATEWAY_SECONDS) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as error:
            with error:
                return error.code, json.loads(error.read())


class BasicsTest(BackendCase):
    def test_listens_on_loopback_only(self):
        self.assertEqual(self.httpd.server_address[0], "127.0.0.1")

    def test_health_check_path_answers_ok_without_a_signature(self):
        status, body = self.call("GET", MANIFEST["backend"]["healthCheck"], sign=False)
        self.assertEqual((status, body["status"]), (200, "ok"))

    def test_status_reports_the_manifest_version(self):
        status, body = self.call("GET", "/api/status")
        self.assertEqual((status, body["version"]), (200, MANIFEST["version"]))

    def test_unknown_paths_are_404(self):
        self.assertEqual(self.call("GET", "/no-such-path", sign=False)[0], 404)
        status, body = self.call("GET", "/api/no-such-path")
        self.assertEqual((status, body["error"]), (404, "not_found"))

    def test_the_wrong_method_is_405(self):
        self.assertEqual(self.call("POST", "/api/questions", {})[0], 405)
        self.assertEqual(self.call("GET", "/api/questions/answer")[0], 405)
        self.assertEqual(self.call("POST", "/api/setup", {})[0], 405)
        self.assertEqual(self.call("GET", "/api/setup/choices")[0], 405)
        self.assertEqual(self.call("POST", "/api/setup/plan", {})[0], 405)
        self.assertEqual(self.call("POST", "/api/progress", {})[0], 405)
        self.assertEqual(self.call("POST", "/api/approvals", {})[0], 405)
        self.assertEqual(self.call("GET", "/api/setup/install")[0], 405)


class DeepJsonTest(BackendCase):
    """A body nested deeper than this Python follows is refused as a bad request: it is not answered with a 500."""

    POSTS = ("/api/questions/answer", "/api/setup/choices", "/api/setup/install")

    def test_a_deep_body_is_400_whatever_this_python_makes_of_it(self):
        self.assertLess(len(DEEP), self.server_module.MAX_BODY_BYTES)  # it is read, not turned away for its size
        for target in self.POSTS:
            with self.subTest(target=target):
                status, body = self.call("POST", target, DEEP.encode("utf-8"))
                self.assertEqual((status, body["error"]), (400, "bad_request"))

    def test_json_this_python_cannot_follow_is_not_json(self):
        with mock.patch.object(self.server_module, "json", TooDeep):
            for read in (self.server_module._answer_request, self.server_module._choices_request):
                with self.subTest(read=read.__name__):
                    with self.assertRaises(self.server_module.Refused) as refused:
                        read(b"[]")
                    self.assertEqual((refused.exception.status, refused.exception.code), (400, "bad_request"))


class GatewayOnlyTest(BackendCase):
    def test_api_requests_without_the_gateways_signature_are_refused(self):
        with SampleProject() as project:
            target = f"/api/questions?project={quote(str(project.path))}"
            status, body = self.call("GET", target, sign=False)
            self.assertEqual((status, body["error"]), (401, "not_from_gateway"))
            other = gateway_headers("GET", target, b"", secret="another-secret")
            self.assertEqual(self.call("GET", target, sign=False, headers=other)[0], 401)
            self.assertEqual(self.call("GET", "/api/status", sign=False)[0], 401)

    def test_a_signed_request_cannot_be_sent_twice(self):
        headers = gateway_headers("GET", "/api/status", b"")
        self.assertEqual(self.call("GET", "/api/status", sign=False, headers=headers)[0], 200)
        self.assertEqual(self.call("GET", "/api/status", sign=False, headers=headers)[0], 401)

    def test_a_content_length_that_is_not_a_plain_number_is_400(self):
        import http.client

        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            connection.putrequest("POST", "/api/questions/answer")
            connection.putheader("Content-Length", "\u00b2")  # "²" counts as a digit, and int() refuses it
            connection.endheaders()
            response = connection.getresponse()
            self.assertEqual(response.status, 400)
            response.read()
        finally:
            connection.close()

    def test_an_unforeseen_error_still_gets_an_answer(self):
        original = self.server_module.records.question_files
        self.server_module.records.question_files = lambda project: 1 / 0
        try:
            with contextlib.redirect_stderr(io.StringIO()) as written:
                status, body = self.call("GET", "/api/questions?project=/anywhere")
        finally:
            self.server_module.records.question_files = original
        self.assertEqual((status, body["error"]), (500, "server_error"))
        self.assertNotIn("ZeroDivisionError", json.dumps(body))  # the caller is not told what broke
        self.assertIn("ZeroDivisionError", written.getvalue())  # the backend's own output is

    def test_a_request_that_is_too_large_is_refused(self):
        big = b"x" * (self.server_module.MAX_BODY_BYTES + 1)
        self.assertEqual(self.call("POST", "/api/questions/answer", big)[0], 413)


class NoSecretTest(BackendCase):
    secret = ""

    def test_without_a_secret_every_api_request_is_refused(self):
        self.assertEqual(self.call("GET", "/api/status", sign=False)[0], 401)
        unsigned = gateway_headers("GET", "/api/status", b"", secret="")
        self.assertEqual(self.call("GET", "/api/status", sign=False, headers=unsigned)[0], 401)
        self.assertEqual(self.call("GET", "/health", sign=False)[0], 200)


class QuestionsTest(BackendCase):
    def files(self, project):
        return self.call("GET", f"/api/questions?project={quote(str(project.path))}")

    def file(self, project, path=QUESTIONS):
        return self.call("GET", f"/api/questions/file?project={quote(str(project.path))}&path={quote(path)}")

    def answer(self, project, version, item, selected, note="", **options):
        data = {"project": str(project.path), "path": QUESTIONS, "version": version, "id": item, "selected": selected, "note": note}
        return self.call("POST", "/api/questions/answer", data, **options)

    def test_lists_the_projects_question_files(self):
        with SampleProject() as project:
            status, body = self.files(project)
        self.assertEqual(status, 200)
        self.assertEqual(body["files"][0]["path"], QUESTIONS)
        self.assertEqual((body["files"][0]["total"], body["files"][0]["unanswered"]), (4, 1))

    def test_reads_one_file(self):
        with SampleProject() as project:
            status, body = self.file(project)
        self.assertEqual(status, 200)
        first = body["items"][0]
        self.assertEqual((first["id"], first["tag"], first["selected"], first["lettered"]), ("Q1", "プロダクト", ["C"], True))
        self.assertEqual([option["key"] for option in first["options"]], ["A", "B", "C", "X"])

    def test_answering_one_question_changes_only_its_answer_line(self):
        with SampleProject() as project:
            before = project.snapshot()
            version = self.file(project)[1]["version"]
            status, body = self.answer(project, version, "Q3", ["X"], "別の形にしたい")
            after = project.snapshot()
        self.assertEqual(status, 200)
        changed = [name for name in before if before[name] != after[name]]
        self.assertEqual(changed, [f"project/aidlc/{QUESTIONS}"])
        self.assertEqual(sorted(before), sorted(after))
        old, new = (data[changed[0]].decode("utf-8").splitlines(keepends=True) for data in (before, after))
        self.assertEqual([(a, b) for a, b in zip(old, new) if a != b], [("[Answer]:\n", "[Answer]: X. 別の形にしたい\n")])
        self.assertEqual((body["unanswered"], body["items"][2]["selected"], body["items"][2]["note"]), (0, ["X"], "別の形にしたい"))

    def test_only_the_person_at_the_dashboard_can_answer(self):
        with SampleProject() as project:
            before = project.snapshot()
            version = self.file(project)[1]["version"]
            for kind in ("agent-tool", "app-token", "none", None):
                with self.subTest(caller=kind):
                    status, body = self.answer(project, version, "Q3", ["B"], kind=kind)
                    self.assertEqual((status, body["error"]), (403, "person_only"))
            self.assertEqual(project.snapshot(), before)
            self.assertEqual(self.file(project, QUESTIONS)[0], 200)  # reading needs no person
            self.assertEqual(self.call("GET", f"/api/questions?project={quote(str(project.path))}", kind="agent-tool")[0], 200)

    def test_paths_outside_the_projects_aidlc_folder_are_400(self):
        with SampleProject() as project:
            before = project.snapshot()
            for path in ["../outside-questions.md", "/etc/hosts", str(project.outside), "spaces/../../outside-questions.md"]:
                with self.subTest(path=path):
                    self.assertEqual(self.file(project, path)[0], 400)
            data = {"project": str(project.path), "path": "../outside-questions.md", "version": "0" * 64, "id": "Q3", "selected": ["B"]}
            self.assertEqual(self.call("POST", "/api/questions/answer", data)[0], 400)
            self.assertEqual(self.call("GET", "/api/questions?project=relative")[0], 400)
            self.assertEqual(self.call("GET", "/api/questions")[0], 400)
            self.assertEqual(project.snapshot(), before)

    def test_refusals_have_their_own_status_and_write_nothing(self):
        with SampleProject() as project:
            before = project.snapshot()
            version = self.file(project)[1]["version"]
            self.assertEqual(self.answer(project, "0" * 64, "Q3", ["B"])[0], 409)  # not the version that was read
            self.assertEqual(self.answer(project, version, "Q99", ["B"])[0], 404)
            self.assertEqual(self.answer(project, version, "section-6", [], "Approve")[0], 409)
            self.assertEqual(self.answer(project, version, "Q3", ["B"], "two\nlines")[0], 400)
            self.assertEqual(self.answer(project, version, "Q3", "B")[0], 400)  # selected must be a list
            self.assertEqual(self.call("POST", "/api/questions/answer", b"not json")[0], 400)
            self.assertEqual(self.call("POST", "/api/questions/answer", [1])[0], 400)
            self.assertEqual(self.file(project, QUESTIONS.replace("requirements-analysis-questions", "none-questions"))[0], 404)
            self.assertEqual(self.files(SimpleProject(project.path / "missing"))[0], 404)
            self.assertEqual(project.snapshot(), before)


class ProgressTest(BackendCase):
    def progress(self, project, **options):
        return self.call("GET", f"/api/progress?project={quote(str(project))}", **options)

    def test_lists_how_far_each_piece_of_work_has_come(self):
        with SampleProject() as project:
            before = project.snapshot()
            status, body = self.progress(project.path)
            self.assertEqual(project.snapshot(), before)
        self.assertEqual((status, body["project"]), (200, str(project.path)))
        self.assertEqual([(record["intent"], record["active"]) for record in body["records"]], [("261201-sample", True), ("261105-older", False)])
        newest = body["records"][0]
        self.assertEqual((newest["scope"], newest["counts"], newest["current"]["stage"]), ("mvp", {"planned": 18, "completed": 4}, "requirements-analysis"))
        waiting = [stage["name"] for stage in newest["stages"] if stage["state"] == "awaiting-approval"]
        self.assertEqual(waiting, ["requirements-analysis"])
        self.assertEqual(len([stage for stage in newest["stages"] if stage["plan"] == "skip"]), 11)

    def test_reading_needs_the_gateway_but_not_the_person(self):
        with SampleProject() as project:
            for kind in ("owner-session", "agent-tool", "app-token"):
                with self.subTest(caller=kind):
                    self.assertEqual(self.progress(project.path, kind=kind)[0], 200)  # it only reads files, as the question list does
            self.assertEqual(self.progress(project.path, sign=False)[0], 401)

    def test_runs_no_tool(self):
        with SampleProject() as project:
            before = len(calls_made(self.tool_calls))
            self.assertEqual(self.progress(project.path)[0], 200)
            self.assertEqual(len(calls_made(self.tool_calls)), before)

    def test_the_project_must_be_a_folder_with_an_aidlc_folder(self):
        with SampleProject() as project:
            self.assertEqual(self.progress("relative/path")[0], 400)
            self.assertEqual(self.call("GET", "/api/progress")[0], 400)
            self.assertEqual(self.progress(project.path / "missing")[0], 404)
            status, body = self.progress(project.path.parent)
            self.assertEqual((status, body["error"]), (404, "not_found"))  # a folder without AI-DLC's records


class ApprovalsTest(BackendCase):
    def approvals(self, project, **options):
        return self.call("GET", f"/api/approvals?project={quote(str(project))}", **options)

    def test_lists_what_the_work_in_hand_waits_for(self):
        with SampleProject() as project:
            project.ask_about_the_plan()
            before = project.snapshot()
            status, body = self.approvals(project.path)
            self.assertEqual(project.snapshot(), before)
        self.assertEqual((status, body["project"]), (200, str(project.path)))
        self.assertEqual(body["work"], {"space": "default", "intent": "261201-sample", "title": "社内の備品を予約できる小さな Web アプリ"})
        gate, plan = body["approvals"]
        self.assertEqual(gate, {"kind": "gate", "phase": "inception", "stage": "requirements-analysis", "unit": "", "together": []})
        self.assertEqual((plan["kind"], plan["stage"], plan["question"], plan["choices"], plan["units"]), ("plan", "code-generation", PLAN_QUESTION, PLAN_CHOICES, ["u1-booking"]))
        self.assertEqual(set(body), {"project", "work", "way", "approvals"})

    def test_half_a_character_in_a_json_file_does_not_take_the_answer_away(self):
        with SampleProject() as project:
            project.ask_about_the_plan(ask=json.dumps(plan_ask(question="\ud800 half")))
            status, body = self.approvals(project.path)
        self.assertEqual((status, body["approvals"][1]["question"]), (200, "? half"))

    def test_reading_needs_the_gateway_but_not_the_person(self):
        with SampleProject() as project:
            for kind in ("owner-session", "agent-tool", "app-token"):
                with self.subTest(caller=kind):
                    self.assertEqual(self.approvals(project.path, kind=kind)[0], 200)  # it only reads files, as the progress does
            self.assertEqual(self.approvals(project.path, sign=False)[0], 401)

    def test_runs_no_tool(self):
        with SampleProject() as project:
            before = len(calls_made(self.tool_calls))
            self.assertEqual(self.approvals(project.path)[0], 200)
            self.assertEqual(len(calls_made(self.tool_calls)), before)

    def test_the_project_must_be_a_folder_with_an_aidlc_folder(self):
        with SampleProject() as project:
            self.assertEqual(self.approvals("relative/path")[0], 400)
            self.assertEqual(self.call("GET", "/api/approvals")[0], 400)
            status, body = self.approvals(project.path.parent)
            self.assertEqual((status, body["error"]), (404, "not_found"))  # a folder without AI-DLC's records


class DocumentsTest(BackendCase):
    def documents(self, project, work="", **options):
        return self.call("GET", f"/api/documents?project={quote(str(project))}{work}", **options)

    def document(self, project, path, **options):
        return self.call("GET", f"/api/documents/file?project={quote(str(project))}&path={quote(path, safe='')}", **options)

    def test_lists_the_documents_of_the_work_in_hand(self):
        with SampleProject() as project:
            before = project.snapshot()
            status, body = self.documents(project.path)
            self.assertEqual(project.snapshot(), before)
        self.assertEqual((status, body["project"], body["space"], body["intent"], body["cut"]), (200, str(project.path), "default", "261201-sample", False))
        self.assertEqual([(record["intent"], record["active"]) for record in body["records"]], [("261201-sample", True), ("261105-older", False)])
        self.assertEqual(sorted(file["path"] for file in body["documents"]), sorted([*DOCUMENTS, QUESTIONS]))
        self.assertEqual(body["documents"][0]["title"], "やりたいこと")

    def test_lists_the_documents_of_a_named_piece_of_work(self):
        with SampleProject() as project:
            status, body = self.documents(project.path, "&space=default&intent=261105-older")
            self.assertEqual((status, body["intent"], [file["kind"] for file in body["documents"]]), (200, "261105-older", ["questions"]))
            self.assertEqual(self.documents(project.path, "&space=default&intent=no-such-work")[0], 404)
            # A piece of work is named by its space and its folder, both, once each.
            for work in ("&space=default", "&intent=261105-older", "&space=default&space=default&intent=261105-older", "&space=default&intent=a&intent=b"):
                with self.subTest(work=work):
                    self.assertEqual(self.documents(project.path, work)[0], 400)

    def test_reads_one_document(self):
        with SampleProject() as project:
            before = project.snapshot()
            status, body = self.document(project.path, REQUIREMENTS)
            self.assertEqual(project.snapshot(), before)
        self.assertEqual((status, body["path"], body["title"], body["stage"], body["text"]), (200, REQUIREMENTS, "要件", "requirements-analysis", DOCUMENTS[REQUIREMENTS]))

    def test_paths_outside_the_project_are_400(self):
        with SampleProject() as project:
            outside = project.path.parent / "outside.md"
            outside.write_text("# Outside\n", encoding="utf-8")
            for path in ("../outside.md", f"{RECORD}/../../../../../outside.md", str(outside), "/etc/passwd", "/etc/hosts.md", f"{RECORD}/ideation/intent-capture/notes.txt"):
                with self.subTest(path=path):
                    status, body = self.document(project.path, path)
                    self.assertEqual((status, body["error"]), (400, "bad_request"))
                    self.assertNotIn("Outside", json.dumps(body))
            self.assertEqual(self.call("GET", f"/api/documents/file?project={quote(str(project.path))}")[0], 400)
            self.assertEqual(self.document("relative/project", REQUIREMENTS)[0], 400)

    def test_what_is_not_a_document_of_the_work_is_404(self):
        with SampleProject() as project:
            for path in (f"{RECORD}/audit/machine-1.md", f"{RECORD}/ideation/intent-capture/gone.md", "spaces/default/intents/no-such-work/ideation/a/b.md"):
                with self.subTest(path=path):
                    status, body = self.document(project.path, path)
                    self.assertEqual((status, body["error"]), (404, "not_found"))
            self.assertEqual(self.documents(project.path.parent)[0], 404)  # a folder without AI-DLC's records
            self.assertEqual(self.document(project.path / "missing", REQUIREMENTS)[0], 404)

    def test_reading_needs_the_gateway_but_not_the_person(self):
        with SampleProject() as project:
            for kind in ("owner-session", "agent-tool", "app-token"):
                with self.subTest(caller=kind):  # they only read files, as the question list does
                    self.assertEqual(self.documents(project.path, kind=kind)[0], 200)
                    self.assertEqual(self.document(project.path, REQUIREMENTS, kind=kind)[0], 200)
            self.assertEqual(self.documents(project.path, sign=False)[0], 401)
            self.assertEqual(self.document(project.path, REQUIREMENTS, sign=False)[0], 401)

    def test_runs_no_tool_and_takes_no_post(self):
        with SampleProject() as project:
            before = len(calls_made(self.tool_calls))
            self.assertEqual(self.documents(project.path)[0], 200)
            self.assertEqual(self.document(project.path, REQUIREMENTS)[0], 200)
            self.assertEqual(len(calls_made(self.tool_calls)), before)
            self.assertEqual(self.call("POST", "/api/documents", {"project": str(project.path)})[0], 405)
            self.assertEqual(self.call("POST", "/api/documents/file", {"project": str(project.path), "path": REQUIREMENTS})[0], 405)


class SimpleProject:
    def __init__(self, path):
        self.path = path


class SetupTest(BackendCase):
    def setup(self, project, **options):
        return self.call("GET", f"/api/setup?project={quote(str(project))}", **options)

    def test_reports_how_the_project_is_set_up(self):
        with SampleProject() as project:
            status, body = self.setup(project.path)
        self.assertEqual(status, 200)
        self.assertEqual((body["installed"], body["harness"], body["cli"]), (True, "claude", {"found": True, "version": "2.11.3"}))
        self.assertEqual((body["scope"], body["models"]["preset"]), ({"value": "poc", "source": "project"}, "minimal"))
        self.assertEqual(body["problems"], [])

    def test_only_the_person_at_the_dashboard_makes_the_tool_run(self):
        with SampleProject() as project:
            before = len(calls_made(self.tool_calls))
            for kind in ("agent-tool", "app-token", "none", None):
                with self.subTest(caller=kind):
                    status, body = self.setup(project.path, kind=kind)
                    self.assertEqual((status, body["error"]), (403, "person_only"))
            self.assertEqual(self.setup(project.path, sign=False)[0], 401)
            self.assertEqual(len(calls_made(self.tool_calls)), before)  # nothing was run

    def test_the_project_must_be_a_folder_that_is_there(self):
        with SampleProject() as project:
            before = len(calls_made(self.tool_calls))
            self.assertEqual(self.setup("relative/path")[0], 400)
            self.assertEqual(self.call("GET", "/api/setup")[0], 400)
            self.assertEqual(self.setup(project.path / "missing")[0], 404)
            self.assertEqual(len(calls_made(self.tool_calls)), before)

    def test_the_request_never_reaches_the_tools_arguments(self):
        with SampleProject() as project:
            odd = project.path / "a; rm -rf $(x) --yes"
            odd.mkdir()
            before = len(calls_made(self.tool_calls))
            self.assertEqual(self.setup(odd)[0], 200)
            made = calls_made(self.tool_calls)[before:]
        self.assertEqual(
            sorted(call["argv"] for call in made),
            [["config", "flags", "--show", "--json"], ["config", "models", "--show", "--json"], ["version", "--json"]],
        )
        self.assertEqual({call["cwd"] for call in made}, {str(odd)})


class ChoicesTest(BackendCase):
    """Recording the default scope and the model preset. The stand-in starts right after setup."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        tools = tempfile.TemporaryDirectory(prefix="aidlc-board-test-")
        cls.addClassCleanup(tools.cleanup)
        program, cls.tool_calls = choosing_aidlc(Path(tools.name).resolve())
        cls.httpd.cli = cls.server_module.aidlc_cli.Cli(program)

    def choose(self, data, **options):
        return self.call("POST", "/api/setup/choices", data, **options)

    def test_records_the_choices_and_reports_the_state_after(self):
        with SampleProject() as project:
            before = len(changing(self.tool_calls))
            status, body = self.choose({"project": str(project.path), "scope": "poc", "preset": "minimal"})
            made = changing(self.tool_calls)[before:]
        self.assertEqual(status, 200)
        self.assertEqual([(result["setting"], result["value"], result["ok"]) for result in body["results"]], [("scope", "poc", True), ("preset", "minimal", True)])
        self.assertEqual((body["state"]["scope"]["value"], body["state"]["models"]["preset"]), ("poc", "minimal"))
        self.assertEqual(
            made,
            [
                ["config", "flags", "--default-scope", "poc", "--project", "--yes", "--json"],
                ["config", "models", "--preset", "minimal", "--project", "--yes", "--json"],
            ],
        )

    def test_only_the_person_at_the_dashboard_changes_the_settings(self):
        with SampleProject() as project:
            before = len(calls_made(self.tool_calls))
            request = {"project": str(project.path), "scope": "poc"}
            for kind in ("agent-tool", "app-token", "none", None):
                with self.subTest(caller=kind):
                    status, body = self.choose(request, kind=kind)
                    self.assertEqual((status, body["error"]), (403, "person_only"))
            self.assertEqual(self.choose(request, sign=False)[0], 401)
            self.assertEqual(len(calls_made(self.tool_calls)), before)  # nothing was run

    def test_values_that_are_not_listed_are_400_and_nothing_runs(self):
        with SampleProject() as project:
            before = len(calls_made(self.tool_calls))
            path = str(project.path)
            requests = [
                {"project": path, "scope": "poc; touch pwned"},
                {"project": path, "scope": "nonesuch"},
                {"project": path, "preset": "poc"},
                {"project": path, "scope": ["poc"]},
                {"project": path, "scope": "poc", "bypass": "AIDLC_SKIP_HUMAN_PRESENCE_GUARD"},
                {"project": path},
                {"project": path, "scope": None},
                {"project": path, "scope": "poc", "bypass": None},
                {"project": path, "scope": "poc", "preset": None},
                {"scope": "poc"},
                {"project": 7, "scope": "poc"},
                ["poc"],
                b"not json",
            ]
            for request in requests:
                with self.subTest(request=request):
                    status, body = self.choose(request)
                    self.assertEqual((status, body["error"]), (400, "bad_request"))
            self.assertEqual(self.choose({"project": "relative", "scope": "poc"})[0], 400)
            self.assertEqual(self.choose({"project": path + "/missing", "scope": "poc"})[0], 404)
            self.assertEqual(len(calls_made(self.tool_calls)), before)

    def test_a_change_in_progress_makes_the_next_one_409(self):
        with SampleProject() as project, self.httpd.cli._changing, mock.patch.object(self.server_module.aidlc_cli, "CHANGE_WAIT_SECONDS", 0.2):
            before = len(calls_made(self.tool_calls))
            status, body = self.choose({"project": str(project.path), "scope": "poc"})
            self.assertEqual((status, body["error"]), (409, "busy"))
            self.assertEqual(len(calls_made(self.tool_calls)), before)

    def test_free_text_in_a_request_reaches_no_command(self):
        wish = "a booking app; $(touch pwned) --bypass AIDLC_SKIP_HUMAN_PRESENCE_GUARD"
        with SampleProject() as project:
            path = str(project.path)
            before = len(calls_made(self.tool_calls))
            self.assertEqual(self.call("GET", f"/api/setup?project={quote(path)}&wish={quote(wish)}")[0], 200)
            for extra in ("wish", "message", "description", "intent"):
                with self.subTest(field=extra):
                    status, body = self.choose({"project": path, "scope": "poc", extra: wish})
                    self.assertEqual((status, body["error"]), (400, "bad_request"))
            made = calls_made(self.tool_calls)[before:]
        self.assertTrue(made)  # the state was read
        for call in made:
            self.assertNotIn("booking", json.dumps(call["argv"]) + call["stdin"])
            self.assertIn(call["argv"], [["version", "--json"], ["config", "flags", "--show", "--json"], ["config", "models", "--show", "--json"]])

    def test_the_tools_refusal_comes_back_as_a_result(self):
        with SampleProject() as project:
            status, body = self.choose({"project": str(project.path), "scope": "workshop"})
        self.assertEqual(status, 200)
        self.assertEqual((body["results"][0]["ok"], body["results"][0]["value"]), (False, "workshop"))
        self.assertIn("installed scopes", body["results"][0]["message"])


class InstallTest(BackendCase):
    """Setting AI-DLC up from the page. Each test has its own stand-in, in a folder without AI-DLC."""

    def setUp(self):
        tools = tempfile.TemporaryDirectory(prefix="aidlc-board-test-")
        self.addCleanup(tools.cleanup)
        self.tools = Path(tools.name).resolve()
        self.addCleanup(setattr, self.httpd, "cli", self.httpd.cli)
        self.project = str(self.enterContext(SampleProject()).path)
        self.stand_in()
        self.dry_run = ["config", "--harness", "claude", "--dry-run", "--yes", "--json"]
        self.apply = ["config", "--harness", "claude", "--plan-token", plan_token(), "--yes", "--json"]

    def stand_in(self, state="absent", home=None, **changes):
        program, self.tool_calls = installing_aidlc(self.tools, state, **changes)
        self.httpd.cli = self.server_module.aidlc_cli.Cli(program, home=home or self.tools / "home")

    def plan(self, harness="claude", project=None, **options):
        return self.call("GET", f"/api/setup/plan?project={quote(project or self.project)}&harness={quote(harness)}", **options)

    def install(self, data=None, **options):
        return self.call("POST", "/api/setup/install", {"project": self.project, "harness": "claude"} if data is None else data, **options)

    def test_shows_the_plan_then_sets_up_as_planned(self):
        status, plan = self.plan()
        self.assertEqual(status, 200)
        self.assertEqual((plan["harness"], plan["ready"], plan["counts"]["create"], plan["conflicts"]), ("claude", True, 360, []))
        self.assertEqual(plan["places"], [".claude", ".gitignore", "aidlc"])
        self.assertEqual(changing(self.tool_calls), [self.dry_run])  # nothing is written yet

        status, body = self.install()
        self.assertEqual(status, 200)
        self.assertEqual((body["result"]["harness"], body["result"]["ok"]), ("claude", True))
        self.assertEqual((body["state"]["installed"], body["state"]["harness"]), (True, "claude"))
        self.assertEqual(changing(self.tool_calls), [self.dry_run, self.apply])
        self.assertEqual({call["cwd"] for call in calls_made(self.tool_calls)}, {self.project})

    def test_the_state_lists_the_harnesses_the_page_may_offer(self):
        status, body = self.call("GET", f"/api/setup?project={quote(self.project)}")
        self.assertEqual((status, body["installed"]), (200, False))
        self.assertEqual(body["harnesses"], ["claude", "codex", "copilot", "cursor", "kiro", "kiro-ide", "opencode"])

    def test_only_the_person_at_the_dashboard_plans_or_sets_up(self):
        self.assertEqual(self.plan()[0], 200)  # so a plan is there to apply
        before = len(calls_made(self.tool_calls))
        for kind in ("agent-tool", "app-token", "none", None):
            for ask in (self.plan, self.install):
                with self.subTest(caller=kind, ask=ask.__name__):
                    status, body = ask(kind=kind)
                    self.assertEqual((status, body["error"]), (403, "person_only"))
        self.assertEqual((self.plan(sign=False)[0], self.install(sign=False)[0]), (401, 401))
        self.assertEqual(len(calls_made(self.tool_calls)), before)  # nothing was run

    def test_a_harness_that_is_not_listed_is_400_and_nothing_runs(self):
        for harness in ("nonesuch", "", "claude; touch pwned", "claude --force", "--force", "Claude", " claude", "kiro-v2", "$(id)"):
            with self.subTest(harness=harness):
                status, body = self.plan(harness)
                self.assertEqual((status, body["error"]), (400, "bad_request"))
                status, body = self.install({"project": self.project, "harness": harness})
                self.assertEqual((status, body["error"]), (400, "bad_request"))
        self.assertEqual(calls_made(self.tool_calls), [])

    def test_a_request_of_another_shape_is_400_and_nothing_runs(self):
        token = plan_token()
        requests = [
            {"project": self.project},
            {"harness": "claude"},
            {"project": self.project, "harness": ["claude"]},
            {"project": self.project, "harness": None},
            {"project": self.project, "harness": 7},
            {"project": 7, "harness": "claude"},
            {"project": self.project, "harness": "claude", "force": True},
            {"project": self.project, "harness": "claude", "planToken": token},
            {"project": self.project, "harness": "claude", "token": token},
            {"project": self.project, "harness": "claude", "scope": "poc"},
            ["claude"],
            b"not json",
        ]
        for request in requests:
            with self.subTest(request=request):
                status, body = self.install(request)
                self.assertEqual((status, body["error"]), (400, "bad_request"))
        self.assertEqual(self.install({"project": "relative", "harness": "claude"})[0], 400)
        self.assertEqual(self.install({"project": self.project + "/missing", "harness": "claude"})[0], 404)
        target = "/api/setup/plan"
        self.assertEqual(self.call("GET", target)[0], 400)
        self.assertEqual(self.call("GET", f"{target}?project={quote(self.project)}")[0], 400)
        self.assertEqual(self.call("GET", f"{target}?harness=claude")[0], 400)
        self.assertEqual(self.call("GET", f"{target}?project={quote(self.project)}&harness=claude&harness=codex")[0], 400)
        self.assertEqual(self.plan(project="relative")[0], 400)
        self.assertEqual(self.plan(project=self.project + "/missing")[0], 404)
        self.assertEqual(calls_made(self.tool_calls), [])

    def test_the_token_is_the_tools_own_never_the_requests(self):
        forged = "sha256:" + "0" * 64
        target = f"/api/setup/plan?project={quote(self.project)}&harness=claude&planToken={quote(forged)}&token={quote(forged)}&force=1"
        self.assertEqual(self.call("GET", target)[0], 200)
        self.assertEqual(self.install({"project": self.project, "harness": "claude", "planToken": forged})[0], 400)
        self.assertEqual(self.install()[0], 200)
        made = changing(self.tool_calls)
        self.assertEqual(made, [self.dry_run, self.apply])
        self.assertNotIn(forged, json.dumps(calls_made(self.tool_calls)))

    def test_setting_up_without_a_plan_is_409(self):
        status, body = self.install()
        self.assertEqual((status, body["error"]), (409, "no_plan"))
        self.assertEqual(changing(self.tool_calls), [])

    def test_a_project_that_is_set_up_already_is_409(self):
        self.stand_in("fresh")
        for ask in (self.plan, self.install):
            with self.subTest(ask=ask.__name__):
                status, body = ask()
                self.assertEqual((status, body["error"]), (409, "already_set_up"))
        self.assertEqual(changing(self.tool_calls), [])

    def test_a_state_that_cannot_be_read_is_409(self):
        self.stand_in(**{"config flags --show --json": "x", "config models --show --json": None})
        for ask in (self.plan, self.install):
            with self.subTest(ask=ask.__name__):
                status, body = ask()
                self.assertEqual((status, body["error"]), (409, "state_unread"))
        self.assertEqual(changing(self.tool_calls), [])

    def test_the_home_folder_is_409_and_nothing_runs(self):
        self.stand_in(home=self.project)
        for ask in (self.plan, self.install):
            with self.subTest(ask=ask.__name__):
                status, body = ask()
                self.assertEqual((status, body["error"]), (409, "home_folder"))
        self.assertEqual(calls_made(self.tool_calls), [])

    def test_a_folder_inside_the_records_is_409_and_nothing_runs(self):
        inside = Path(self.project) / "aidlc" / "spaces"
        inside.mkdir(parents=True, exist_ok=True)
        with mock.patch.object(self, "project", str(inside)):
            for ask in (self.plan, self.install):
                with self.subTest(ask=ask.__name__):
                    status, body = ask()
                    self.assertEqual((status, body["error"]), (409, "inside_records"))
        self.assertEqual(calls_made(self.tool_calls), [])

    def test_a_change_in_progress_makes_setting_up_409(self):
        self.assertEqual(self.plan()[0], 200)
        with self.httpd.cli._changing, mock.patch.object(self.server_module.aidlc_cli, "CHANGE_WAIT_SECONDS", 0.2):
            status, body = self.install()
        self.assertEqual((status, body["error"]), (409, "busy"))
        self.assertEqual(changing(self.tool_calls), [self.dry_run])

    def test_a_plan_with_a_conflict_is_shown_and_cannot_be_applied(self):
        self.stand_in(**{"config --harness claude --dry-run --yes --json": recorded("plan-conflict.json")})
        status, plan = self.plan()
        self.assertEqual((status, plan["ok"], plan["ready"]), (200, False, False))
        self.assertEqual(plan["conflicts"], [".claude/agents/aidlc-developer-agent.md"])
        self.assertEqual(self.install()[1]["error"], "no_plan")
        self.assertEqual(changing(self.tool_calls), [self.dry_run])

    def test_the_tools_refusal_comes_back_as_a_result(self):
        self.stand_in(**{APPLY.format("claude", plan_token()): recorded("plan-changed.json")})
        self.assertEqual(self.plan()[0], 200)
        status, body = self.install()
        self.assertEqual((status, body["result"]["ok"], body["state"]["installed"]), (200, False, False))
        self.assertIn("config plan changed after approval", body["result"]["message"])


class NoToolTest(BackendCase):
    tool_state = None

    def test_a_machine_without_aidlc_reports_not_installed(self):
        with SampleProject() as project:
            status, body = self.call("GET", f"/api/setup?project={quote(str(project.path))}")
        self.assertEqual(status, 200)
        self.assertEqual((body["cli"]["found"], body["installed"]), (False, False))

    def test_a_choice_cannot_be_recorded_without_the_tool(self):
        with SampleProject() as project:
            status, body = self.call("POST", "/api/setup/choices", {"project": str(project.path), "scope": "poc"})
        self.assertEqual((status, body["error"]), (409, "not_set_up"))

    def test_ai_dlc_cannot_be_set_up_without_the_tool(self):
        with SampleProject() as project:
            path = str(project.path)
            status, body = self.call("GET", f"/api/setup/plan?project={quote(path)}&harness=claude")
            self.assertEqual((status, body["error"]), (409, "no_tool"))
            status, body = self.call("POST", "/api/setup/install", {"project": path, "harness": "claude"})
            self.assertEqual((status, body["error"]), (409, "no_tool"))


if __name__ == "__main__":
    unittest.main()
