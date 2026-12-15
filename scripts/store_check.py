#!/usr/bin/env python3
"""What the Kiro Crew App Store's maintainers run on an update of this app, run before asking them.

    python3 scripts/store_check.py [commit]        (default: the head of main on GitHub)

It clones the store's catalog and this app into a new folder that is deleted at the end, moves the app's pin there to
the commit, and runs the catalog's own tests and tools on it. Nothing is pushed, posted or installed.
Exit status 0: every check passed. What needs a person's judgement is printed under "To read".
Needs network, git, and Python 3.12 or later. Not part of scripts/check.sh: it reads other repositories.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import venv
from pathlib import Path

CATALOG = "https://github.com/kirodotdev/KiroCrewApps.git"
APP = "aidlc-board"
REGISTRY = "catalog/official-registry.json"
# What an install writes on one machine, and programs already built: neither belongs in the repository.
MACHINE_FILES = {".app_secret", "installed.json", "app-crons.json"}
BUILT = {".so", ".dylib", ".dll", ".exe", ".node", ".wasm", ".pyc", ".whl", ".zip", ".tar", ".gz"}
SUMMARY_LIMIT = 200  # the store shows the description's first sentence, cut here

# Run by the catalog's Python: builds this app's store entry as the catalog's publisher does.
BAKE = """
import json, sys
from datetime import datetime, timezone
sys.path.insert(0, "tools")
import publish as p
doc = json.load(open(sys.argv[1], encoding="utf-8"))
doc = {"apps": [app for app in doc["apps"] if app["name"] == sys.argv[2]]}
found = p.Findings()
art = [kind(p.fetch_blob, p.blob_size) for kind in (p.IconAssets, p.HeroAssets, p.HeroDetailAssets, p.ScreenshotAssets)]
built = p.build_registry(doc, p.resolve_pin, p.fetch_manifest, datetime.now(timezone.utc), found, *art, None,
                         commit_dater=p.fetch_commit_date)
p.check_schema(built, p.SCHEMA_DIR / "official-registry.schema.json", "published registry", found)
print(json.dumps({"entry": built["apps"][0], "errors": found.errors, "warnings": found.warnings}))
"""


def named_files(manifest: dict) -> list[str]:
    """Every file of the repository that app.json names."""
    ui = manifest.get("ui") or {}
    setup = manifest.get("setup") or {}
    files = [manifest.get(key) for key in ("iconPath", "heroImage", "heroImageDark")]
    files += manifest.get("screenshots") or []
    files += manifest.get("screenshotsDark") or []
    files.append((manifest.get("backend") or {}).get("entryPoint"))
    files += [f"{skill}/SKILL.md" for skill in manifest.get("skills") or []]
    files += [setup.get("onInstall"), setup.get("onUninstall")]
    inside_ui = [ui.get("entry")]
    for page in ui.get("pages") or []:
        inside_ui += [page.get("iconUrl"), page.get("entryPoint")]
    return [path for path in files if path] + [f"ui/{path}" for path in inside_ui if path]


def out_of_place(files: list[str]) -> list[str]:
    """The files that an install writes, or that are built programs."""
    return [f for f in files if f.startswith("data/") or Path(f).name in MACHINE_FILES or Path(f).suffix in BUILT]


def number(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.split("."))


def changed_keys(old: dict, new: dict) -> list[str]:
    return sorted(key for key in old.keys() | new.keys() if old.get(key) != new.get(key))


class Report:
    def __init__(self) -> None:
        self.failed = 0

    def check(self, what: str, ok: bool, detail: str = "") -> None:
        self.failed += not ok
        print(f"{'ok  ' if ok else 'FAIL'}  {what}{': ' + detail if detail else ''}", flush=True)


def run(args: list, cwd: Path) -> subprocess.CompletedProcess:
    return subprocess.run([str(a) for a in args], cwd=cwd, capture_output=True, text=True, encoding="utf-8")


def must(args: list, cwd: Path) -> str:
    """The output of a command that the rest cannot go on without."""
    done = run(args, cwd)
    if done.returncode:
        sys.exit(f"stopped: {' '.join(map(str, args))}\n{done.stdout}{done.stderr}")
    return done.stdout


def outcome(done: subprocess.CompletedProcess) -> str:
    """The last line of a run that passed. Of one that failed, the last few: the reason stands above the closing line."""
    lines = (done.stdout + done.stderr).strip().splitlines()
    return "\n        ".join(lines[-8:]) if done.returncode else "".join(lines[-1:])


def main(argv: list[str]) -> int:
    if len(argv) > 2 or (len(argv) == 2 and argv[1].startswith("-")):
        print(__doc__)
        return 2
    report = Report()
    with tempfile.TemporaryDirectory(prefix="store-check-") as made:
        work = Path(made)
        catalog, app = work / "catalog", work / "app"
        must(["git", "clone", "-q", "--depth", "1", CATALOG, catalog], work)
        registry = catalog / REGISTRY
        before = registry.read_text(encoding="utf-8")
        row = next((a for a in json.loads(before)["apps"] if a["name"] == APP), None)
        if row is None:
            sys.exit(f"stopped: the catalog does not list {APP}")
        url, old = row["source"]["url"], row["source"]["ref"]
        # Read from another repository: an address and a commit, and nothing git could take for something else.
        if not url.startswith("https://") or not re.fullmatch(r"[0-9a-f]{40}", old):
            sys.exit(f"stopped: the catalog's entry is not an https address and a commit: {url} {old}")

        # From GitHub and not from this folder: the store installs what is there.
        must(["git", "clone", "-q", url, app], work)
        asked = argv[1] if len(argv) == 2 else "origin/main"
        new = must(["git", "rev-parse", "--verify", f"{asked}^{{commit}}"], app).strip()
        must(["git", "checkout", "-q", new], app)
        print(f"{APP}: {old[:7]} -> {new[:7]}\n")
        on_main = run(["git", "merge-base", "--is-ancestor", new, "origin/main"], app).returncode == 0
        report.check("the commit is on main", on_main)
        follows = run(["git", "merge-base", "--is-ancestor", old, new], app).returncode == 0
        report.check("it comes after the commit the store has now", follows and old != new)

        was = json.loads(must(["git", "show", f"{old}:app.json"], app))
        now = json.loads((app / "app.json").read_text(encoding="utf-8"))
        report.check("the version goes up", number(now["version"]) > number(was["version"]), f"{was['version']} -> {now['version']}")
        tracked = must(["git", "ls-files", "-z"], app).split("\0")[:-1]
        named = named_files(now)
        missing = sorted(set(named) - set(tracked))
        report.check("every file app.json names is committed", not missing, ", ".join(missing) or f"{len(named)} files")
        ignored = [f for f in named if run(["git", "check-ignore", "-q", "--no-index", f], app).returncode == 0]
        report.check("none of them is in .gitignore", not ignored, ", ".join(ignored))
        strays = out_of_place(tracked)
        report.check("no built program and no file of one machine", not strays, ", ".join(strays))
        first = now["description"].split(". ")[0]
        report.check(f"the description's first sentence fits {SUMMARY_LIMIT} characters", len(first) < SUMMARY_LIMIT, str(len(first)))

        registry.write_text(before.replace(old, new), encoding="utf-8")
        (work / "base.json").write_text(before, encoding="utf-8")
        venv.create(work / "venv", with_pip=True)
        python = work / "venv" / ("Scripts" if os.name == "nt" else "bin") / "python"
        must([python, "-m", "pip", "install", "-q", "-r", "tools/requirements.txt", "pytest"], catalog)
        for what, args in (
            ("the catalog's tests", ["-m", "pytest", "tests/", "-q"]),
            ("validate.py --stable-kiro-crew", ["tools/validate.py", "--stable-kiro-crew"]),
            ("format.py --check", ["tools/format.py", "--check"]),
        ):
            done = run([python, *args], catalog)
            about_us = [line for line in done.stdout.splitlines() if "warning" in line and APP in line]
            report.check(what, done.returncode == 0 and not about_us, "; ".join(about_us) or outcome(done))
        touched = json.loads(must([python, "tools/changed_entries.py", "--base", work / "base.json", "--head", registry], catalog))
        report.check("no other app's entry changes", [t["name"] for t in touched] == [APP])
        done = run([python, "-c", BAKE, registry, APP], catalog)
        if done.returncode:
            report.check("the store entry builds", False, outcome(done))
        else:
            built = json.loads(done.stdout.splitlines()[-1])
            said = built["errors"] + built["warnings"]
            report.check("the store entry builds with no error and no warning", not said, "; ".join(said))
            entry = built["entry"]
            shots = len(entry.get("screenshotRefs") or [])
            art = f"icon {'iconRef' in entry}, hero {'heroRef' in entry}, {shots} screenshots"
            whole = "iconRef" in entry and "heroRef" in entry and shots == len(now.get("screenshots") or [])
            report.check("the icon, the hero and every screenshot are in it", whole, art)

        print("\nTo read (no program can judge these):")
        tags = must(["git", "tag", "--points-at", new], app).split()
        print(f"- tag on the commit: {', '.join(tags) or 'none'}")
        print(f"- app.json changed in: {', '.join(changed_keys(was, now))}")
        for key in ("permissions", "backend", "setup", "dependencies", "minKiroCrewVersion"):
            print(f"  {key}: {'CHANGED' if was.get(key) != now.get(key) else 'same'}")
        print(f"- the catalog's note, which must still be true: {row.get('note')}")
        print(f"- the changes: {url.removesuffix('.git')}/compare/{old[:7]}...{new[:7]}")
        print(must(["git", "diff", "--stat", f"{old}..{new}"], app))
    print(f"{report.failed} check(s) failed" if report.failed else "every check passed")
    return 1 if report.failed else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
