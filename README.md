# aidlc-board

A Kiro Crew app for [AI-DLC](https://github.com/awslabs/aidlc-workflows) (AI-Driven Development Life Cycle).
It shows AI-DLC's questions as a form, so a team can read and
answer them without opening the Markdown files. What it is for, and what comes
next, is in [docs/spec.md](docs/spec.md). The page itself is in Japanese.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/board-dark.png">
  <img alt="The board: what comes next, what waits for you, and how far the work has come" src="assets/screenshots/board-light.png">
</picture>

## What it does today

- The top of the page always says what comes next, in one line: it is your move
  (something waits for your answer, AI-DLC is not set up yet, there is
  nothing to build yet, or the chat you started work in stands still before
  AI-DLC has written a record), it is AI-DLC's move (a chat of the project is in a
  turn), or the work stands still, with a button that writes the message
  asking AI-DLC to go on. While AI-DLC works the page looks for the end of its
  turn and then reads the records again by itself. While a stage's questions
  lack answers the line says so, and the moment you write the last answer it
  says to tell AI-DLC.
- Pick a project. The page lists that project's AI-DLC question files
  (`aidlc/**/<stage>-questions.md`) and how many questions wait for an answer.
- Each question is a card: pick an option (several where the question says
  "select all that apply"), add free text, save.
- Saving rewrites that question's `[Answer]:` line and nothing else.
- The page shows how far the project's AI-DLC work has come: the stages this
  work runs, the ones its plan leaves out, how many are done, and the stage it
  is on now (or waits for approval on). A row of steps, phase by phase, marks
  where the work stands and names the stage that comes next; the full list of
  stages is under it. With several pieces of work, pick one.
- Read what AI-DLC wrote for each stage: the documents of a piece of work are
  listed by phase, unit and stage under their titles, and the one you pick is
  drawn as formatted text. Reviews are listed with them; question files and
  AI-DLC's own notes are listed when you ask for them.
- The page says how AI-DLC is set up in the project: set up or not, the default
  scope, the model preset, and each agent's model and effort.
- Where AI-DLC is not set up yet, set it up from the page: pick the AI tool it
  is for, look at what would be written, then press install. What you looked at
  is written, and beside it AI-DLC's own copies of its memory files under
  `aidlc/active-memory/`, which the dry run does not count (7 files with release
  2.11.3). AI-DLC keeps that folder for itself: an `.md` file of yours in it, or
  in its `phases/` folder, is replaced or removed. No other file of yours is.
- Pick the default scope and the model preset from a list and save: the `aidlc`
  tool records them in the project's settings.
- Write what you want to build and press start: the page opens a new chat on
  the project and sends your words there as your message, with the default
  scope you chose and the word that you answer in the question files. AI-DLC
  takes it from there, and its questions come back to this page.
- Follow the project's chats without leaving the page: the chat tab shows one
  of them with the dashboard's own chat part, where you can read and reply.
  For this the page asks for leave to read your chats and send in your name.
- See what AI-DLC waits for you to do: approve a stage whose documents are
  ready, answer its question before it builds from a code plan, answer what it
  asked in the chat (how you want to answer, whether its summary of your
  answers is right, a question of the stage), answer the questions it wrote
  for the stage, or tell it that every one of them is answered. The card of the summary question shows the summary itself, and
  the card of a stage opens that stage's document. Pick an answer, read the
  message the page wrote for you, change it if you like, and send it to your
  chat. AI-DLC reads it there as your reply. The app itself approves nothing.
  With no chat left on the project, the card opens a new one and asks AI-DLC
  there to go on; you answer once AI-DLC has asked again.
- Review where you read: a document of a stage that waits for approval is
  marked in the list, and the two answers (approve, ask for changes) are under
  its text.

- Send a request or a bug report: the link at the top right opens this
  repository's issue form on GitHub. You write and post it there with your own
  GitHub account, and anyone can read it. The app sends nothing itself; the
  link fills in the app's version and nothing about your project.

## How it is put together

| Part | Where | Job |
|---|---|---|
| Page | `ui/src/` | React. Built to `ui/dist/index.mjs`, which is committed: Kiro Crew loads that file. |
| Backend | `backend/server.py` | Listens on `127.0.0.1` only. Kiro Crew forwards `/apps/aidlc-board/api/<path>` to it as `/api/<path>`. |
| Question files | `backend/questions.py` | Reads a question file and changes one answer line. No file or network access of its own. |
| Project files | `backend/records.py` | Finds, reads and writes question files, and reads each piece of work's `aidlc-state.md` and its documents (the `.md` files under its phase folders), and for the work in hand AI-DLC's own copy of what it was begun with (`project-description.json`), only inside `<project>/aidlc/`. |
| What waits | `backend/approvals.py`, `backend/decisions.py`, `ui/src/approvals.ts`, `ui/src/ApprovalsView.tsx`, `ui/src/ReplyBox.tsx` | Reads what the work in hand waits for: stages whose box is `[?]`, the code plan question from two of AI-DLC's working files, the question asked in the chat and not yet answered from the work's audit log (`decisions.py`, which has no file or network access of its own), and whether every question of the stage is answered. Shown only in the shape read there. Nothing is written. The answer is a message the person sends to their own chat through the dashboard (`useHostSessions().send`, the path `=/api/chat`), never to a running turn and never through this app's backend. |
| Progress | `backend/progress.py` | Reads the text of an `aidlc-state.md`: each stage's box and plan, the phases, the current stage. No file or network access of its own. |
| Setup | `backend/aidlc_cli.py` | Runs the `aidlc` commands written in that file, in the project folder, without a shell: three that read the setup state, two that record a choice, and two that set AI-DLC up (a dry run, then that plan applied). The one word a request adds to a command is a value from a list in that file. The plan's token comes from `aidlc`'s own dry run, never from a request. The home folder, and a folder inside a project's `aidlc/` records, are refused. |
| Start and chat | `ui/src/chats.ts`, `ui/src/ChatView.tsx` | Opens a chat on the project (`POST /api/chat/slots`) and hands your words to the dashboard's chat. Finds the project's chats in the dashboard's list and shows one with the dashboard's own `ChatEmbed`. The page never sends your words or the chat's text to this app's backend. The page may call `/api/chat/slots` and the one path `=/api/chat`, and so not `/api/chat/mode`. |
| What comes next | `ui/src/next.ts`, `ui/src/GuideView.tsx` | Says whose move it is from what the page has read: what waits, the work in hand, the setup state, and whether one of the project's chats is in a turn (the dashboard's list of chats; nothing of a chat's text is read). While work is in hand, the setup, what the work was begun with and the start of new work are folded into one line under it. |
| Caller check | `backend/proxy_auth.py` | Accepts only requests Kiro Crew signed. Answering a question and running `aidlc` also need the person's own dashboard session, so an agent cannot do either through the app. |

The page gets `@kirocrew/app-sdk` and React from the dashboard at run time; they are not installed from npm.

## Check

One command says pass or fail. CI runs the same one.

```bash
bash scripts/check.sh
```

It type-checks, tests and builds the page, runs the Python tests, and validates the specs in `dev-agents/`.

`dev-agents/` holds the specs of the four review agents used while this app is worked on: code, AI-DLC behaviour, the page as a person meets it, and a new version as the App Store's maintainers meet it.
They are not part of the app: `app.json` lists no agent and no skill, so installing the app registers none.

The App Store installs the one commit its [catalog](https://github.com/kirodotdev/KiroCrewApps) names, so a new version reaches people only once a pull request there moves that commit.
Before opening one, run what the catalog's maintainers run:

```bash
python3 scripts/store_check.py
```

It clones the catalog and this repository into a temporary folder, runs the catalog's own tests and tools on the head of `main`, and lists what a person still has to read. It posts nothing.

## Install

It needs Kiro Crew 0.15.0 or later.
To set AI-DLC up in a project or change its settings from the page, AI-DLC's `aidlc` command-line tool has to be on the same machine:
on the `PATH`, or at `~/.local/bin/aidlc`, where AI-DLC's installer puts it by default on macOS and Linux.
Use AI-DLC's installer, as [AI-DLC's README](https://github.com/awslabs/aidlc-workflows) says: it also puts in place the files for each AI tool.
A copy of the `aidlc` program alone is not enough: set-up then stops with "harness … is not installed".
Reading and answering work without `aidlc`.

1. Install the app:

   ```bash
   kirocrew app install https://github.com/Sibakeny/aidlc-board
   ```

   From a clone, give the folder in place of the address: `kirocrew app install /path/to/aidlc-board`.

2. Enable it in the dashboard. On the Library page, open the app's ⋯ menu, open Details, and press Enable.
   Kiro Crew shows what the app may do and asks you to trust it: say yes. That trusts this one app, and enables it.

3. Open "AI-DLC Board" in the dashboard's sidebar, and pick a project.

In a terminal, `kirocrew app enable aidlc-board` enables an app that is already trusted.
Before that it is refused with `app_execution_denied`.

### The app runs code on your machine

The app has a backend, `backend/server.py`: a Python program that Kiro Crew starts on your machine.
It listens on `127.0.0.1` only. The app has no install script and no hook.

The backend starts one other program, the `aidlc` tool, in the project you pick. It starts it without a shell,
with arguments from a fixed list in `backend/aidlc_cli.py`: three commands read how the project is set up,
two record the scope and the model preset you pick, and two set AI-DLC up
(a dry run when you ask to see what would be written, then that plan applied when you press install).
The backend itself starts no other program. During set-up, `aidlc` in turn runs `git` in the project.
In the dry run and again in the install it runs `git check-ignore`,
to warn you when the project's own ignore rules would hide AI-DLC records that are meant to be committed;
`git rev-parse` follows when a rule matches one of those records. The other five commands run no git.
What `aidlc` runs is up to AI-DLC: this is what its release 2.11.3 was seen to run when started the way this app starts it.

Kiro Crew runs no code of a third-party app until you trust the app.
An app that is not trusted is refused with `app_execution_denied` in place of a working install.

Trusting this one app is enough. The setting "Trust every third-party app" (Settings → Security → Third-party apps,
`agent.apps_allow_third_party`) admits it as well, and every other app with it; this app does not need it.

## Store art

`app.json` lists what the App Store shows, all under `assets/`.

| File | What it is |
|---|---|
| `icon.svg`, `icon.png` | The icon. The PNG is the SVG drawn at 512 by 512, with no transparency. |
| `hero-light.svg`, `hero-dark.svg`, and a `.png` of each | The picture on store cards. One drawing in the two themes' colours. `app.json` names the PNGs, the SVGs drawn at 1600 by 900: the store's catalog takes no SVG. |
| `screenshots/` | The page as it is built from `ui/src/`, drawn with sample data and the dashboard's own stylesheet, 1200 wide. Buttons and badges come from the dashboard at run time; in these pictures a plain stand-in draws them. The script that drew them is not kept here: pictures taken from a running dashboard can take their place. |

## License

MIT. See [LICENSE](LICENSE).
