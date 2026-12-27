#!/usr/bin/env python3
"""
Legge le issue (e opzionalmente il Quality Gate) di un progetto su SonarCloud per una PR o un branch.

Uso:
  python3 list_issues.py --pr 36
  python3 list_issues.py --branch develop
  python3 list_issues.py --pr 36 --project <org>_<altro-repo> --gate
  python3 list_issues.py --pr 36 --json

Project key: --project, oppure ricavata dal repo (--repo).
Mostra solo issue NON risolte (le "New issues" della PR/branch). Token in .env (SONAR_TOKEN).
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sonar_common import load_env, get_token, resolve_project_key, search_issues, sonar_get  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description="Issue SonarCloud per PR o branch")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--pr", help="Numero della pull request")
    g.add_argument("--branch", help="Nome del branch")
    ap.add_argument("--project", help="Project key esplicita (override). Se omessa, risolta da --repo.")
    ap.add_argument("--repo", default=".", help="Path del repo per risolvere la project key "
                                                "(sonar-project.properties o git remote). Default: cwd.")
    ap.add_argument("--resolved", action="store_true", help="Includi anche le risolte (default: solo aperte)")
    ap.add_argument("--gate", action="store_true", help="Mostra anche lo stato del Quality Gate")
    ap.add_argument("--json", action="store_true", help="Output JSON grezzo")
    args = ap.parse_args()

    load_env()
    token = get_token()
    project = resolve_project_key(args.project, args.repo)

    scope = {"pullRequest": args.pr} if args.pr else {"branch": args.branch}
    scope_label = f"PR #{args.pr}" if args.pr else f"branch {args.branch}"

    params = {
        "componentKeys": project,
        "resolved": "false" if not args.resolved else None,
        **scope,
    }
    data = search_issues(params, token)
    issues = data.get("issues", [])

    if args.json:
        print(json.dumps(data, indent=2, ensure_ascii=False))
        return

    print(f"🔎 SonarCloud — {project} — {scope_label}")
    if args.gate:
        gate = sonar_get("qualitygates/project_status", {"projectKey": project, **scope}, token)
        st = gate.get("projectStatus", {}).get("status", "?")
        icon = {"OK": "✅", "ERROR": "❌", "WARN": "⚠️"}.get(st, "•")
        print(f"Quality Gate: {icon} {st}")

    print(f"Issue{'' if args.resolved else ' aperte (New)'}: {data.get('total', len(issues))}\n")
    if not issues:
        print("  (nessuna issue)")
        return

    sev_order = {"BLOCKER": 0, "CRITICAL": 1, "MAJOR": 2, "MINOR": 3, "INFO": 4}
    for i in sorted(issues, key=lambda x: sev_order.get(x.get("severity", ""), 9)):
        comp = i.get("component", "").split(":")[-1]
        line = i.get("line", "")
        print(f"  [{i.get('severity','?')}/{i.get('type','?')}] {comp}:{line}")
        print(f"      {i.get('message','')}")
        print(f"      rule={i.get('rule','')}  effort={i.get('effort','')}  key={i.get('key','')}")
        print()


if __name__ == "__main__":
    main()
