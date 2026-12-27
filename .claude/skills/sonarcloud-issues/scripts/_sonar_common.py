"""
Helper condivisi per la skill sonarcloud-issues.
Solo stdlib (urllib) — nessuna dipendenza pip.

Il token sta in chiaro nel .env della skill (escluso da git) o nella variabile SONAR_TOKEN.
"""
import base64
import json
import os
import urllib.parse
import urllib.request
import urllib.error
from pathlib import Path

API = "https://sonarcloud.io/api"

SKILL_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ENV_FILE = SKILL_ROOT / ".env"

def load_env(env_file: Path = DEFAULT_ENV_FILE):
    """Carica le variabili dal .env nella process env (senza sovrascrivere quelle già presenti)."""
    if not env_file.exists():
        return
    for line in env_file.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        key, val = key.strip(), val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


def get_token() -> str:
    token = os.getenv("SONAR_TOKEN")
    if not token:
        raise SystemExit(
            f"SONAR_TOKEN mancante: mettilo in {DEFAULT_ENV_FILE}"
        )
    return token


def resolve_project_key(explicit: str = None, repo_path: str = ".") -> str:
    """Risolve la project key SonarCloud SENZA hardcodarla:
    1) --project esplicito;
    2) sonar.projectKey dal file sonar-project.properties del repo;
    3) derivata dal git remote come <org>_<repo> (convenzione SonarCloud auto-analysis),
       dove org = SONAR_ORG (se impostata) altrimenti l'owner del remote.
    """
    if explicit:
        return explicit
    import re
    import subprocess
    p = Path(repo_path)
    prop = p / "sonar-project.properties"
    if prop.exists():
        for line in prop.read_text().splitlines():
            s = line.strip()
            if s.startswith("sonar.projectKey"):
                return s.split("=", 1)[1].strip()
    try:
        url = subprocess.check_output(
            ["git", "-C", str(p), "remote", "get-url", "origin"], text=True, stderr=subprocess.DEVNULL
        ).strip()
    except Exception:
        url = ""
    m = re.search(r"[:/]([^/]+)/([^/]+?)(?:\.git)?$", url)
    if m:
        owner, repo = m.group(1), m.group(2)
        org = os.getenv("SONAR_ORG") or owner
        return f"{org}_{repo}"
    raise SystemExit(
        "Project key non risolvibile: passa --project, oppure esegui --repo su un repo git "
        "(con sonar-project.properties o remote origin)."
    )


def sonar_get(path: str, params: dict, token: str = None) -> dict:
    """GET su SonarCloud con Basic auth (username=token, password vuota). Ritorna JSON."""
    token = token or get_token()
    qs = urllib.parse.urlencode({k: v for k, v in params.items() if v not in (None, "")})
    url = f"{API}/{path.lstrip('/')}?{qs}"
    auth = base64.b64encode(f"{token}:".encode()).decode()
    req = urllib.request.Request(url, headers={"Authorization": f"Basic {auth}"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode(errors="replace")
        raise SystemExit(f"SonarCloud HTTP {e.code} su {path}: {body[:300]}")
    except urllib.error.URLError as e:
        raise SystemExit(f"Errore di rete verso SonarCloud: {e}")


def search_issues(params: dict, token: str) -> dict:
    """issues/search su tutte le pagine (500 a volta; SonarCloud non va oltre le prime 10.000)."""
    issues, page = [], 1
    while True:
        data = sonar_get("issues/search", {**params, "ps": 500, "p": page}, token)
        issues += data.get("issues", [])
        if len(issues) >= data.get("total", 0) or not data.get("issues") or page >= 20:
            data["issues"] = issues
            return data
        page += 1
