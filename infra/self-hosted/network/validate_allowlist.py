
#!/usr/bin/env python3
"""
SYS03 - Validate an institutional network allowlist.

Accepted format:
    allow 127.0.0.1;
    allow 10.8.0.0/16;
    deny all;

Comments (#) and blank lines are permitted.

The last active directive must be 'deny all;'.

A rule broader than /8 (IPv4) or /32 (IPv6), such as 0.0.0.0/0, is refused: it would
open the application to the whole Internet while the file still looks like an allowlist.
"""

import argparse
import ipaddress
import pathlib
import sys

# Widest network one rule may allow, per IP version
MIN_PREFIX = {4: 8, 6: 32}


def validate_allowlist(path: pathlib.Path) -> list[str]:
    errors = []
    directives = []
    seen_networks = set()

    try:
        content = path.read_text(encoding="utf-8")
    except OSError as exc:
        return [f"Cannot read configuration: {exc}"]

    for number, raw_line in enumerate(content.splitlines(), start=1):
        line = raw_line.split("#", 1)[0].strip()

        if not line:
            continue

        if line == "deny all;":
            directives.append(("deny", number))
            continue

        parts = line.split()

        if len(parts) != 2 or parts[0] != "allow" or not parts[1].endswith(";"):
            errors.append(
                f"Line {number}: invalid directive: {line!r}"
            )
            continue

        address = parts[1][:-1]

        try:
            network = ipaddress.ip_network(address, strict=False)
        except ValueError:
            errors.append(
                f"Line {number}: invalid IP address or CIDR: {address!r}"
            )
            continue

        if network.prefixlen < MIN_PREFIX[network.version]:
            errors.append(
                f"Line {number}: network too broad for an allowlist: {network} "
                f"(at most /{MIN_PREFIX[network.version]})"
            )
            continue

        normalized = str(network)

        if normalized in seen_networks:
            errors.append(
                f"Line {number}: duplicate network: {normalized}"
            )
            continue

        seen_networks.add(normalized)
        directives.append(("allow", number))

    deny_positions = [
        index
        for index, (directive, _) in enumerate(directives)
        if directive == "deny"
    ]

    if len(deny_positions) != 1:
        errors.append("Configuration must contain exactly one 'deny all;'.")

    elif deny_positions[0] != len(directives) - 1:
        errors.append("'deny all;' must be the final active directive.")

    if not any(directive == "allow" for directive, _ in directives):
        errors.append("Configuration must contain at least one allow rule.")

    return errors


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Validate SYS03 network allowlist."
    )
    parser.add_argument(
        "file",
        type=pathlib.Path,
        help="Path to allowed-clients.conf",
    )
    args = parser.parse_args()

    errors = validate_allowlist(args.file)

    if errors:
        print("INVALID allowlist:")
        for error in errors:
            print(f"  - {error}")
        return 1

    print("VALID allowlist")
    return 0


if __name__ == "__main__":
    sys.exit(main())
