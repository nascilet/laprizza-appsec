#!/usr/bin/env python3
"""SYS11 / SYS06 risk O1: every variable an operator must set is documented in infra/.env.example.

The server's /opt/laprizza/.env is written by hand from infra/.env.example. A variable
the code reads but the example does not list is missing on the server after the next
promotion, and the new version fails at start-up.

Checked:
  - variables the backend reads (process.env.X, destructuring of process.env, and
    string arguments of helpers that read process.env[name]);
  - ${VAR} interpolations in infra/docker-compose.yml.
Not required in the example:
  - variables Compose itself sets for a service (environment: KEY: value);
  - variables set by deploy.sh from deploy.conf (DEPLOY_SET).
A commented line "# VAR=..." counts as documented (optional variable).

Exit 1 if a variable is missing. Variables listed but never read are reported only.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ROOT / "infra" / ".env.example"
COMPOSE = ROOT / "infra" / "docker-compose.yml"
BACKEND_SRC = ROOT / "backend" / "src"

# Set by infra/self-hosted/deploy/deploy.sh (deploy.conf and the promoted commit), not by .env.
DEPLOY_SET = {"IMAGE_PREFIX", "IMAGE_TAG"}

NAME = r"[A-Z][A-Z0-9_]*"


def documented(text):
    return set(re.findall(rf"^\s*#?\s*({NAME})=", text, re.MULTILINE))


def compose_interpolated(text):
    return set(re.findall(rf"\$\{{({NAME})", text))


def compose_set(text):
    # KEY: value lines inside environment: blocks (upper-case keys only).
    return set(re.findall(rf"^\s+({NAME}):", text, re.MULTILINE))


def backend_read(src):
    names = set()
    for path in src.rglob("*.js"):
        code = path.read_text(encoding="utf-8")
        names.update(re.findall(rf"process\.env\.({NAME})", code))
        for block in re.findall(r"\{([^{}]*)\}\s*=\s*process\.env\b", code):
            names.update(re.findall(rf"\b({NAME})\b", block))
        if "process.env[" in code:
            names.update(re.findall(rf"\w+\(\s*['\"]({NAME})['\"]", code))
    return names


def main():
    example = documented(EXAMPLE.read_text(encoding="utf-8"))
    compose = COMPOSE.read_text(encoding="utf-8")
    set_by_compose = compose_set(compose)

    required = {
        "backend": backend_read(BACKEND_SRC) - set_by_compose,
        "docker-compose.yml": compose_interpolated(compose) - DEPLOY_SET,
    }

    missing = {where: sorted(names - example) for where, names in required.items()}
    unused = sorted(example - set().union(*required.values()))

    for name in unused:
        print(f"note: {name} is in infra/.env.example but no checked file reads it")

    failed = False
    for where, names in missing.items():
        for name in names:
            print(f"error: {name} is read by {where} but missing from infra/.env.example")
            failed = True

    if failed:
        print("Add each variable to infra/.env.example (commented if optional) and to /opt/laprizza/.env.")
        return 1

    total = len(set().union(*required.values()))
    print(f"ok: all {total} variables read by the backend and Compose are in infra/.env.example")
    return 0


if __name__ == "__main__":
    sys.exit(main())
