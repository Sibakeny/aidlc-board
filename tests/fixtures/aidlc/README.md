# Recorded `aidlc` output

What `aidlc` 2.11.3 printed, word for word, in throwaway folders. Folder paths
are rewritten to `/work/demo`.

| Files | State of the folder | Commands |
|---|---|---|
| `absent-*.json` | AI-DLC not set up | `aidlc config flags --show --json`, `aidlc config models --show --json` |
| `fresh-*.json` | Right after `aidlc config --harness claude --yes` | the same two |
| `chosen-*.json` | After `--default-scope poc` and `--preset minimal` | the same two |
| `version.json` | any | `aidlc version --json` |
