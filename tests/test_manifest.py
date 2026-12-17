"""Manifest checks: app.json must match the files on disk, and what the App Store asks of a listing."""
import json
import re
import struct
import unittest
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / "app.json").read_text(encoding="utf-8"))
NAME = MANIFEST["name"]

# What the store's file proxy serves, and the largest file it serves.
ART_KINDS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico"}
ART_LIMIT = 8 * 1024 * 1024
# Discover files an app under the first category one of its tags names. These come before Developer Tools ...
EARLIER_TAGS = {
    "oncall", "operations", "monitoring", "tickets", "pipelines",
    "research", "writing", "docs",
    "ux", "critique", "usability", "heuristic-evaluation", "designer-tools",
}
# ... and these name Developer Tools.
DEVELOPER_TAGS = {"developer-tools", "code-review", "git", "github", "dev", "worktrees", "pods", "issue-triage", "code-quality", "open-source", "performance"}
# What one language's listing may hold, and how long each may be. A locale that breaks one is dropped whole.
L10N_LIMITS = {"displayName": 120, "description": 1000, "pageLabel": 60}


def _stays_inside(rel: str) -> bool:
    path = Path(rel)
    return not path.is_absolute() and ".." not in path.parts


def _art() -> list[str]:
    """Every picture the listing names."""
    return [MANIFEST["iconPath"], MANIFEST["heroImage"], MANIFEST["heroImageDark"], *MANIFEST["screenshots"], *MANIFEST["screenshotsDark"]]


def _png(rel: str) -> tuple[int, int, bool]:
    """A PNG's width and height, and whether any of it can be see-through."""
    data = (ROOT / rel).read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR":
        raise AssertionError(f"{rel} is not a PNG")
    width, height, _depth, colour = struct.unpack(">IIBB", data[16:26])
    return width, height, colour in (4, 6) or b"tRNS" in data[: data.find(b"IDAT")]


def _svg(rel: str) -> tuple[int, int]:
    """The width and height an SVG is drawn in. Where it names a size of its own, that is the same one."""
    opening = re.search(r"<svg\b[^>]*>", (ROOT / rel).read_text(encoding="utf-8"))
    box = re.search(r'\sviewBox="0 0 (\d+) (\d+)"', opening.group(0)) if opening else None
    if not box:
        raise AssertionError(f"{rel} has no viewBox that starts at 0 0")
    size = int(box.group(1)), int(box.group(2))
    for name, length in zip(("width", "height"), size):
        named = re.search(rf'\s{name}="([^"]*)"', opening.group(0))
        if named and named.group(1) != str(length):
            raise AssertionError(f"{rel} is {named.group(1)} in {name} and {length} in its viewBox")
    return size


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

    def test_the_app_brings_no_agent_and_no_skill(self):
        # Kiro Crew registers what is listed here in the person's own setup when the app is installed: add one on purpose.
        self.assertEqual(MANIFEST.get("agents", []), [])
        self.assertEqual(MANIFEST.get("skills", []), [])
        # The folders an app is first made with hold samples: none is left to be listed again.
        for folder in ("agents", "skills"):
            with self.subTest(folder=folder):
                self.assertFalse((ROOT / folder).exists())

    def test_dev_agents_are_named_specs(self):
        for path in sorted((ROOT / "dev-agents").glob("*.json")):
            with self.subTest(agent=path.name):
                spec = json.loads(path.read_text(encoding="utf-8"))
                self.assertEqual(spec.get("name"), path.stem)
                self.assertTrue(spec.get("prompt"))
                self.assertIsInstance(spec.get("tools"), list)


class StoreListingTest(unittest.TestCase):
    """What the publishing guide asks of an app before it is listed."""

    def test_every_picture_is_a_file_the_store_can_serve(self):
        for rel in _art():
            with self.subTest(path=rel):
                path = Path(rel)
                self.assertTrue(_stays_inside(rel), f"{rel} leaves the app folder")
                self.assertIn(path.suffix, ART_KINDS)
                self.assertFalse([part for part in path.parts if part.startswith(".")], "the store serves no path with a dot folder")
                file = ROOT / rel
                self.assertTrue(file.is_file(), f"{rel} is missing")
                self.assertLess(file.stat().st_size, ART_LIMIT)
                # The store reads the bytes as committed: a Git LFS pointer in their place is no picture.
                self.assertFalse(file.read_bytes().startswith(b"version https://git-lfs"))

    def test_a_drawing_is_a_picture_and_nothing_more(self):
        # The store serves an SVG as it is: one that runs a script, or draws from another address, is refused here.
        drawings = sorted(path for path in (ROOT / "assets").rglob("*.svg"))
        self.assertTrue(drawings)
        for path in drawings:
            with self.subTest(path=path.name):
                text = path.read_text(encoding="utf-8")
                for banned in ("<script", "<foreignObject", "<style", "<!ENTITY", "<!DOCTYPE", "<image", "<use", "<iframe", "href", "javascript:"):
                    self.assertNotIn(banned.lower(), text.lower())
                self.assertNotRegex(text, r"\son[a-z]+\s*=")  # no handler of a click or a load
                # A colour or a shape named by address is one of the drawing's own.
                self.assertEqual([found for found in re.findall(r"url\(([^)]*)\)", text) if not found.startswith("#")], [])

    def test_the_icon_is_a_square_of_512_that_nothing_shows_through(self):
        self.assertEqual(_png(MANIFEST["iconPath"]), (512, 512, False))

    def test_the_icon_keeps_its_drawing_beside_it(self):
        drawing = Path(MANIFEST["iconPath"]).with_suffix(".svg").as_posix()
        self.assertEqual(_svg(drawing), (512, 512))

    def test_the_hero_is_a_16_to_9_png_in_both_themes(self):
        # The store's catalog hosts pixels only, up to 1 MiB a picture: an SVG hero is left out of the listing.
        for key in ("heroImage", "heroImageDark"):
            with self.subTest(key=key):
                width, height, see_through = _png(MANIFEST[key])
                self.assertEqual((width, height, see_through), (1600, 900, False))
                self.assertLess((ROOT / MANIFEST[key]).stat().st_size, 1024 * 1024)
                drawing = _svg(Path(MANIFEST[key]).with_suffix(".svg").as_posix())  # it keeps its drawing beside it
                self.assertEqual(drawing[0] * 9, drawing[1] * 16)
        self.assertNotEqual(MANIFEST["heroImage"], MANIFEST["heroImageDark"])

    def test_each_screenshot_is_wide_and_comes_in_both_themes(self):
        light, dark = MANIFEST["screenshots"], MANIFEST["screenshotsDark"]
        self.assertTrue(light, "the store asks for one screenshot at least")
        self.assertEqual([name.replace("-light.", "-dark.") for name in light], dark)
        for rel in (*light, *dark):
            with self.subTest(path=rel):
                width, height, _ = _png(rel)
                # The store asks for about 1200 wide; a picture taken on a dense screen is twice that.
                self.assertTrue(1000 <= width <= 2400, width)
                self.assertLess(height, width)
        # A scene is one size in both themes, so the gallery does not jump when the theme changes.
        self.assertEqual([_png(rel)[:2] for rel in light], [_png(rel)[:2] for rel in dark])

    def test_the_tags_file_the_app_under_developer_tools(self):
        tags = MANIFEST["tags"]
        for tag in tags:
            with self.subTest(tag=tag):
                self.assertRegex(tag, r"^[a-z0-9]+(-[a-z0-9]+)*$")
        self.assertEqual(len(set(tags)), len(tags))
        self.assertFalse(EARLIER_TAGS & set(tags), "a tag of an earlier category files the app there")
        self.assertTrue(DEVELOPER_TAGS & set(tags))

    def test_the_listing_is_told_in_plain_text(self):
        self.assertEqual(MANIFEST["displayName"], MANIFEST["displayName"].strip())
        self.assertLessEqual(len(MANIFEST["displayName"]), 40)  # the store's row cuts a long name short
        description = MANIFEST["description"]
        self.assertLessEqual(len(description), 1000)
        self.assertNotRegex(description, r"[`*_#\[\]\n]")  # the store shows it as written, not as Markdown
        self.assertTrue(description.isascii(), "the base listing is the English one; other languages go under l10n")
        highlights = MANIFEST["highlights"]
        self.assertTrue(1 <= len(highlights) <= 12)
        for line in highlights:
            with self.subTest(highlight=line):
                self.assertTrue(0 < len(line) <= 300)
                self.assertTrue(line.isascii())

    def test_each_language_keeps_inside_what_the_store_reads(self):
        for locale, listing in MANIFEST["l10n"].items():
            with self.subTest(locale=locale):
                self.assertRegex(locale, r"^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$")
                # One key the store does not know, or one value too long, and it drops the whole language.
                self.assertLessEqual(set(listing), {*L10N_LIMITS, "highlights"})
                # The store reads a language that leaves a key out. What is there keeps to its length.
                for key, limit in L10N_LIMITS.items():
                    if key in listing:
                        self.assertTrue(0 < len(listing[key]) <= limit, key)
                lines = listing.get("highlights", [])
                self.assertLessEqual(len(lines), 12)
                for line in lines:
                    self.assertTrue(0 < len(line) <= 300)

    def test_the_japanese_listing_says_as_much_as_the_english_one(self):
        listing = MANIFEST["l10n"]["ja"]
        self.assertEqual(set(listing), {*L10N_LIMITS, "highlights"})
        self.assertEqual(len(listing["highlights"]), len(MANIFEST["highlights"]))

    def test_the_page_is_named_as_the_app_is(self):
        self.assertEqual(MANIFEST["ui"]["pages"][0]["label"], MANIFEST["displayName"])
        self.assertEqual(MANIFEST["l10n"]["ja"]["pageLabel"], MANIFEST["l10n"]["ja"]["displayName"])
        # The page's own heading is the Japanese name.
        page = (ROOT / "ui" / "src" / "App.tsx").read_text(encoding="utf-8")
        self.assertIn(f'title="{MANIFEST["l10n"]["ja"]["displayName"]}"', page)

    def test_links_are_https_and_few(self):
        links = MANIFEST["links"]
        self.assertLessEqual(len(links), 6)
        for link in links:
            with self.subTest(link=link):
                self.assertEqual(set(link), {"label", "url"})
                self.assertTrue(1 <= len(link["label"]) <= 40)
                url = urlsplit(link["url"])
                self.assertEqual(url.scheme, "https")
                self.assertEqual(url.netloc, url.hostname)  # no name and no port in front of or behind the host

    def test_the_request_form_the_page_and_the_listing_open_is_there(self):
        # GitHub opens a form by its file name and fills a field in by its id; a wrong one opens an empty issue without a word.
        form = (ROOT / ".github" / "ISSUE_TEMPLATE" / "request.yml").read_text(encoding="utf-8")
        self.assertIn("    id: version\n", form)
        address = MANIFEST["links"][0]["url"] + "/issues/new"
        self.assertIn(address + "?template=request.yml", [link["url"] for link in MANIFEST["links"]])
        page = (ROOT / "ui" / "src" / "request.ts").read_text(encoding="utf-8")
        self.assertIn(f"'{address}'", page)
        self.assertIn("template: 'request.yml'", page)
        self.assertIn("query.set('version'", page)

    def test_the_licence_named_is_the_one_shipped(self):
        self.assertEqual(MANIFEST["license"], "MIT")
        self.assertTrue((ROOT / "LICENSE").read_text(encoding="utf-8").startswith("MIT License"))

    def test_the_tool_the_page_can_do_without_is_named_as_one(self):
        # Kiro Crew looks for these when the app is installed and says which are missing; a miss does not stop the install.
        # `aidlc` is not under `commands`: the page reads and answers without it.
        self.assertEqual(MANIFEST["dependencies"], {"optionalCommands": ["aidlc"]})
        tool = (ROOT / "backend" / "aidlc_cli.py").read_text(encoding="utf-8")
        self.assertIn('shutil.which("aidlc")', tool)
        # The README names the two places the backend looks in.
        self.assertIn('USUAL_PLACES = ("~/.local/bin/aidlc",)', tool)
        self.assertIn("on the `PATH`, or at `~/.local/bin/aidlc`", (ROOT / "README.md").read_text(encoding="utf-8"))

    def test_the_store_card_says_the_page_is_in_japanese(self):
        # The card shows the first sentence only, cut at 200 characters.
        first = MANIFEST["description"].split(". ")[0] + "."
        self.assertLessEqual(len(first), 200)
        self.assertIn("Japanese", first)

    def test_the_oldest_kiro_crew_it_runs_on_is_a_release(self):
        self.assertRegex(MANIFEST["minKiroCrewVersion"], r"^\d+\.\d+\.\d+$")

    def test_the_readme_says_the_app_runs_code_and_what_trust_it_needs(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn(MANIFEST["backend"]["entryPoint"], readme)
        # The tool the backend starts runs git itself while it sets a project up: the README says so, not "no git".
        self.assertIn("`aidlc` in turn runs `git` in the project", readme)
        for query in ("`git check-ignore`", "`git rev-parse`"):
            with self.subTest(query=query):
                self.assertIn(query, readme)
        self.assertNotIn("no test, no server and no git", readme)
        # Every command the backend can start asks for JSON; the README leans on that (aidlc runs less git then).
        tool = (ROOT / "backend" / "aidlc_cli.py").read_text(encoding="utf-8")
        self.assertIn('PLAN = (("config", "--harness"), ("--dry-run", "--yes", "--json"))', tool)
        self.assertIn('INSTALL = (("config", "--harness"), ("--plan-token",), ("--yes", "--json"))', tool)
        for said in ("app_execution_denied", "agent.apps_allow_third_party", "Trusting this one app is enough"):
            with self.subTest(said=said):
                self.assertIn(said, readme)
        self.assertIn(f'Kiro Crew {MANIFEST["minKiroCrewVersion"]} or later', readme)

    def test_the_readme_says_what_set_up_writes_that_the_dry_run_leaves_out(self):
        readme = " ".join((ROOT / "README.md").read_text(encoding="utf-8").split())
        self.assertIn("`aidlc/active-memory/`", readme)
        self.assertNotIn("Only what you looked at is written", readme)
        self.assertNotIn("none of your own files is replaced", readme)
        self.assertIn("an `.md` file of yours in it, or in its `phases/` folder, is replaced or removed", readme)
        self.assertIn("A copy of the `aidlc` program alone is not enough", readme)

    def test_the_readme_does_not_enable_from_a_terminal_before_the_app_is_trusted(self):
        # `kirocrew app enable` refuses an app that is not trusted yet: the steps trust it in the dashboard first.
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        install = readme[readme.index("## Install"):readme.index("### The app runs code on your machine")]
        commands = "\n".join(re.findall(r"```bash\n(.*?)```", install, flags=re.S))
        self.assertIn(f"kirocrew app install {MANIFEST['links'][0]['url']}", commands)
        self.assertNotIn("app enable", commands)
        self.assertLess(install.index("asks you to trust it"), install.index(f"kirocrew app enable {NAME}"))


if __name__ == "__main__":
    unittest.main()
