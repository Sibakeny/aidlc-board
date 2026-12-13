"""A throwaway project folder with AI-DLC question files, for tests."""
import shutil
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLE = ROOT / "tests" / "fixtures" / "sample-questions.md"
STAGE = "spaces/default/intents/261201-sample/inception/requirements-analysis"
QUESTIONS = f"{STAGE}/requirements-analysis-questions.md"
UNIT_QUESTIONS = "spaces/default/intents/261105-older/construction/u1-first/functional-design/functional-design-questions.md"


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
        (self.records / STAGE / "requirements.md").write_text("# Requirements\n", encoding="utf-8")
        hidden = self.records / ".aidlc-sessions" / "hidden-questions.md"
        hidden.parent.mkdir()
        shutil.copyfile(SAMPLE, hidden)
        self.outside = self.path.parent / "outside-questions.md"
        shutil.copyfile(SAMPLE, self.outside)
        return self

    def __exit__(self, *exc):
        self._folder.cleanup()

    def file(self, relative=QUESTIONS):
        return self.records / relative

    def snapshot(self):
        """Every file under the folder and its bytes, to show what a call changed."""
        base = self.path.parent
        return {str(p.relative_to(base)): p.read_bytes() for p in sorted(base.rglob("*")) if p.is_file()}
