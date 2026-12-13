"""The data the UI tests run on is exactly what the backend sends for the sample file.

Write the file again after a change to the backend's answers:

    python3 tests/test_ui_contract.py --write
"""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tests"))

import aidlc_cli  # noqa: E402
import records  # noqa: E402
from fake_aidlc import answers_for, recorded  # noqa: E402
from project import QUESTIONS, SampleProject  # noqa: E402

SHARED = ROOT / "ui" / "test" / "backend-answers.json"


def backend_answers() -> str:
    with SampleProject() as project:
        data = {
            "files": records.question_files(str(project.path)),
            "file": records.question_file(str(project.path), QUESTIONS),
            "setup": {
                "missing": aidlc_cli.read_state({}),
                "unread": aidlc_cli.read_state({"version": None, "flags": None, "models": None}),
                **{state: _setup(state) for state in ("absent", "fresh", "chosen")},
            },
            "results": {
                "saved": aidlc_cli.read_result(recorded("set-scope.json")),
                "refused": aidlc_cli.read_result(recorded("refused-scope.json")),
                "unread": aidlc_cli.read_result(None),
            },
        }
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def _setup(state: str) -> dict:
    printed = answers_for(state)
    return aidlc_cli.read_state(
        {"version": printed["version --json"], "flags": printed["config flags --show --json"], "models": printed["config models --show --json"]}
    )


class UiContractTest(unittest.TestCase):
    def test_ui_test_data_is_what_the_backend_sends(self):
        self.assertEqual(SHARED.read_text(encoding="utf-8"), backend_answers())


if __name__ == "__main__":
    if sys.argv[1:] == ["--write"]:
        SHARED.write_text(backend_answers(), encoding="utf-8")
        print(f"wrote {SHARED}")
    else:
        unittest.main()
