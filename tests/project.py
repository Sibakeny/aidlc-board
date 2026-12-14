"""A throwaway project folder with AI-DLC question files, state files and documents, for tests."""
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
        (self.records / "active-space").write_text("default\n", encoding="utf-8")
        (self.records / "spaces" / "default" / "intents" / "active-intent").write_text("261201-sample\n", encoding="utf-8")
        return self

    def __exit__(self, *exc):
        self._folder.cleanup()

    def file(self, relative=QUESTIONS):
        return self.records / relative

    def snapshot(self):
        """Every file under the folder and its bytes, to show what a call changed."""
        base = self.path.parent
        return {str(p.relative_to(base)): p.read_bytes() for p in sorted(base.rglob("*")) if p.is_file()}
