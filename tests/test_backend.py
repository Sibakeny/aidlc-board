"""Backend checks: start the real server on a free loopback port and call it."""
import importlib.util
import json
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))


def _load_server():
    spec = importlib.util.spec_from_file_location(
        "aidlc_board_server", ROOT / MANIFEST["backend"]["entryPoint"]
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class BackendTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server_module = _load_server()
        cls.httpd = cls.server_module.Server(("127.0.0.1", 0), cls.server_module.Handler)
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=5)

    def _get(self, path):
        url = f"http://127.0.0.1:{self.port}{path}"
        try:
            with urllib.request.urlopen(url, timeout=5) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as error:
            with error:
                return error.code, json.loads(error.read())

    def test_health_check_path_answers_ok(self):
        status, body = self._get(MANIFEST["backend"]["healthCheck"])
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "ok")

    def test_status_reports_the_manifest_version(self):
        status, body = self._get(f"/api/apps/{MANIFEST['name']}/status")
        self.assertEqual(status, 200)
        self.assertEqual(body["version"], MANIFEST["version"])

    def test_unknown_path_is_404(self):
        status, body = self._get("/no-such-path")
        self.assertEqual(status, 404)
        self.assertIn("error", body)


if __name__ == "__main__":
    unittest.main()
