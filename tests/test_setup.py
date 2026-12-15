"""Reading how AI-DLC is set up in a project from what the `aidlc` tool prints, setting it up, and recording choices in it."""
import json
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
from deep_json import DEEP, TooDeep  # noqa: E402
from fake_aidlc import (  # noqa: E402
    APPLY,
    PLAN,
    SET_PRESET,
    SET_SCOPE,
    SLOW_SECONDS,
    answers_for,
    calls_made,
    changing,
    choosing_aidlc,
    fake_aidlc,
    installing_aidlc,
    plan_token,
    recorded,
    unhurried,
)

# The backend's own limit for a read around a change. The tests that set a project up run with a roomier one.
READ_SECONDS = aidlc_cli.CHANGE_READ_SECONDS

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

    def test_output_nested_too_deep_to_read_is_named_too(self):
        good = answers_for("chosen")
        answers = {"version": good["version --json"], "flags": DEEP, "models": good["config models --show --json"]}
        self.assertEqual(aidlc_cli.read_state(answers)["problems"], ["flags"])  # whatever this Python makes of it
        # A Python that gives up on such text: every answer is then one that cannot be read, and none becomes an error.
        with mock.patch.object(aidlc_cli, "json", TooDeep):
            self.assertIsNone(aidlc_cli._object(good["version --json"]))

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
        # Long enough for the other two commands to start and answer on a busy machine.
        with mock.patch.object(aidlc_cli, "TIMEOUT_SECONDS", 8):
            state = aidlc_cli.Cli(program).state(str(self.project))
        self.assertLess(time.monotonic() - started, SLOW_SECONDS / 2)
        self.assertEqual(state["problems"], ["flags"])
        self.assertEqual((state["installed"], state["models"]["preset"]), (True, "minimal"))

    def test_every_command_hanging_costs_one_time_limit(self):
        program, _ = fake_aidlc(self.folder, "chosen", slow=tuple(" ".join(command) for command in aidlc_cli.COMMANDS.values()))
        started = time.monotonic()
        with mock.patch.object(aidlc_cli, "TIMEOUT_SECONDS", 2):
            state = aidlc_cli.Cli(program).state(str(self.project))
        # Not three limits, one after the other (6 s). The rest is for starting and stopping three programs on a busy machine.
        self.assertLess(time.monotonic() - started, 5.5)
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


# Values a request might carry that are not on a list. None of them may reach the tool.
UNLISTED = [
    "nonesuch", "", " poc", "poc ", "POC", "poc\n", "poc; touch pwned", "poc --global", "--bypass", "$(id)", "poc\x00",
    "../poc", "minimal", 7, True, None, ["poc"], {"value": "poc"},
]


class ChooseTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(unhurried(aidlc_cli))
        folder = tempfile.TemporaryDirectory(prefix="aidlc-board-test-")
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name).resolve()
        self.project = self.folder / "project"
        self.project.mkdir()

    def choose(self, program, **choices):
        return aidlc_cli.Cli(program).choose(str(self.project), choices)

    def test_a_scope_and_a_preset_are_recorded_with_those_two_commands_only(self):
        program, calls = choosing_aidlc(self.folder)
        done = self.choose(program, scope="poc", preset="minimal")
        self.assertEqual(
            changing(calls),
            [
                ["config", "flags", "--default-scope", "poc", "--project", "--yes", "--json"],
                ["config", "models", "--preset", "minimal", "--project", "--yes", "--json"],
            ],
        )
        self.assertEqual(
            done["results"],
            [
                {"setting": "scope", "value": "poc", "ok": True, "message": "configured flags settings for /work/demo"},
                {"setting": "preset", "value": "minimal", "ok": True, "message": "configured model policy for /work/demo"},
            ],
        )
        state = done["state"]  # read again after the changes
        self.assertEqual((state["scope"], state["models"]["preset"]), ({"value": "poc", "source": "project"}, "minimal"))
        made = calls_made(calls)
        self.assertEqual({call["cwd"] for call in made}, {str(self.project)})
        self.assertEqual({call["stdin"] for call in made}, {""})

    def test_one_choice_runs_one_command(self):
        program, calls = choosing_aidlc(self.folder)
        done = self.choose(program, preset="minimal")
        self.assertEqual(changing(calls), [["config", "models", "--preset", "minimal", "--project", "--yes", "--json"]])
        self.assertEqual([result["setting"] for result in done["results"]], ["preset"])
        self.assertEqual((done["state"]["scope"]["value"], done["state"]["models"]["preset"]), (None, "minimal"))

    def test_a_value_that_is_not_on_its_list_is_refused_and_nothing_runs(self):
        program, calls = choosing_aidlc(self.folder)
        for value in UNLISTED:
            for setting in ("scope", "preset"):
                if setting == "preset" and value == "minimal":
                    continue  # on the presets' list, not on the scopes'
                with self.subTest(setting=setting, value=value), self.assertRaises(records.BadRequest):
                    self.choose(program, **{setting: value})
        for choices in ({}, {"bypass": "AIDLC_SKIP_HUMAN_PRESENCE_GUARD"}, {"scope": "poc", "swarm": "on"}, {"scope": "poc", "preset": "nonesuch"}):
            with self.subTest(choices=choices), self.assertRaises(records.BadRequest):
                self.choose(program, **choices)
        self.assertEqual(calls_made(calls), [])  # not even a read

    def test_nothing_is_changed_unless_ai_dlc_is_known_to_be_set_up(self):
        for state in ("absent", None):
            with self.subTest(state=state):
                program, calls = choosing_aidlc(self.folder, state) if state else (str(self.folder / "no-aidlc"), self.folder / "none")
                with self.assertRaises(aidlc_cli.NotSetUp):
                    self.choose(program, scope="poc")
                self.assertEqual(changing(calls), [])
        program, calls = choosing_aidlc(self.folder, "chosen", **{"config flags --show --json": "x", "config models --show --json": None})
        with self.assertRaises(aidlc_cli.NotSetUp):  # unknown is not "set up"
            self.choose(program, scope="poc")
        self.assertEqual(changing(calls), [])

    def test_the_tools_refusal_is_passed_on_and_the_other_choice_still_made(self):
        program, calls = choosing_aidlc(self.folder)
        done = self.choose(program, scope="workshop", preset="minimal")
        scope, preset = done["results"]
        self.assertEqual((scope["ok"], preset["ok"]), (False, True))
        self.assertIn("must be one of the installed scopes", scope["message"])
        self.assertEqual((done["state"]["scope"]["value"], done["state"]["models"]["preset"]), (None, "minimal"))
        self.assertEqual(len(changing(calls)), 2)

    def test_an_answer_that_cannot_be_read_claims_nothing(self):
        program, _ = choosing_aidlc(self.folder, **{SET_SCOPE.format("poc"): "Segmentation fault", SET_PRESET.format("minimal"): None})
        done = self.choose(program, scope="poc", preset="minimal")
        self.assertEqual([(result["ok"], result["message"]) for result in done["results"]], [(None, ""), (None, "")])

    def test_a_change_that_hangs_is_stopped(self):
        slow, _ = fake_aidlc(self.folder, "fresh", slow=(SET_SCOPE.format("poc"),), **{SET_SCOPE.format("poc"): recorded("set-scope.json")})
        started = time.monotonic()
        with mock.patch.object(aidlc_cli, "CHANGE_TIMEOUT_SECONDS", 1):
            done = self.choose(slow, scope="poc")
        self.assertLess(time.monotonic() - started, SLOW_SECONDS / 2)
        self.assertIsNone(done["results"][0]["ok"])

    def test_a_second_change_does_not_wait_long_for_the_first(self):
        program, calls = choosing_aidlc(self.folder)
        cli = aidlc_cli.Cli(program)
        with cli._changing, mock.patch.object(aidlc_cli, "CHANGE_WAIT_SECONDS", 0.2):  # a change is in progress
            started = time.monotonic()
            with self.assertRaises(aidlc_cli.Busy):
                cli.choose(str(self.project), {"scope": "poc"})
            self.assertLess(time.monotonic() - started, 2)
        self.assertEqual(calls_made(calls), [])
        self.assertTrue(cli.choose(str(self.project), {"scope": "poc"})["results"][0]["ok"])  # free again

    def test_the_slowest_change_still_answers_before_kiro_crew_gives_up(self):
        slowest = aidlc_cli.CHANGE_WAIT_SECONDS + READ_SECONDS + aidlc_cli.CHANGE_TIMEOUT_SECONDS * len(aidlc_cli.CHANGES) + READ_SECONDS
        self.assertLessEqual(slowest, aidlc_cli.GATEWAY_SECONDS - 3)
        self.assertLess(aidlc_cli.TIMEOUT_SECONDS, aidlc_cli.GATEWAY_SECONDS)  # reading the state alone

    def test_reading_around_a_change_has_its_own_short_limit(self):
        # Neither answer says in time that the project is set up, so nothing is changed, and soon.
        program, calls = fake_aidlc(self.folder, "fresh", slow=("config flags --show --json", "config models --show --json"))
        started = time.monotonic()
        with mock.patch.object(aidlc_cli, "CHANGE_READ_SECONDS", 1), self.assertRaises(aidlc_cli.NotSetUp):
            aidlc_cli.Cli(program).choose(str(self.project), {"scope": "poc"})
        self.assertLess(time.monotonic() - started, aidlc_cli.TIMEOUT_SECONDS / 2)  # not the limit of a plain read
        self.assertEqual(changing(calls), [])

    def test_the_tool_does_not_get_this_apps_secret_when_changing(self):
        program, calls = choosing_aidlc(self.folder)
        environment = {"KIROCREW_PROXY_SECRET": "s3cret", "PATH": os.environ["PATH"], "AIDLC_SKIP_HUMAN_PRESENCE_GUARD": "1"}
        with mock.patch.dict(os.environ, environment, clear=True):
            self.choose(program, scope="poc")
        for call in calls_made(calls):
            self.assertFalse({"KIROCREW_PROXY_SECRET", "AIDLC_SKIP_HUMAN_PRESENCE_GUARD"} & set(call["env"]))

    def test_every_change_writes_the_projects_settings_and_weakens_no_guard(self):
        for setting, (values, before, after) in aidlc_cli.CHANGES.items():
            with self.subTest(setting=setting):
                self.assertEqual(before[:2], ("config", {"scope": "flags", "preset": "models"}[setting]))
                self.assertEqual(after, ("--project", "--yes", "--json"))
                self.assertEqual(len(before), 3)  # the value is the word right after its own flag
                self.assertFalse({"--bypass", "--clear-bypass", "--global", "--local", "--reset"} & set(before + after))
                for value in values:
                    self.assertRegex(value, r"\A[a-z][a-z0-9-]*\Z")  # a plain word: never an option, never two words

    def test_the_results_of_a_change_are_read_from_the_tools_own_word(self):
        self.assertEqual(aidlc_cli.read_result(recorded("set-scope.json")), {"ok": True, "message": "configured flags settings for /work/demo"})
        self.assertEqual(aidlc_cli.read_result(recorded("refused-scope.json"))["ok"], False)
        for printed in (None, "", "x", "[]", '{"ok":"yes"}', '{"message":"fine"}'):
            with self.subTest(printed=printed):
                self.assertEqual(aidlc_cli.read_result(printed), {"ok": None, "message": ""})
        long = aidlc_cli.read_result('{"ok":false,"message":"' + "m" * 5000 + '"}')
        self.assertEqual(len(long["message"]), aidlc_cli.MAX_MESSAGE_LENGTH)

    def test_the_page_is_offered_the_listed_values(self):
        offered = aidlc_cli.read_state({})["choices"]
        self.assertEqual(offered, {"scope": list(aidlc_cli.SCOPES), "preset": list(aidlc_cli.PRESETS)})
        self.assertEqual(aidlc_cli.PRESETS, ("thorough", "balanced", "minimal"))
        self.assertEqual(sorted(aidlc_cli.SCOPES), "bugfix classic enterprise express feature infra mvp poc refactor security-patch workshop".split())


def plan_with(**data):
    """The recorded plan with parts of its `data` replaced; a part given as None is left out."""
    answer = json.loads(recorded("plan-install.json"))
    for name, value in data.items():
        if value is None:
            answer["data"].pop(name, None)
        else:
            answer["data"][name] = value
    return json.dumps(answer)


class ReadPlanTest(unittest.TestCase):
    """What a set-up would write, read from the tool's dry run. See tests/fixtures/aidlc/README.md."""

    def test_a_plan_for_an_empty_folder_can_be_applied(self):
        plan = aidlc_cli.read_plan(recorded("plan-install.json"))
        self.assertEqual(
            plan,
            {
                "ok": True,
                "message": "config plan for /work/demo: create=360 update=0 merge=0 preserve=1 remove=0 conflict=0",
                "counts": {"create": 360, "update": 0, "merge": 0, "preserve": 1, "remove": 0, "conflict": 0},
                "places": [".claude", ".gitignore", "aidlc"],  # not `.mcp.json`: the tool leaves that one alone
                "conflicts": [],
                "ready": True,
            },
        )

    def test_a_plan_that_would_replace_a_file_of_the_persons_own_cannot(self):
        plan = aidlc_cli.read_plan(recorded("plan-conflict.json"))
        self.assertEqual((plan["ok"], plan["ready"]), (False, False))
        self.assertEqual(plan["conflicts"], [".claude/agents/aidlc-developer-agent.md"])
        self.assertEqual((plan["counts"]["conflict"], plan["counts"]["create"]), (1, 358))
        self.assertIn("1 config conflict(s)", plan["message"])

    def test_an_answer_that_cannot_be_read_is_no_plan(self):
        unread = {"ok": None, "message": "", "counts": None, "places": [], "conflicts": [], "ready": False}
        for printed in (None, "", "Segmentation fault", "[]", '{"ok":"yes"}', '{"message":"fine","data":{}}'):
            with self.subTest(printed=printed):
                self.assertEqual(aidlc_cli.read_plan(printed), unread)

    def test_a_plan_is_ready_only_when_the_tool_said_ok_with_no_conflict_and_a_token(self):
        self.assertTrue(aidlc_cli.read_plan(plan_with())["ready"])
        counts = json.loads(recorded("plan-install.json"))["data"]["counts"]
        token = plan_token()
        not_ready = {
            "no token": plan_with(planToken=None),
            "a token of another shape": plan_with(planToken="--force"),
            "a token with more after it": plan_with(planToken=token + " --force"),
            "a token on two lines": plan_with(planToken=token + "\n"),
            "a token in capitals": plan_with(planToken=token.upper()),
            "a token that is not text": plan_with(planToken=7),
            "a conflict": plan_with(counts={**counts, "conflict": 1}),
            "no counts": plan_with(counts=None),
            "counts of another type": plan_with(counts={**counts, "conflict": "0"}),
            "a count that is true or false": plan_with(counts={**counts, "conflict": False}),
            "a count below nothing": plan_with(counts={**counts, "create": -1}),
            "a count missing": plan_with(counts={name: count for name, count in counts.items() if name != "remove"}),
            "the tool said no": json.dumps({**json.loads(plan_with()), "ok": False}),
            "data of another shape": json.dumps({**json.loads(plan_with()), "data": ["x"]}),
        }
        for name, printed in not_ready.items():
            with self.subTest(plan=name):
                self.assertIs(aidlc_cli.read_plan(printed)["ready"], False)
        self.assertIsNone(aidlc_cli.read_plan(not_ready["counts of another type"])["counts"])  # not half a count

    def test_only_what_would_be_written_counts_as_a_place(self):
        actions = [
            {"action": "create", "path": "a/one.md"},
            {"action": "merge", "path": ".gitignore"},
            {"action": "update", "path": "b/two/three.md"},
            {"action": "remove", "path": "c/old.md"},
            {"action": "preserve", "path": "kept/mine.md"},
            {"action": "conflict", "path": "mine/own.md"},
            {"action": "create", "path": 7},
            {"action": "create"},
            "junk",
        ]
        plan = aidlc_cli.read_plan(plan_with(actions=actions))
        self.assertEqual(plan["places"], [".gitignore", "a", "b", "c"])
        self.assertEqual(plan["conflicts"], ["mine/own.md"])

    def test_a_path_from_the_root_is_shown_as_one(self):
        actions = [{"action": "create", "path": path} for path in ("/etc/x/y", "//srv/z", "/", "etc/x", "top.md")]
        self.assertEqual(aidlc_cli.read_plan(plan_with(actions=actions))["places"], ["/", "/etc", "/srv", "etc", "top.md"])

    def test_long_lists_and_long_names_are_cut(self):
        actions = [{"action": "conflict", "path": f"mine/{number}.md"} for number in range(500)]
        actions += [{"action": "create", "path": f"top{number}/file"} for number in range(500)]
        actions += [{"action": "conflict", "path": "p" * 5000}, {"action": "create", "path": "t" * 5000}]
        plan = aidlc_cli.read_plan(plan_with(actions=actions, message="x"))
        self.assertEqual((len(plan["conflicts"]), len(plan["places"])), (aidlc_cli.MAX_LISTED, aidlc_cli.MAX_LISTED))
        long = aidlc_cli.read_plan(plan_with(actions=actions[-2:]))
        self.assertEqual([len(name) for name in long["conflicts"] + long["places"]], [aidlc_cli.MAX_NAME_LENGTH] * 2)
        said = aidlc_cli.read_plan(json.dumps({"ok": False, "message": "m" * 5000}))
        self.assertEqual(len(said["message"]), aidlc_cli.MAX_MESSAGE_LENGTH)

    def test_the_tools_notes_are_passed_on_as_text(self):
        told = json.dumps({"ok": True, "data": {"notes": ["Not in a git repository.", "", 7, None, {"x": 1}, "n" * 5000] + ["more"] * 50}})
        notes = aidlc_cli.read_notes(told)
        self.assertEqual(notes[:2], ["Not in a git repository.", "n" * aidlc_cli.MAX_MESSAGE_LENGTH])
        self.assertEqual(len(notes), aidlc_cli.MAX_LISTED)
        self.assertEqual(aidlc_cli.read_notes(recorded("install.json")), [])
        for printed in (None, "x", "[]", '{"data":[]}', '{"data":{"notes":"one"}}'):
            with self.subTest(printed=printed):
                self.assertEqual(aidlc_cli.read_notes(printed), [])


class OfferedHarnessesTest(unittest.TestCase):
    def test_the_page_is_offered_the_listed_harnesses(self):
        self.assertEqual(aidlc_cli.HARNESSES, ("claude", "codex", "copilot", "cursor", "kiro", "kiro-ide", "opencode"))
        self.assertEqual(state_of("absent")["harnesses"], list(aidlc_cli.HARNESSES))  # the recorded tool is 2.11.3
        for harness in aidlc_cli.HARNESSES:
            self.assertRegex(harness, r"\A[a-z][a-z0-9-]*\Z")  # a plain word: never an option, never two words

    def test_a_kiro_name_is_offered_only_where_what_the_page_calls_it_is_true(self):
        everywhere = [harness for harness in aidlc_cli.HARNESSES if harness not in ("kiro", "kiro-ide")]
        cases = {
            # `kiro` is Kiro CLI up to 2.11.3; `kiro-ide` is Kiro (the IDE and Kiro CLI v3) from 2.11.0.
            "2.11.3": {"kiro", "kiro-ide"},
            "2.11.0": {"kiro", "kiro-ide"},
            "2.10.9": {"kiro"},
            "2.9.12": {"kiro"},
            "1.0.0": {"kiro"},
            "2.11.4": {"kiro-ide"},
            "2.12.0": {"kiro-ide"},
            "3.0.0": {"kiro-ide"},
            "10.0.0": {"kiro-ide"},  # compared as numbers, not as text
        }
        for version, kiro_names in cases.items():
            with self.subTest(version=version):
                offered = aidlc_cli.offered_harnesses(version)
                self.assertEqual(offered, [harness for harness in aidlc_cli.HARNESSES if harness in everywhere or harness in kiro_names])
        # A version that cannot be read is not guessed at.
        for version in ("2.11.3-preview.1", "2.11", "v2.11.3", "2.11.3\n", "", None):
            with self.subTest(version=version):
                self.assertEqual(aidlc_cli.offered_harnesses(version), everywhere)
        self.assertEqual(aidlc_cli.read_state({})["harnesses"], everywhere)  # no tool: no version


# Harness names a request might carry that are not on the list. None of them may reach the tool.
UNLISTED_HARNESSES = [
    "nonesuch", "", " claude", "claude ", "Claude", "claude\n", "claude; touch pwned", "claude --force", "--force", "--global",
    "--project-dir=/", "$(id)", "claude\x00", "../claude", "kiro-v2", "all", 7, True, None, ["claude"], {"harness": "claude"},
]


class SetUpTest(unittest.TestCase):
    """Setting AI-DLC up in a project: first the plan, then that plan applied."""

    def setUp(self):
        self.enterContext(unhurried(aidlc_cli))
        folder = tempfile.TemporaryDirectory(prefix="aidlc-board-test-")
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name).resolve()
        self.project = self.folder / "project"
        self.project.mkdir()
        self.dry_run = ["config", "--harness", "claude", "--dry-run", "--yes", "--json"]
        self.apply = ["config", "--harness", "claude", "--plan-token", plan_token(), "--yes", "--json"]

    def cli(self, state="absent", **changes):
        program, calls = installing_aidlc(self.folder, state, **changes)
        return aidlc_cli.Cli(program, home=self.folder / "home"), calls

    def test_the_plan_is_one_dry_run_in_the_project_folder(self):
        cli, calls = self.cli()
        plan = cli.plan(str(self.project), "claude")
        self.assertEqual(changing(calls), [self.dry_run])
        self.assertEqual((plan["harness"], plan["ok"], plan["ready"], plan["counts"]["create"]), ("claude", True, True, 360))
        self.assertEqual(plan["places"], [".claude", ".gitignore", "aidlc"])
        self.assertNotIn("planToken", json.dumps(plan))  # the page gets no token to send back
        self.assertNotIn(plan_token(), json.dumps(plan))
        made = calls_made(calls)
        self.assertEqual({call["cwd"] for call in made}, {str(self.project)})
        self.assertEqual({call["stdin"] for call in made}, {""})

    def test_setting_up_applies_the_plan_the_tool_named_and_reads_the_state_again(self):
        cli, calls = self.cli()
        cli.plan(str(self.project), "claude")
        done = cli.install(str(self.project), "claude")
        self.assertEqual(changing(calls), [self.dry_run, self.apply])
        self.assertEqual((done["result"]["harness"], done["result"]["ok"], done["result"]["notes"]), ("claude", True, []))
        self.assertTrue(done["result"]["message"].startswith("configured /work/demo for Claude Code 2.11.3; next: "))
        self.assertEqual((done["state"]["installed"], done["state"]["harness"]), (True, "claude"))
        self.assertEqual({call["cwd"] for call in calls_made(calls)}, {str(self.project)})

    def test_nothing_is_set_up_without_a_plan_for_that_folder_and_that_harness(self):
        cli, calls = self.cli()
        other = self.folder / "other"
        other.mkdir()
        with self.assertRaises(aidlc_cli.Stopped) as stopped:
            cli.install(str(self.project), "claude")  # no plan was looked at
        self.assertEqual(stopped.exception.code, "no_plan")
        cli.plan(str(self.project), "claude")
        for project, harness in ((other, "claude"), (self.project, "codex")):
            with self.subTest(project=project.name, harness=harness), self.assertRaises(aidlc_cli.Stopped) as stopped:
                cli.install(str(project), harness)
            self.assertEqual(stopped.exception.code, "no_plan")
        self.assertEqual(changing(calls), [self.dry_run])
        self.assertTrue(cli.install(str(self.project), "claude")["result"]["ok"])  # the plan that was looked at is still there

    def test_the_same_folder_by_another_name_has_the_same_plan(self):
        cli, calls = self.cli()
        link = self.folder / "link"
        link.symlink_to(self.project, target_is_directory=True)
        cli.plan(str(link), "claude")
        self.assertTrue(cli.install(str(self.project) + "/", "claude")["result"]["ok"])
        self.assertEqual({call["cwd"] for call in calls_made(calls)}, {str(self.project)})

    def test_a_plan_is_applied_once(self):
        cli, calls = self.cli(**{APPLY.format("claude", plan_token()): recorded("plan-changed.json")})
        cli.plan(str(self.project), "claude")
        refused = cli.install(str(self.project), "claude")
        self.assertEqual((refused["result"]["ok"], refused["state"]["installed"]), (False, False))
        with self.assertRaises(aidlc_cli.Stopped) as stopped:
            cli.install(str(self.project), "claude")
        self.assertEqual(stopped.exception.code, "no_plan")
        self.assertEqual(changing(calls), [self.dry_run, self.apply])

    def test_an_old_plan_is_asked_for_again(self):
        now = [1000.0]
        program, calls = installing_aidlc(self.folder)
        cli = aidlc_cli.Cli(program, home=self.folder / "home", clock=lambda: now[0])
        cli.plan(str(self.project), "claude")
        now[0] += aidlc_cli.PLAN_KEPT_SECONDS + 1
        with self.assertRaises(aidlc_cli.Stopped) as stopped:
            cli.install(str(self.project), "claude")
        self.assertEqual(stopped.exception.code, "no_plan")
        self.assertEqual(changing(calls), [self.dry_run])
        cli.plan(str(self.project), "claude")
        now[0] += aidlc_cli.PLAN_KEPT_SECONDS
        self.assertTrue(cli.install(str(self.project), "claude")["result"]["ok"])  # just in time

    def test_only_so_many_plans_are_kept(self):
        cli, calls = self.cli()
        folders = [self.folder / f"p{number}" for number in range(3)]
        with mock.patch.object(aidlc_cli, "MAX_PLANS", 2):
            for folder in folders:
                folder.mkdir()
                cli.plan(str(folder), "claude")
            self.assertEqual(len(cli._plans), 2)
            with self.assertRaises(aidlc_cli.Stopped) as stopped:
                cli.install(str(folders[0]), "claude")  # the oldest was let go
            self.assertEqual(stopped.exception.code, "no_plan")
        self.assertTrue(cli.install(str(folders[2]), "claude")["result"]["ok"])

    def test_a_harness_that_is_not_listed_is_refused_and_nothing_runs(self):
        cli, calls = self.cli()
        for harness in UNLISTED_HARNESSES:
            for ask in (cli.plan, cli.install):
                with self.subTest(harness=harness, ask=ask.__name__), self.assertRaises(records.BadRequest):
                    ask(str(self.project), harness)
        self.assertEqual(calls_made(calls), [])  # not even a read

    def test_a_kiro_name_is_refused_where_this_tool_may_mean_another_tool_by_it(self):
        for version, harness in (("2.11.4", "kiro"), ("2.10.0", "kiro-ide")):
            other = recorded("version.json").replace("2.11.3", version)
            cli, calls = self.cli(**{"version --json": other, PLAN.format(harness): recorded("plan-install.json")})
            for ask in (cli.plan, cli.install):
                with self.subTest(version=version, harness=harness, ask=ask.__name__), self.assertRaises(records.BadRequest):
                    ask(str(self.project), harness)
            self.assertEqual(changing(calls), [])
            self.assertTrue(cli.plan(str(self.project), "claude")["ready"])  # the others are as before
            calls.unlink()

    def test_the_home_folder_and_the_folders_above_it_are_refused(self):
        program, calls = installing_aidlc(self.folder)
        inside = self.project / "deep" / "home"
        inside.mkdir(parents=True)
        link = self.folder / "link-to-project"
        link.symlink_to(self.project, target_is_directory=True)
        for home in (self.project, inside, link):  # the project is the home folder, is above it, is it by another name
            for ask in ("plan", "install"):
                with self.subTest(home=home.name, ask=ask), self.assertRaises(aidlc_cli.Stopped) as stopped:
                    getattr(aidlc_cli.Cli(program, home=home), ask)(str(self.project), "claude")
                self.assertEqual(stopped.exception.code, "home_folder")
        self.assertEqual(calls_made(calls), [])
        with mock.patch.object(aidlc_cli.Path, "home", return_value=self.project), self.assertRaises(aidlc_cli.Stopped):
            aidlc_cli.Cli(program).plan(str(self.project), "claude")  # with no home given, it is this person's
        self.assertEqual(calls_made(calls), [])
        below = aidlc_cli.Cli(program, home=self.folder)  # a project inside the home folder is the usual case
        self.assertTrue(below.plan(str(self.project), "claude")["ready"])

    def test_a_folder_inside_a_projects_records_is_refused_and_nothing_runs(self):
        cli, calls = self.cli()
        root = self.project / "aidlc"
        deep = root / "spaces" / "default" / "intents" / "260101-demo"
        beside = root / "active-memory"
        for folder in (deep, beside):
            folder.mkdir(parents=True)
        link = self.folder / "link-to-records"
        link.symlink_to(deep, target_is_directory=True)
        for inside in (root, root / "spaces", deep, beside, link):
            for ask in (cli.plan, cli.install):
                with self.subTest(folder=inside.name, ask=ask.__name__), self.assertRaises(aidlc_cli.Stopped) as stopped:
                    ask(str(inside), "claude")
                self.assertEqual(stopped.exception.code, "inside_records")
        self.assertEqual(calls_made(calls), [])
        self.assertTrue(cli.plan(str(self.project), "claude")["ready"])  # the project itself is not inside its records

    def test_records_kept_behind_a_link_are_refused_too(self):
        kept = self.folder / "kept"
        (kept / "spaces" / "default").mkdir(parents=True)
        (kept / "active-space").write_text("default\n", encoding="utf-8")
        (self.project / "aidlc").symlink_to(kept, target_is_directory=True)
        for inside in (self.project / "aidlc", kept, kept / "spaces" / "default"):
            with self.subTest(folder=str(inside)), self.assertRaises(aidlc_cli.Stopped) as stopped:
                self.cli()[0].plan(str(inside), "claude")
            self.assertEqual(stopped.exception.code, "inside_records")

    def test_the_records_are_known_by_the_folder_and_not_by_its_spelling(self):
        root = self.project / "aidlc"
        (root / "spaces" / "default").mkdir(parents=True)
        other = self.project / "AIDLC" / "spaces"
        if not other.is_dir():
            self.skipTest("this disk tells AIDLC from aidlc")
        with self.assertRaises(aidlc_cli.Stopped) as stopped:
            self.cli()[0].plan(str(other), "claude")
        self.assertEqual(stopped.exception.code, "inside_records")

    def test_a_project_that_is_called_aidlc_can_be_set_up(self):
        cli, _ = self.cli()
        named = self.folder / "named" / "aidlc"
        for folder in (named, named / "app"):  # no `spaces` in it: not AI-DLC's records
            folder.mkdir(parents=True)
            with self.subTest(folder=folder.name):
                self.assertTrue(cli.plan(str(folder), "claude")["ready"])
        spaces = self.folder / "elsewhere" / "spaces"  # nor is every folder with `spaces` in it
        spaces.mkdir(parents=True)
        self.assertTrue(cli.plan(str(spaces), "claude")["ready"])

    def test_nothing_is_set_up_where_ai_dlc_is_or_may_be(self):
        cases = [
            ("fresh", {}, "already_set_up"),
            ("chosen", {}, "already_set_up"),
            ("absent", {"config flags --show --json": "x", "config models --show --json": None}, "state_unread"),
        ]
        for state, changes, code in cases:
            cli, calls = self.cli(state, **changes)
            cli._plans[(str(self.project), "claude")] = (plan_token(), cli._clock())  # even with a plan in hand
            for ask in (cli.plan, cli.install):
                with self.subTest(state=state, ask=ask.__name__), self.assertRaises(aidlc_cli.Stopped) as stopped:
                    ask(str(self.project), "claude")
                self.assertEqual(stopped.exception.code, code)
            self.assertEqual(changing(calls), [])

    def test_nothing_is_set_up_on_a_machine_without_the_tool(self):
        cli = aidlc_cli.Cli(str(self.folder / "no-aidlc"), home=self.folder / "home")
        for ask in (cli.plan, cli.install):
            with self.subTest(ask=ask.__name__), self.assertRaises(aidlc_cli.Stopped) as stopped:
                ask(str(self.project), "claude")
            self.assertEqual(stopped.exception.code, "no_tool")

    def test_the_project_must_be_a_folder_that_is_there(self):
        cli, calls = self.cli()
        for bad, error in [("relative", records.BadRequest), ("", records.BadRequest), (str(self.folder / "missing"), records.NotFound)]:
            for ask in (cli.plan, cli.install):
                with self.subTest(project=bad, ask=ask.__name__), self.assertRaises(error):
                    ask(bad, "claude")
        self.assertEqual(calls_made(calls), [])

    def test_a_plan_with_a_conflict_cannot_be_applied(self):
        cli, calls = self.cli(**{PLAN.format("claude"): recorded("plan-conflict.json")})
        plan = cli.plan(str(self.project), "claude")
        self.assertEqual((plan["ready"], plan["conflicts"]), (False, [".claude/agents/aidlc-developer-agent.md"]))
        with self.assertRaises(aidlc_cli.Stopped) as stopped:
            cli.install(str(self.project), "claude")
        self.assertEqual(stopped.exception.code, "no_plan")
        self.assertEqual(changing(calls), [self.dry_run])

    def test_a_plan_that_is_not_ready_replaces_the_one_before_it(self):
        cli, calls = self.cli()
        cli.plan(str(self.project), "claude")
        program, calls = installing_aidlc(self.folder, **{PLAN.format("claude"): recorded("plan-conflict.json")})
        cli.plan(str(self.project), "claude")  # the folder now holds a file of the person's own
        with self.assertRaises(aidlc_cli.Stopped) as stopped:
            cli.install(str(self.project), "claude")
        self.assertEqual(stopped.exception.code, "no_plan")

    def test_only_a_token_of_the_tools_shape_reaches_the_tool(self):
        token = plan_token()
        for odd in ("--force", token + " --force", "sha256:" + "g" * 64, token[:-1], 7, None):
            with self.subTest(token=odd):
                cli, calls = self.cli(**{PLAN.format("claude"): plan_with(planToken=odd)})
                self.assertIs(cli.plan(str(self.project), "claude")["ready"], False)
                with self.assertRaises(aidlc_cli.Stopped):
                    cli.install(str(self.project), "claude")
                self.assertEqual(changing(calls), [self.dry_run])
                calls.unlink()

    def test_the_token_of_a_plan_that_is_not_ready_is_not_kept(self):
        counts = json.loads(recorded("plan-install.json"))["data"]["counts"]
        not_ready = {
            "a conflict": plan_with(counts={**counts, "conflict": 1}),
            "the tool said no": json.dumps({**json.loads(plan_with()), "ok": False}),
            "no counts": plan_with(counts=None),
        }
        for name, printed in not_ready.items():  # each still carries a token of the right shape
            with self.subTest(plan=name):
                cli, calls = self.cli(**{PLAN.format("claude"): printed})
                self.assertIs(cli.plan(str(self.project), "claude")["ready"], False)
                with self.assertRaises(aidlc_cli.Stopped) as stopped:
                    cli.install(str(self.project), "claude")
                self.assertEqual(stopped.exception.code, "no_plan")
                self.assertEqual(changing(calls), [self.dry_run])
                calls.unlink()

    def test_the_tools_refusal_of_a_changed_folder_is_passed_on(self):
        cli, calls = self.cli(**{APPLY.format("claude", plan_token()): recorded("plan-changed.json")})
        cli.plan(str(self.project), "claude")
        done = cli.install(str(self.project), "claude")
        self.assertEqual(done["result"], {"harness": "claude", "ok": False, "message": "config plan changed after approval; run aidlc config --dry-run again", "notes": []})
        self.assertIs(done["state"]["installed"], False)

    def test_an_answer_that_cannot_be_read_claims_nothing(self):
        cli, _ = self.cli(**{APPLY.format("claude", plan_token()): "Segmentation fault"})
        cli.plan(str(self.project), "claude")
        self.assertEqual(cli.install(str(self.project), "claude")["result"], {"harness": "claude", "ok": None, "message": "", "notes": []})
        cli, _ = self.cli(**{PLAN.format("claude"): None})
        plan = cli.plan(str(self.project), "claude")
        self.assertEqual((plan["ok"], plan["ready"], plan["counts"]), (None, False, None))

    def test_the_tools_notes_come_with_the_result(self):
        noted = json.loads(recorded("install.json"))
        noted["data"]["notes"] = ["This project is not in a git repository."]
        cli, _ = self.cli(**{APPLY.format("claude", plan_token()): json.dumps(noted)})
        cli.plan(str(self.project), "claude")
        self.assertEqual(cli.install(str(self.project), "claude")["result"]["notes"], ["This project is not in a git repository."])

    def test_a_set_up_that_hangs_is_stopped(self):
        apply = APPLY.format("claude", plan_token())
        program, _ = fake_aidlc(self.folder, "absent", slow=(apply,), **{PLAN.format("claude"): recorded("plan-install.json"), apply: recorded("install.json")})
        cli = aidlc_cli.Cli(program, home=self.folder / "home")
        cli.plan(str(self.project), "claude")
        started = time.monotonic()
        with mock.patch.object(aidlc_cli, "INSTALL_TIMEOUT_SECONDS", 1):
            done = cli.install(str(self.project), "claude")
        self.assertLess(time.monotonic() - started, SLOW_SECONDS / 2)
        self.assertIsNone(done["result"]["ok"])

    def test_setting_up_waits_its_turn_and_keeps_its_plan(self):
        cli, calls = self.cli()
        cli.plan(str(self.project), "claude")
        with cli._changing, mock.patch.object(aidlc_cli, "CHANGE_WAIT_SECONDS", 0.2):  # a change is in progress
            started = time.monotonic()
            with self.assertRaises(aidlc_cli.Busy):
                cli.install(str(self.project), "claude")
            self.assertLess(time.monotonic() - started, 2)
        self.assertEqual(changing(calls), [self.dry_run])
        self.assertTrue(cli.install(str(self.project), "claude")["result"]["ok"])  # free again, and the plan was kept

    def test_the_slowest_set_up_still_answers_before_kiro_crew_gives_up(self):
        plan = READ_SECONDS + aidlc_cli.CHANGE_TIMEOUT_SECONDS
        install = aidlc_cli.CHANGE_WAIT_SECONDS + READ_SECONDS + aidlc_cli.INSTALL_TIMEOUT_SECONDS + READ_SECONDS
        self.assertLessEqual(plan, aidlc_cli.GATEWAY_SECONDS - 3)
        self.assertLessEqual(install, aidlc_cli.GATEWAY_SECONDS - 3)

    def test_reading_before_a_set_up_has_the_short_limit(self):
        program, calls = fake_aidlc(self.folder, "absent", slow=("config flags --show --json", "config models --show --json"))
        cli = aidlc_cli.Cli(program, home=self.folder / "home")
        started = time.monotonic()
        with mock.patch.object(aidlc_cli, "CHANGE_READ_SECONDS", 1), self.assertRaises(aidlc_cli.Stopped) as stopped:
            cli.plan(str(self.project), "claude")
        self.assertLess(time.monotonic() - started, aidlc_cli.TIMEOUT_SECONDS / 2)
        self.assertEqual(stopped.exception.code, "state_unread")
        self.assertEqual(changing(calls), [])

    def test_the_tool_does_not_get_this_apps_secret_when_setting_up(self):
        cli, calls = self.cli()
        environment = {"KIROCREW_PROXY_SECRET": "s3cret", "PATH": os.environ["PATH"], "AIDLC_SKIP_HUMAN_PRESENCE_GUARD": "1"}
        with mock.patch.dict(os.environ, environment, clear=True):
            cli.plan(str(self.project), "claude")
            cli.install(str(self.project), "claude")
        self.assertEqual(len(changing(calls)), 2)
        for call in calls_made(calls):
            self.assertFalse({"KIROCREW_PROXY_SECRET", "AIDLC_SKIP_HUMAN_PRESENCE_GUARD"} & set(call["env"]))

    def test_the_set_up_commands_force_nothing_and_stay_in_the_project(self):
        before, after = aidlc_cli.PLAN
        self.assertEqual((before, after), (("config", "--harness"), ("--dry-run", "--yes", "--json")))
        before, flag, after = aidlc_cli.INSTALL
        self.assertEqual((before, flag, after), (("config", "--harness"), ("--plan-token",), ("--yes", "--json")))
        words = set(aidlc_cli.PLAN[0] + aidlc_cli.PLAN[1] + before + flag + after)
        self.assertFalse({"--force", "--global", "--local", "--project-dir", "--bypass", "--mcp", "--download", "--pin", "--channel"} & words)
        self.assertNotIn("--dry-run", before + flag + after)  # the second one writes; only it does


if __name__ == "__main__":
    unittest.main()
