#!/usr/bin/env python3
"""Send every scanner report of a pipeline run to DefectDojo.

Each report is *re-imported* (API v2 /reimport-scan/) into its own test of one
engagement, so DefectDojo keeps a single history per tool: findings that are no
longer reported are closed, new ones are opened, and duplicates are merged.
Product, engagement and tests are created on the first run.

Only the Python standard library is used, so it runs on any CI image.

    python3 security/defectdojo/upload_reports.py \\
        --url http://localhost:8081 --token <api v2 token> \\
        --reports security/reports --product LaPrizza --engagement "CI/CD main"

URL and token may also come from DEFECTDOJO_URL and DEFECTDOJO_TOKEN.
"""

import argparse
import fnmatch
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.request
import uuid
from pathlib import Path

# Report file name pattern -> (DefectDojo scan type, test title).
# "{stem}" in the title is replaced by the file name without extension, so the
# Trivy scan of each image gets a test of its own.
PARSERS = [
    ("semgrep.json", "Semgrep JSON Report", "SAST - Semgrep"),
    ("gitleaks.json", "Gitleaks Scan", "Secrets - gitleaks"),
    ("npm-audit-*.json", "NPM Audit v7+ Scan", "SCA - {stem}"),
    ("dependency-check-report.xml", "Dependency Check Scan", "SCA - OWASP Dependency-Check"),
    ("trivy-config.json", "Trivy Scan", "IaC - Trivy misconfiguration"),
    ("trivy-*.json", "Trivy Scan", "Containers - {stem}"),
    ("baseline.xml", "ZAP Scan", "DAST - ZAP baseline (SPA)"),
    ("api-scan.xml", "ZAP Scan", "DAST - ZAP API scan"),
]


def parser_for(path):
    for pattern, scan_type, title in PARSERS:
        if fnmatch.fnmatch(path.name, pattern):
            return scan_type, title.format(stem=path.stem)
    return None


def multipart(fields, file_field, file_path):
    """Encodes a multipart/form-data body (fields plus one file)."""
    boundary = uuid.uuid4().hex
    lines = []

    for name, value in fields.items():
        lines += [
            f"--{boundary}".encode(),
            f'Content-Disposition: form-data; name="{name}"'.encode(),
            b"",
            str(value).encode(),
        ]

    content_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
    lines += [
        f"--{boundary}".encode(),
        f'Content-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"'.encode(),
        f"Content-Type: {content_type}".encode(),
        b"",
        file_path.read_bytes(),
        f"--{boundary}--".encode(),
        b"",
    ]

    return b"\r\n".join(lines), f"multipart/form-data; boundary={boundary}"


def reimport(args, path, scan_type, title):
    fields = {
        "scan_type": scan_type,
        "test_title": title,
        "product_type_name": args.product_type,
        "product_name": args.product,
        "engagement_name": args.engagement,
        "auto_create_context": "true",
        "deduplication_on_engagement": "true",
        # A finding missing from the new report is fixed: close it.
        "close_old_findings": "true",
        "minimum_severity": "Info",
        "active": "true",
        "verified": "false",
    }
    for name, value in (
        ("commit_hash", args.commit),
        ("branch_tag", args.branch),
        ("build_id", args.build),
        ("version", args.commit[:12] if args.commit else None),
    ):
        if value:
            fields[name] = value

    body, content_type = multipart(fields, "file", path)
    request = urllib.request.Request(
        f"{args.url.rstrip('/')}/api/v2/reimport-scan/",
        data=body,
        method="POST",
        headers={"Authorization": f"Token {args.token}", "Content-Type": content_type},
    )

    with urllib.request.urlopen(request, timeout=300) as response:
        return json.load(response)


def summary(result):
    """Changes of a re-import (delta), or the totals of a test's first import."""
    statistics = result.get("statistics") or {}
    delta = statistics.get("delta") or {}
    parts = []
    for change in ("created", "closed", "reactivated", "untouched"):
        total = ((delta.get(change) or {}).get("total") or {}).get("total")
        if total:
            parts.append(f"{total} {change}")
    if not delta:
        active = ((statistics.get("after") or {}).get("total") or {}).get("active", 0)
        parts.append(f"first import, {active} active")
    return ", ".join(parts) or "no findings"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--url", default=os.environ.get("DEFECTDOJO_URL"))
    parser.add_argument("--token", default=os.environ.get("DEFECTDOJO_TOKEN"))
    parser.add_argument("--reports", type=Path, required=True, help="folder searched recursively")
    parser.add_argument("--product", default="LaPrizza")
    parser.add_argument("--product-type", default="Web Applications")
    parser.add_argument("--engagement", default="CI/CD")
    parser.add_argument("--commit")
    parser.add_argument("--branch")
    parser.add_argument("--build")
    args = parser.parse_args()

    if not args.url or not args.token:
        parser.error("--url and --token (or DEFECTDOJO_URL and DEFECTDOJO_TOKEN) are required")

    reports = sorted(p for p in args.reports.rglob("*") if p.is_file() and parser_for(p))
    if not reports:
        print(f"no known report under {args.reports}", file=sys.stderr)
        return 1

    failures = 0
    for path in reports:
        scan_type, title = parser_for(path)
        try:
            result = reimport(args, path, scan_type, title)
            print(f"ok    {title:<45} {path.name}: {summary(result)}")
        except urllib.error.HTTPError as error:
            failures += 1
            detail = error.read().decode(errors="replace")[:300]
            print(f"FAIL  {title:<45} {path.name}: HTTP {error.code} {detail}", file=sys.stderr)
        except (urllib.error.URLError, TimeoutError) as error:
            failures += 1
            print(f"FAIL  {title:<45} {path.name}: {error}", file=sys.stderr)

    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
