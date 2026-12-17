"""A throwaway project folder with AI-DLC question files, state files and documents, for tests."""
import hashlib
import json
import shutil
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLE = ROOT / "tests" / "fixtures" / "sample-questions.md"
STATE = ROOT / "tests" / "fixtures" / "sample-state.md"
RECORD = "spaces/default/intents/261201-sample"
OLDER_RECORD = "spaces/default/intents/261105-older"
STAGE = f"{RECORD}/inception/requirements-analysis"
QUESTIONS = f"{STAGE}/requirements-analysis-questions.md"
UNIT_QUESTIONS = "spaces/default/intents/261105-older/construction/u1-first/functional-design/functional-design-questions.md"
REQUIREMENTS = f"{STAGE}/requirements.md"
# A made-up id for the newer piece of work, and the question AI-DLC asks before it builds from a code plan.
WORK_ID = "0f1e2d3c-4b5a-4678-8a9b-c0d1e2f3a4b5"
PLAN_QUESTION = "u1-booking のコードの計画ができました。この計画で作ってよいですか。\n\nFull plan: construction/u1-booking/code-generation/code-generation-plan.md"
PLAN_CHOICES = ["Approve Plan", "Request Changes", "I'll edit the files"]


def plan_step(**changes):
    """The step file AI-DLC leaves in a record while its code plan question is the step. `changes` replace fields; None removes one."""
    step = {"version": 2, "revision": 7, "intent_uuid": WORK_ID, "state_sha256": "0" * 64, "kind": "ask", "ask_type": "plan-approval", "stage": "code-generation", "unit": "u1-booking"}
    return _changed(step, changes)


def plan_ask(**changes):
    """The file AI-DLC keeps its code plan question in. `changes` replace fields; None removes one."""
    ask = {
        "version": 1,
        "askId": "a" * 32,
        "intentId": WORK_ID,
        "targets": [{"unit": "u1-booking", "targetId": "construction/u1-booking/code-generation", "fingerprint": "f" * 64}],
        "question": PLAN_QUESTION,
        "choices": list(PLAN_CHOICES),
        "mode": "ask",
        "bound": True,
        "issuedAt": "2026-12-03T01:02:03.000Z",
        "shownIn": {"made-up-session": "2026-12-03T01:02:03.000Z"},
        "replies": [{"session": "made-up-session", "text": "この文は画面に出さない"}],
    }
    return _changed(ask, changes)


def audit_row(event, at, **fields):
    """One row of an audit log, as AI-DLC writes it. `at` is the time of day; a field's name is given with `_` for each space."""
    lines = [f"## {event.replace('_', ' ').title()}", f"**Timestamp**: 2026-12-02T{at}Z", f"**Event**: {event}"]
    lines += [f"**{name.replace('_', ' ')}**: {value}" for name, value in fields.items()]
    return "\n" + "\n".join(lines) + "\n\n---\n"


def audit_log(*rows):
    """The text of one file of an audit log."""
    return "# AI-DLC Audit Log\n" + "".join(rows)


def _changed(fields, changes):
    fields.update(changes)
    return {name: value for name, value in fields.items() if value is not None}


# Made-up documents of the newer piece of work, in the folders AI-DLC puts them in.
DOCUMENTS = {
    f"{RECORD}/ideation/intent-capture/intent-statement.md": "# やりたいこと\n\n社内の備品を、空いている時間に予約したい。\n",
    f"{RECORD}/ideation/intent-capture/memory.md": "# Memory\n\n- 聞いたことの控え\n",
    f"{RECORD}/ideation/feasibility/constraint-register.md": "制約の一覧（見出しなし）\n\n| 番号 | 制約 |\n|---|---|\n| C1 | 社内だけで使う |\n",
    REQUIREMENTS: "# 要件\n\n## 機能\n\n1. 備品を **予約** できる。\n2. 予約を取り消せる。\n\n<script>alert(1)</script>\n",
    f"{STAGE}/reviews/review-01.md": "# レビュー 1 ##\n\n- 取り消しの期限が書かれていない。\n",
    f"{RECORD}/construction/u2-admin/functional-design/functional-spec.md": "# 管理の機能\n",
    f"{RECORD}/construction/u1-booking/functional-design/functional-spec.md": "```\n# コードの中の行\n```\n\n# 予約の機能\n",
    f"{RECORD}/construction/u1-booking/code-generation/code-summary.md": "# コードのまとめ\n",
    f"{RECORD}/construction/build-and-test/test-results.md": "# テストの結果\n",
}
# Files of that work that are not documents of a stage.
NOT_DOCUMENTS = {
    f"{RECORD}/audit/machine-1.md": "# Audit\n",
    f"{RECORD}/verification/phase-check-inception.md": "# Phase check\n",
    f"{RECORD}/ideation/intent-capture/notes.txt": "not Markdown\n",
    f"{RECORD}/ideation/.hidden/secret.md": "# Hidden\n",
    f"{RECORD}/ideation/intent-capture/.draft.md": "# Draft\n",
    "spaces/default/memory/org.md": "# Org\n",
}


# What the sample's piece of work was begun with: AI-DLC keeps it whole beside the state file, whose title has it on one line.
WISH = "社内の備品を予約できる小さな Web アプリ\n通知は朝にまとめてほしい"


class SampleProject:
    """`with SampleProject() as project:` gives a folder that is removed afterwards."""

    def __enter__(self):
        self._folder = tempfile.TemporaryDirectory(prefix="aidlc-board-test-")
        self.path = Path(self._folder.name).resolve() / "project"
        self.records = self.path / "aidlc"
        for relative in (QUESTIONS, UNIT_QUESTIONS):
            target = self.records / relative
            target.parent.mkdir(parents=True)
            shutil.copyfile(SAMPLE, target)
        for relative, text in {**DOCUMENTS, **NOT_DOCUMENTS}.items():
            target = self.records / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text, encoding="utf-8")
        hidden = self.records / ".aidlc-sessions" / "hidden-questions.md"
        hidden.parent.mkdir()
        shutil.copyfile(SAMPLE, hidden)
        self.outside = self.path.parent / "outside-questions.md"
        shutil.copyfile(SAMPLE, self.outside)
        # Two pieces of work, each with its state file. AI-DLC's cursors name the newer one.
        shutil.copyfile(STATE, self.records / RECORD / "aidlc-state.md")
        older = STATE.read_text(encoding="utf-8").replace("社内の備品を予約できる小さな Web アプリ", "古い作業").replace("- **Status**: Running", "- **Status**: Completed")
        (self.records / OLDER_RECORD / "aidlc-state.md").write_text(older, encoding="utf-8")
        (self.records / RECORD / "project-description.json").write_text(json.dumps(WISH, ensure_ascii=False) + "\n", encoding="utf-8")
        (self.records / OLDER_RECORD / "project-description.json").write_text(json.dumps("古い作業"), encoding="utf-8")
        (self.records / "active-space").write_text("default\n", encoding="utf-8")
        (self.records / "spaces" / "default" / "intents" / "active-intent").write_text("261201-sample\n", encoding="utf-8")
        return self

    def __exit__(self, *exc):
        self._folder.cleanup()

    def file(self, relative=QUESTIONS):
        return self.records / relative

    def step_file(self, record=RECORD):
        return self.records / record / ".aidlc-engine" / "active-directive.json"

    def ask_file(self, work=WORK_ID):
        return self.records / ".aidlc-sessions" / "plan-approval" / f"ask-{hashlib.sha256(work.encode('utf-8')).hexdigest()[:24]}.json"

    def ask_about_the_plan(self, step=None, ask=None, record=RECORD):
        """Leave the two files AI-DLC keeps while its code plan question is open. Text is written as it is; anything else as JSON."""
        step = plan_step() if step is None else step
        ask = plan_ask() if ask is None else ask
        for target, content in ((self.step_file(record), step), (self.ask_file(), ask)):
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content if isinstance(content, str) else json.dumps(content, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def log(self, *rows, name="machine-1.md", record=RECORD):
        """Write one file of the record's audit log with these rows (see `audit_row`)."""
        target = self.records / record / "audit" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(audit_log(*rows), encoding="utf-8")
        return target

    def box(self, box, stage="requirements-analysis", record=RECORD, more=""):
        """Give the stage that box in the record's state file; `more` is added to the file's Runtime State."""
        written = STATE.read_text(encoding="utf-8").replace(f"- [?] {stage}", f"- [{box}] {stage}").replace(f"- [ ] {stage}", f"- [{box}] {stage}")
        (self.records / record / "aidlc-state.md").write_text(written.replace("## Runtime State\n", f"## Runtime State\n{more}"), encoding="utf-8")

    def answer_all(self, relative=QUESTIONS):
        """Fill in the one answer the sample question file leaves open."""
        target = self.records / relative
        written = target.read_text(encoding="utf-8")
        assert written.count("[Answer]:\n") == 1
        target.write_text(written.replace("[Answer]:\n", "[Answer]: A\n"), encoding="utf-8")

    def snapshot(self):
        """Every file under the folder and its bytes, to show what a call changed."""
        base = self.path.parent
        return {str(p.relative_to(base)): p.read_bytes() for p in sorted(base.rglob("*")) if p.is_file()}
