"""The parts of scripts/store_check.py that need no network."""
import importlib.util
import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("store_check", ROOT / "scripts" / "store_check.py")
store_check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(store_check)


class StoreCheckTest(unittest.TestCase):
    def test_every_kind_of_file_a_manifest_names_is_found(self):
        manifest = {
            "iconPath": "assets/icon.png",
            "heroImage": "assets/hero.png",
            "screenshots": ["assets/one.png"],
            "screenshotsDark": ["assets/dark.png"],
            "backend": {"entryPoint": "backend/server.py"},
            "skills": ["skills/one"],
            "setup": {"onInstall": "setup/in.sh"},
            "ui": {"entry": "dist/index.mjs", "pages": [{"iconUrl": "icon.svg"}, {"label": "no file"}]},
        }
        self.assertEqual(sorted(store_check.named_files(manifest)), [
            "assets/dark.png", "assets/hero.png", "assets/icon.png", "assets/one.png", "backend/server.py",
            "setup/in.sh", "skills/one/SKILL.md", "ui/dist/index.mjs", "ui/icon.svg",
        ])

    def test_this_apps_own_files_are_all_there(self):
        manifest = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))
        named = store_check.named_files(manifest)
        self.assertIn("ui/dist/index.mjs", named)
        for path in named:
            self.assertTrue((ROOT / path).is_file(), path)

    def test_files_of_one_machine_and_built_programs_are_told_from_the_rest(self):
        files = ["data/log", "x/.app_secret", "installed.json", "lib/a.so", "backend/data/ok.py", "ui/dist/index.mjs", "app.json"]
        self.assertEqual(store_check.out_of_place(files), ["data/log", "x/.app_secret", "installed.json", "lib/a.so"])

    def test_versions_are_compared_as_numbers(self):
        self.assertGreater(store_check.number("0.1.10"), store_check.number("0.1.9"))

    def test_a_key_that_came_or_went_is_a_change(self):
        self.assertEqual(store_check.changed_keys({"a": 1, "b": 2, "c": 3}, {"a": 1, "b": 4, "d": 5}), ["b", "c", "d"])

    def test_a_failed_run_shows_its_reason_and_not_only_its_last_line(self):
        said = "error: the minimum version is not out yet\nFAILED: 1 error(s)\n"
        failed = store_check.outcome(subprocess.CompletedProcess([], 1, said, ""))
        self.assertIn("not out yet", failed)
        self.assertEqual(store_check.outcome(subprocess.CompletedProcess([], 0, "one\nOK\n", "")), "OK")


if __name__ == "__main__":
    unittest.main()
