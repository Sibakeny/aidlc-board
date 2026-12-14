"""Manifest checks: app.json must match the files on disk."""
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))
NAME = MANIFEST["name"]


def _stays_inside(rel: str) -> bool:
    path = Path(rel)
    return not path.is_absolute() and ".." not in path.parts


class ManifestTest(unittest.TestCase):
    def test_the_page_may_call_its_own_backend_and_the_project_picker(self):
        allowed = MANIFEST["permissions"]["api"]
        self.assertIn(f"/apps/{NAME}/api", allowed)  # the proxy path the page calls
        for path in ("/api/browse-dirs", "/api/recent-projects", "/api/favorite-projects"):
            self.assertIn(path, allowed)  # every path the dashboard's project picker sends

    def test_the_page_may_reach_the_persons_chats_and_not_the_chat_settings(self):
        allowed = MANIFEST["permissions"]["api"]
        # What the dashboard's chat embed calls: the list of chats, a new chat, one chat's rows and cards ...
        self.assertIn("/api/chat/slots", allowed)
        # ... and a message, sent as the person. That one path and no child: not /api/chat/mode, which sets how much a chat may do unasked.
        self.assertIn("=/api/chat", allowed)
        self.assertEqual(sorted(path for path in allowed if "chat" in path), ["/api/chat/slots", "=/api/chat"])
        for wide in ("/api/chat", "/api/chat*", "/api/chat/*", "/api", "/api/*", "/"):
            self.assertNotIn(wide, allowed)

    def test_the_backend_gets_no_say_in_a_chat(self):
        # Approving a tool or answering a question in a chat is for the person at the page.
        self.assertNotIn("sessionApproval", MANIFEST["permissions"])

    def test_the_page_asks_for_nothing_else(self):
        # A new permission is shown to the person at the trust prompt: add it here on purpose.
        self.assertEqual(
            sorted(MANIFEST["permissions"]["api"]),
            sorted([f"/apps/{NAME}/api", "/api/browse-dirs", "/api/recent-projects", "/api/favorite-projects", "=/api/chat", "/api/chat/slots"]),
        )
        self.assertEqual(set(MANIFEST["permissions"]), {"api"})

    def test_the_backend_is_told_who_is_calling(self):
        # Answering is for the person at the dashboard; without this the backend refuses every answer.
        self.assertIs(MANIFEST["backend"]["signedPrincipal"], True)

    def test_name_is_kebab_case(self):
        self.assertRegex(NAME, r"^[a-z0-9]+(-[a-z0-9]+)*$")

    def test_version_is_three_numbers(self):
        self.assertRegex(MANIFEST["version"], r"^\d+\.\d+\.\d+$")

    def test_paths_stay_inside_the_app(self):
        paths = [
            MANIFEST["iconPath"],
            MANIFEST["backend"]["entryPoint"],
            MANIFEST["ui"]["entry"],
            *MANIFEST.get("agents", []),
            *MANIFEST.get("skills", []),
        ]
        for rel in paths:
            with self.subTest(path=rel):
                self.assertTrue(_stays_inside(rel), f"{rel} leaves the app folder")

    def test_icon_exists(self):
        self.assertTrue((ROOT / MANIFEST["iconPath"]).is_file())

    def test_backend_entry_exists(self):
        self.assertTrue((ROOT / MANIFEST["backend"]["entryPoint"]).is_file())

    def test_ui_bundle_exists(self):
        bundle = ROOT / "ui" / MANIFEST["ui"]["entry"]
        self.assertTrue(bundle.is_file(), f"{bundle} is missing: run `npm run build` in ui/")

    def test_ui_pages_live_under_the_app_route(self):
        pages = MANIFEST["ui"]["pages"]
        self.assertTrue(pages, "ui.pages is empty")
        for page in pages:
            with self.subTest(route=page["route"]):
                route = page["route"]
                self.assertTrue(route == f"/apps/{NAME}" or route.startswith(f"/apps/{NAME}/"))
                self.assertTrue(page["label"])

    def test_every_agent_file_is_a_named_spec(self):
        for rel in MANIFEST.get("agents", []):
            with self.subTest(agent=rel):
                spec = json.loads((ROOT / rel).read_text(encoding="utf-8"))
                self.assertIsInstance(spec.get("name"), str)
                self.assertTrue(spec["name"])
                self.assertIsInstance(spec.get("tools", []), list)

    def test_every_skill_has_frontmatter(self):
        for rel in MANIFEST.get("skills", []):
            with self.subTest(skill=rel):
                text = (ROOT / rel / "SKILL.md").read_text(encoding="utf-8")
                self.assertTrue(text.startswith("---\n"), "SKILL.md must open with frontmatter")
                self.assertIn("\n---\n", text[4:], "SKILL.md frontmatter is not closed")

    def test_dev_agents_are_named_specs(self):
        for path in sorted((ROOT / "dev-agents").glob("*.json")):
            with self.subTest(agent=path.name):
                spec = json.loads(path.read_text(encoding="utf-8"))
                self.assertEqual(spec.get("name"), path.stem)
                self.assertTrue(spec.get("prompt"))
                self.assertIsInstance(spec.get("tools"), list)


if __name__ == "__main__":
    unittest.main()
