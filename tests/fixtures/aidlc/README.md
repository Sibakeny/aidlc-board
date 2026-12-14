# Recorded `aidlc` output

What `aidlc` 2.11.3 printed, word for word, in throwaway folders. Folder paths
are rewritten to `/work/demo`.

| Files | State of the folder | Commands |
|---|---|---|
| `absent-*.json` | AI-DLC not set up | `aidlc config flags --show --json`, `aidlc config models --show --json` |
| `fresh-*.json` | Right after `aidlc config --harness claude --yes` | the same two |
| `chosen-*.json` | After `--default-scope poc` and `--preset minimal` | the same two |
| `version.json` | any | `aidlc version --json` |
| `set-scope.json` | Right after setup | `aidlc config flags --default-scope poc --project --yes --json` |
| `set-preset.json` | After the line above | `aidlc config models --preset minimal --project --yes --json` |
| `refused-scope.json` | The scope file of `workshop` moved out of the project | `aidlc config flags --default-scope workshop --project --yes --json` |
| `plan-install.json` | An empty folder | `aidlc config --harness claude --dry-run --yes --json` |
| `install.json` | The same folder, right after the line above | `aidlc config --harness claude --plan-token <the token of plan-install.json> --yes --json` |
| `plan-conflict.json` | A folder that holds a person's own `.claude/agents/aidlc-developer-agent.md` | `aidlc config --harness claude --dry-run --yes --json` (exit code 4) |
| `plan-changed.json` | A `.gitignore` written between the dry run and this | `aidlc config --harness claude --plan-token <token> --yes --json` (exit code 4) |

`set-scope.json` and `set-preset.json` leave the folder in the `chosen-*.json` state.
`install.json` leaves it in the `fresh-*.json` state. The dry runs and the two
refusals write nothing.
