---
name: sonarcloud-issues
description: >-
  Use when the user wants to read SonarCloud analysis results — the New issues
  (code smells, bugs, vulnerabilities) or the Quality Gate — for a pull request or
  a branch. Triggers on requests like "che issue ha sonar sulla PR <n>", "le New
  issues di sonarcloud", "controlla sonar sul branch <name>", "quality gate della
  PR". Reads SonarCloud via API token; input is a PR number or a branch. Can also
  mark issues as accepted / false positive (writes), only when the user asks.
---

# sonarcloud-issues

Reads from **SonarCloud** the issues (and the Quality Gate) of a project for a
**PR** or a **branch**, so they can be fixed. Stdlib only (urllib), no pip
dependencies.

Credentials in `.claude/skills/sonarcloud-issues/.env`
(account-wide data only, **no project key**):
- `SONAR_TOKEN` — SonarCloud user token (Account → Security). Auth = HTTP Basic, username=token.  
## Script

`scripts/list_issues.py` — lists the issues for a PR or branch.
- `--pr <number>` **or** `--branch <name>` (one required).
- explicit `--project <key>` (override) **or** `--repo <path>` to resolve it from the repo (default: cwd).
- `--resolved` to include resolved issues too (default: open only = the "New issues").
- `--gate` to also show the Quality Gate status.
- `--json` for raw output.

Examples:
```bash
cd .claude/skills/sonarcloud-issues
python3 scripts/list_issues.py --pr 36 --repo . --gate
python3 scripts/list_issues.py --branch develop --repo /path/to/repo
python3 scripts/list_issues.py --pr 12 --project <org>_<altro-repo>
```

Output: for each issue `[SEVERITY/TYPE] file:line`, message, `rule`/`effort`/`key`.
Sorted by severity (BLOCKER→INFO). Useful for the loop "read the PR's New issues
→ fix them → re-verify".

## Cambiare stato (scrive su SonarCloud)

`scripts/transition.py --rule <repo:key> --to accept|falsepositive|reopen --comment "…" [--apply]`
agisce su tutte le issue di quella regola nel progetto. Senza `--apply` è una prova.
Solo su richiesta dell'utente; serve il permesso *Administer Issues*.
