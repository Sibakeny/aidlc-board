"""Reading how AI-DLC is set up in a project, from what the `aidlc` tool prints."""
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tests"))

import aidlc_cli  # noqa: E402
import records  # noqa: E402
from fake_aidlc import SLOW_SECONDS, answers_for, calls_made, fake_aidlc  # noqa: E402

LISTED = [["config", "flags", "--show", "--json"], ["config", "models", "--show", "--json"], ["version", "--json"]]


def state_of(name):
    outputs = answers_for(name)
    return aidlc_cli.read_state(
        {"version": outputs["version --json"], "flags": outputs["config flags --show --json"], "models": outputs["config models --show --json"]}
    )


class ReadStateTest(unittest.TestCase):
    """The recorded output is what aidlc 2.11.3 printed; see tests/fixtures/aidlc/README.md."""

    def test_a_project_with_choices_made(self):
        state = state_of("chosen")
        self.assertEqual(state["cli"], {"found": True, "version": "2.11.3"})
        self.assertEqual((state["installed"], state["harness"]), (True, "claude"))
        self.assertEqual(state["scope"], {"value": "poc", "source": "project"})
        self.assertEqual(state["models"]["preset"], "minimal")
        self.assertEqual(len(state["models"]["agents"]), 14)
        self.assertEqual(state["models"]["agents"][0], {"agent": "architect", "group": "deciding", "model": "inherit", "effort": "medium"})
        self.assertEqual(state["problems"], [])

    def test_a_project_right_after_setup_has_nothing_chosen(self):
        state = state_of("fresh")
        self.assertTrue(state["installed"])
        self.assertEqual(state["scope"], {"value": None, "source": "shipped default"})
        self.assertIsNone(state["models"]["preset"])
        self.assertEqual(len(state["models"]["agents"]), 14)

    def test_a_folder_without_ai_dlc_is_not_installed(self):
        state = state_of("absent")
        self.assertEqual((state["installed"], state["harness"]), (False, None))
        self.assertEqual(state["scope"]["value"], None)
        self.assertEqual(state["models"], {"preset": None, "agents": []})
        self.assertTrue(state["cli"]["found"])

    def test_a_machine_without_the_tool_is_not_installed(self):
        state = aidlc_cli.read_state({})
        self.assertEqual(state["cli"], {"found": False, "version": None})
        self.assertFalse(state["installed"])
        self.assertEqual(state["problems"], [])

    def test_output_that_cannot_be_read_is_named_not_guessed(self):
        good = answers_for("chosen")
        cases = {
            "not json": "Segmentation fault",
            "nothing": None,
            "refused": '{"schemaVersion":1,"ok":false,"code":2,"status":"usage","message":"no"}',
            "another shape": '["ok"]',
            "data of another shape": '{"ok":true,"data":[]}',
        }
        for name, output in cases.items():
            with self.subTest(output=name):
                state = aidlc_cli.read_state({"version": good["version --json"], "flags": output, "models": good["config models --show --json"]})
                self.assertEqual(state["problems"], ["flags"])
                self.assertEqual(state["scope"], {"value": None, "source": ""})
                self.assertEqual(state["models"]["preset"], "minimal")  # the readable part still counts
                self.assertIs(state["installed"], True)  # the other answer names the harness

    def test_whether_ai_dlc_is_set_up_is_unknown_when_no_answer_says(self):
        version = answers_for("chosen")["version --json"]
        absent, chosen = answers_for("absent"), answers_for("chosen")
        flags, models = "config flags --show --json", "config models --show --json"
        odd = '{"ok":true,"data":{"harness":["claude"]}}'
        cases = [
            # flags, models, installed, problems
            (None, "Segmentation fault", None, ["flags", "models"]),  # neither could be read: not "not set up"
            (odd, None, None, ["models"]),
            (odd, odd, None, []),
            (absent[flags], None, False, ["models"]),  # one answer that says "no harness here" is enough
            (None, absent[models], False, ["flags"]),
            (None, chosen[models], True, ["flags"]),
            (chosen[flags], "x", True, ["models"]),
        ]
        for flags_output, models_output, installed, problems in cases:
            with self.subTest(flags=(flags_output or "")[:30], models=(models_output or "")[:30]):
                state = aidlc_cli.read_state({"version": version, "flags": flags_output, "models": models_output})
                self.assertIs(state["installed"], installed)
                self.assertEqual(state["problems"], problems)
                self.assertTrue(state["cli"]["found"])

    def test_values_of_another_type_are_left_out(self):
        flags = '{"ok":true,"data":{"harness":["claude"],"effective":{"AWS_AIDLC_DEFAULT_SCOPE":7},"sources":"x"}}'
        models = '{"ok":true,"data":{"policy":{"preset":{"name":"x"}},"effective":[{"agent":"a","effort":3},"junk",{"group":"no name"}]}}'
        state = aidlc_cli.read_state({"version": "{}", "flags": flags, "models": models})
        self.assertEqual((state["installed"], state["scope"]["value"], state["models"]["preset"]), (False, None, None))
        self.assertEqual(state["models"]["agents"], [{"agent": "a", "group": "", "model": "", "effort": ""}])


class RunTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="aidlc-board-test-")
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name).resolve()
        self.project = self.folder / "project"
        self.project.mkdir()

    def test_runs_only_the_listed_commands_in_the_project_folder(self):
        program, calls = fake_aidlc(self.folder, "chosen")
        state = aidlc_cli.Cli(program).state(str(self.project))
        self.assertEqual((state["installed"], state["scope"]["value"], state["models"]["preset"]), (True, "poc", "minimal"))
        made = calls_made(calls)
        self.assertEqual(sorted(call["argv"] for call in made), LISTED)  # each once; they run side by side
        self.assertEqual({call["cwd"] for call in made}, {str(self.project)})
        self.assertEqual({call["stdin"] for call in made}, {""})

    def test_the_tool_does_not_get_this_apps_secret(self):
        program, calls = fake_aidlc(self.folder, "chosen")
        environment = {"KIROCREW_PROXY_SECRET": "s3cret", "KIROCREW_SPAWNED": "1", "PATH": os.environ["PATH"], "AIDLC_SKIP_HUMAN_PRESENCE_GUARD": "1"}
        with mock.patch.dict(os.environ, environment, clear=True):
            aidlc_cli.Cli(program).state(str(self.project))
        seen = set(calls_made(calls)[0]["env"])
        self.assertNotIn("KIROCREW_PROXY_SECRET", seen)
        self.assertNotIn("AIDLC_SKIP_HUMAN_PRESENCE_GUARD", seen)
        self.assertTrue({"KIROCREW_SPAWNED", "PATH", "NO_COLOR"} <= seen)

    def test_no_tool_on_the_machine_means_not_installed_and_nothing_is_run(self):
        missing = str(self.folder / "no-such-aidlc")
        state = aidlc_cli.Cli(missing).state(str(self.project))
        self.assertEqual((state["cli"]["found"], state["installed"]), (False, False))
        with mock.patch.object(aidlc_cli.shutil, "which", return_value=None), mock.patch.object(aidlc_cli, "USUAL_PLACES", ()):
            self.assertIsNone(aidlc_cli.Cli().executable())

    def test_a_tool_that_hangs_is_stopped_and_named(self):
        # The slow command would answer correctly in the end, so only the time limit makes it a problem.
        program, _ = fake_aidlc(self.folder, "chosen", slow=("config flags --show --json",))
        started = time.monotonic()
        with mock.patch.object(aidlc_cli, "TIMEOUT_SECONDS", 2):
            state = aidlc_cli.Cli(program).state(str(self.project))
        self.assertLess(time.monotonic() - started, SLOW_SECONDS / 2)
        self.assertEqual(state["problems"], ["flags"])
        self.assertEqual((state["installed"], state["models"]["preset"]), (True, "minimal"))

    def test_every_command_hanging_costs_one_time_limit(self):
        program, _ = fake_aidlc(self.folder, "chosen", slow=tuple(" ".join(command) for command in aidlc_cli.COMMANDS.values()))
        started = time.monotonic()
        with mock.patch.object(aidlc_cli, "TIMEOUT_SECONDS", 1):
            state = aidlc_cli.Cli(program).state(str(self.project))
        self.assertLess(time.monotonic() - started, 2.5)  # not three limits, one after the other
        self.assertEqual(state["problems"], ["version", "flags", "models"])
        self.assertIsNone(state["installed"])

    def test_a_tool_that_fails_or_prints_too_much_is_a_named_problem(self):
        program, _ = fake_aidlc(self.folder, "chosen", **{"config models --show --json": "x" * (aidlc_cli.MAX_OUTPUT_BYTES + 1)})
        self.assertEqual(aidlc_cli.Cli(program).state(str(self.project))["problems"], ["models"])

        program, _ = fake_aidlc(self.folder, "chosen", **{"config flags --show --json": None})  # fails, printing nothing
        state = aidlc_cli.Cli(program).state(str(self.project))
        self.assertEqual((state["problems"], state["installed"]), (["flags"], True))

    def test_the_project_must_be_a_folder_that_is_there(self):
        program, calls = fake_aidlc(self.folder, "chosen")
        for bad, error in [("relative", records.BadRequest), ("", records.BadRequest), (str(self.folder / "missing"), records.NotFound), (program, records.NotFound)]:
            with self.subTest(project=bad), self.assertRaises(error):
                aidlc_cli.Cli(program).state(bad)
        self.assertEqual(calls_made(calls), [])

    def test_every_listed_command_only_reads(self):
        for name, command in aidlc_cli.COMMANDS.items():
            with self.subTest(command=name):
                self.assertTrue(command == ("version", "--json") or "--show" in command)
                self.assertFalse({"--yes", "--reset", "--bypass", "--project", "--local", "--global"} & set(command))


if __name__ == "__main__":
    unittest.main()
