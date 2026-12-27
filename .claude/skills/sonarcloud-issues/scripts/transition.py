#!/usr/bin/env python3
"""
Cambia lo stato delle issue aperte di una regola (accept, falsepositive, reopen).
Senza --apply mostra soltanto cosa toccherebbe.

  python3 transition.py --rule typescript:S9379 --to accept --comment "..." [--apply]
"""
import argparse
import base64
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sonar_common import API, load_env, get_token, resolve_project_key, search_issues  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description="Transizione di issue SonarCloud")
    ap.add_argument("--rule", required=True)
    ap.add_argument("--to", required=True, choices=["accept", "falsepositive", "reopen"])
    ap.add_argument("--comment", required=True)
    ap.add_argument("--project")
    ap.add_argument("--repo", default=".")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    load_env()
    token = get_token()
    project = resolve_project_key(args.project, args.repo)
    params = {"componentKeys": project, "rules": args.rule}
    # reopen lavora sulle issue già chiuse, le altre transizioni su quelle aperte
    params["issueStatuses"] = "ACCEPTED,FALSE_POSITIVE" if args.to == "reopen" else "OPEN,CONFIRMED"
    issues = search_issues(params, token)["issues"]
    for i in issues:
        print(f"  {i['component'].split(':')[-1]}:{i.get('line', '')}")
    print(f"{len(issues)} issue di {args.rule} -> {args.to}")
    if not args.apply or not issues:
        print("(prova: aggiungi --apply per eseguire)")
        return

    # bulk_change accetta al massimo 500 issue per chiamata
    for start in range(0, len(issues), 500):
        change(issues[start:start + 500], args, token)


def change(issues, args, token):
    data = urllib.parse.urlencode({
        "issues": ",".join(i["key"] for i in issues),
        "do_transition": args.to,
        "comment": args.comment,
    }).encode()
    auth = base64.b64encode(f"{token}:".encode()).decode()
    req = urllib.request.Request(f"{API}/issues/bulk_change", data=data, headers={"Authorization": f"Basic {auth}"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            print(json.loads(r.read().decode()))
    except urllib.error.HTTPError as e:
        raise SystemExit(f"SonarCloud HTTP {e.code}: {e.read().decode(errors='replace')[:300]}")


if __name__ == "__main__":
    main()
