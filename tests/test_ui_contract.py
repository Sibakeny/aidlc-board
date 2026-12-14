"""The data the UI tests run on is exactly what the backend sends for the sample file.

Write the file again after a change to the backend's answers:

    python3 tests/test_ui_contract.py --write
"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tests"))

import aidlc_cli  # noqa: E402
import records  # noqa: E402
from fake_aidlc import APPLY, PLAN, answers_for, installing_aidlc, plan_token, recorded, unhurried  # noqa: E402
from project import QUESTIONS, REQUIREMENTS, SampleProject  # noqa: E402

SHARED = ROOT / "ui" / "test" / "backend-answers.json"


def backend_answers() -> str:
    with SampleProject() as project:
        data = {
            "files": records.question_files(str(project.path)),
            "file": records.question_file(str(project.path), QUESTIONS),
            "progress": records.progress_records(str(project.path)),
            "approvals": records.approvals(str(project.path)),
            "documents": records.documents(str(project.path)),
            "older_documents": records.documents(str(project.path), "default", "261105-older"),
            "document": records.document(str(project.path), REQUIREMENTS),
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
            # What the backend answers when a person looks at a set-up and then asks for it.
            "plans": {
                "ready": _set_up()[0],
                "conflict": _set_up(**{PLAN.format("claude"): recorded("plan-conflict.json")})[0],
                "unread": _set_up(**{PLAN.format("claude"): None})[0],
            },
            "installs": {
                "done": _set_up(apply=True)[1],
                "changed": _set_up(apply=True, **{APPLY.format("claude", plan_token()): recorded("plan-changed.json")})[1],
                "unread": _set_up(apply=True, **{APPLY.format("claude", plan_token()): "Segmentation fault"})[1],
            },
        }
        # The same project once AI-DLC has asked for its code plan to be approved.
        project.ask_about_the_plan()
        data["approvals_with_plan"] = records.approvals(str(project.path))
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def _set_up(apply: bool = False, **changes: str | None) -> tuple[dict, dict | None]:
    """The backend's plan for `claude` in a folder without AI-DLC and, when asked, its answer to applying it."""
    with tempfile.TemporaryDirectory(prefix="aidlc-board-test-") as made, unhurried(aidlc_cli):
        folder = Path(made).resolve()
        project = folder / "project"
        project.mkdir()
        program, _ = installing_aidlc(folder, **changes)
        cli = aidlc_cli.Cli(program, home=folder / "home")
        plan = cli.plan(str(project), "claude")
        return plan, cli.install(str(project), "claude") if apply else None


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
