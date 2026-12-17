"""Backend for aidlc-board, a Kiro Crew app.

Kiro Crew starts this from the manifest's backend section and reaches it through
its own proxy: a page asks for `/apps/aidlc-board/api/<path>` and the gateway
forwards it here as `/api/<path>`, signed.

    GET  /health                    for Kiro Crew's health check; no signature
    GET  /api/status                the app and its version
    GET  /api/questions             ?project=<folder>: the project's question files
    GET  /api/questions/file        ?project=<folder>&path=<file>: one file's items
    POST /api/questions/answer      {project, path, version, id, selected, note}
    GET  /api/progress              ?project=<folder>: how far each piece of work has come
    GET  /api/approvals             ?project=<folder>: what the work in hand waits for a person to approve
    GET  /api/documents             ?project=<folder>[&space=<name>&intent=<record>]: one piece of work's documents
    GET  /api/documents/file        ?project=<folder>&path=<file>: one document's text
    GET  /api/setup                 ?project=<folder>: how AI-DLC is set up there
    POST /api/setup/choices         {project, scope?, preset?}: record the default scope, the model preset
    GET  /api/setup/plan            ?project=<folder>&harness=<name>: what setting AI-DLC up would write
    POST /api/setup/install         {project, harness}: set AI-DLC up, as the plan just shown says

Every `/api/` request must carry the gateway's signature. Answering a question
and anything that runs the `aidlc` tool also need the person's own dashboard
session: an agent or another app cannot do either through this backend.
"""
from __future__ import annotations

import json
import os
import sys
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))

import aidlc_cli  # noqa: E402
import proxy_auth  # noqa: E402
import records  # noqa: E402

APP_NAME = os.environ.get("KIROCREW_APP_NAME", "aidlc-board")
VERSION = json.loads((Path(__file__).resolve().parent.parent / "app.json").read_text(encoding="utf-8"))["version"]
MAX_BODY_BYTES = 64 * 1024
MAX_SELECTED = 30
ROUTES = {
    "/api/status": "GET",
    "/api/questions": "GET",
    "/api/questions/file": "GET",
    "/api/questions/answer": "POST",
    "/api/progress": "GET",
    "/api/approvals": "GET",
    "/api/documents": "GET",
    "/api/documents/file": "GET",
    "/api/setup": "GET",
    "/api/setup/choices": "POST",
    "/api/setup/plan": "GET",
    "/api/setup/install": "POST",
}


class Refused(Exception):
    """The answer to send instead of doing what was asked."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


class Handler(BaseHTTPRequestHandler):
    server_version = "aidlc-board"
    timeout = 30

    def do_GET(self):
        self._answer("GET")

    def do_POST(self):
        self._answer("POST")

    def _answer(self, method: str) -> None:
        try:
            self._json(200, self._handle(method))
        except Refused as refused:
            self._json(refused.status, {"error": refused.code, "message": refused.message})
        except records.BadRequest as error:
            self._json(400, {"error": "bad_request", "message": str(error)})
        except records.NotFound as error:
            self._json(404, {"error": "not_found", "message": str(error)})
        except records.Conflict as error:
            self._json(409, {"error": "conflict", "message": str(error)})
        except aidlc_cli.NotSetUp as error:
            self._json(409, {"error": "not_set_up", "message": str(error)})
        except aidlc_cli.Busy as error:
            self._json(409, {"error": "busy", "message": str(error)})
        except aidlc_cli.Stopped as error:
            self._json(409, {"error": error.code, "message": str(error)})
        except OSError as error:
            self._json(500, {"error": "file_error", "message": error.strerror or "the file could not be read or written"})
        except Exception:  # anything unforeseen still gets an answer, never a dropped connection
            traceback.print_exc()  # and leaves a trace where Kiro Crew keeps the backend's output
            self._json(500, {"error": "server_error", "message": "the backend could not answer this request"})

    def _handle(self, method: str) -> dict:
        url = urlsplit(self.path)
        if url.path == "/health":
            return {"status": "ok", "app": APP_NAME}
        if not url.path.startswith("/api/"):
            raise Refused(404, "not_found", "not found")
        body = self._body()
        gateway: proxy_auth.Gateway = self.server.gateway
        if not gateway.forwarded(method, self.path, body, self.headers):
            raise Refused(401, "not_from_gateway", "this backend answers only requests Kiro Crew forwards")
        if url.path not in ROUTES:
            raise Refused(404, "not_found", "not found")
        if ROUTES[url.path] != method:
            raise Refused(405, "method_not_allowed", "method not allowed")
        query = parse_qs(url.query, keep_blank_values=True)

        def person_only() -> None:
            if gateway.caller(method, self.path, body, self.headers) != proxy_auth.OWNER_SESSION:
                raise Refused(403, "person_only", "only the person at the dashboard can do this")

        if url.path == "/api/status":
            return {"app": APP_NAME, "version": VERSION}
        if url.path == "/api/questions":
            project = _one(query, "project")
            return {"project": project, "files": records.question_files(project)}
        if url.path == "/api/questions/file":
            return records.question_file(_one(query, "project"), _one(query, "path"))
        if url.path == "/api/questions/answer":
            person_only()
            return records.answer(**_answer_request(body))
        if url.path == "/api/progress":
            project = _one(query, "project")
            return {"project": project, "records": records.progress_records(project)}
        if url.path == "/api/approvals":
            project = _one(query, "project")
            return {"project": project, **records.approvals(project)}
        if url.path == "/api/documents":
            project = _one(query, "project")
            if "space" in query or "intent" in query:  # a piece of work is named by both, or by neither
                return {"project": project, **records.documents(project, _one(query, "space"), _one(query, "intent"))}
            return {"project": project, **records.documents(project)}
        if url.path == "/api/documents/file":
            return records.document(_one(query, "project"), _one(query, "path"))
        if url.path == "/api/setup":
            person_only()  # this runs the aidlc tool
            return self.server.cli.state(_one(query, "project"))
        if url.path == "/api/setup/choices":
            person_only()  # this makes the aidlc tool change the project
            project, choices = _choices_request(body)
            return self.server.cli.choose(project, choices)
        if url.path == "/api/setup/plan":
            person_only()  # this runs the aidlc tool
            return self.server.cli.plan(_one(query, "project"), _one(query, "harness"))
        if url.path == "/api/setup/install":
            person_only()  # this makes the aidlc tool write into the project
            project, named = _choices_request(body)
            if set(named) != {"harness"}:
                raise Refused(400, "bad_request", "name the project and the harness, and nothing else")
            return self.server.cli.install(project, named["harness"])
        raise Refused(404, "not_found", "not found")

    def _body(self) -> bytes:
        length = self.headers.get("Content-Length")
        if length is None:
            return b""
        if not (length.isascii() and length.isdigit()):
            raise Refused(400, "bad_request", "bad Content-Length")
        if int(length) > MAX_BODY_BYTES:
            raise Refused(413, "too_large", "the request is too large")
        return self.rfile.read(int(length))

    def _json(self, status: int, data: dict) -> None:
        # Text read from a JSON file may hold half a character, which UTF-8 cannot carry: it is sent as `?`, and the rest of the answer still goes out.
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8", "replace")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *args):
        pass


def _one(query: dict[str, list[str]], name: str) -> str:
    values = query.get(name, [])
    if len(values) != 1:
        raise Refused(400, "bad_request", f"give one {name}")
    return values[0]


def _answer_request(body: bytes) -> dict:
    """The fields of an answer request, each in the one shape it may have."""
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError):  # nested deeper than this Python follows: not read either
        raise Refused(400, "bad_request", "the request is not JSON") from None
    if not isinstance(data, dict):
        raise Refused(400, "bad_request", "the request is not a JSON object")
    selected = data.get("selected", [])
    note = data.get("note", "")
    texts = {name: data.get(name) for name in ("project", "path", "version", "id")}
    if not all(isinstance(value, str) and value for value in texts.values()) or not isinstance(note, str):
        raise Refused(400, "bad_request", "project, path, version and id are text; note is text")
    if not isinstance(selected, list) or len(selected) > MAX_SELECTED or not all(isinstance(key, str) for key in selected):
        raise Refused(400, "bad_request", "selected is a short list of option keys")
    return {
        "project": texts["project"],
        "relative": texts["path"],
        "version": texts["version"],
        "item_id": texts["id"],
        "selected": selected,
        "note": note,
    }


def _choices_request(body: bytes) -> tuple[str, dict]:
    """The project and the choices of a request. Whether a value is on its list is aidlc_cli's to say."""
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError):  # nested deeper than this Python follows: not read either
        raise Refused(400, "bad_request", "the request is not JSON") from None
    if not isinstance(data, dict) or not isinstance(data.get("project"), str) or not data["project"]:
        raise Refused(400, "bad_request", "the request is a JSON object with the project as text")
    return data["project"], {name: value for name, value in data.items() if name != "project"}


class Server(ThreadingHTTPServer):
    """The listener, with the address-reuse flag bound to the platform.

    ``HTTPServer`` hardcodes ``allow_reuse_address = 1``. On POSIX that only
    waives TIME_WAIT, but on Windows ``SO_REUSEADDR`` also lets a socket bind a
    port that already has a LIVE listener, so a second copy of this backend
    would start successfully and the two would split incoming requests.
    Kiro Crew decides a port collision happened by seeing the child die on its
    initial bind, so that bind has to be allowed to fail.
    """

    allow_reuse_address = not sys.platform.startswith("win")
    daemon_threads = True

    def __init__(self, address, handler=Handler, *, secret: str = "", clock=time.time, cli: aidlc_cli.Cli | None = None):
        super().__init__(address, handler)
        # Without a secret nothing can be signed, so every /api/ request is refused.
        self.gateway = proxy_auth.Gateway(secret, clock)
        self.cli = cli or aidlc_cli.Cli()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 9100))
    print(f"{APP_NAME} backend on port {port}")
    Server(("127.0.0.1", port), secret=os.environ.get("KIROCREW_PROXY_SECRET", "")).serve_forever()
