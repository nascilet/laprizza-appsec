#!/usr/bin/env python3
"""SYS02 / SYS03 - Edge cases of the allowlist format and the versioned policy."""

import pathlib
import subprocess
import sys
import tempfile
import unittest

from validate_allowlist import validate_allowlist

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parent.parent
REPOSITORY_POLICY = REPO / "frontend" / "network" / "allowed-clients.conf"
NGINX_CONF = REPO / "infra" / "proxy" / "nginx" / "proxy.conf"


class AllowlistEdgeCases(unittest.TestCase):

    def validate(self, content):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "allowlist.conf"
            path.write_text(content, encoding="utf-8")
            return validate_allowlist(path)

    def test_allow_all_is_rejected(self):
        # Only addresses or networks may be allowed; "all" would open the site.
        self.assertTrue(self.validate("allow all;\ndeny all;\n"))

    def test_deny_of_a_single_address_is_not_part_of_the_format(self):
        self.assertTrue(self.validate("allow 127.0.0.1;\ndeny 10.0.0.1;\ndeny all;\n"))

    def test_missing_semicolon_is_rejected(self):
        self.assertTrue(self.validate("allow 127.0.0.1\ndeny all;\n"))

    def test_hostnames_are_rejected(self):
        self.assertTrue(self.validate("allow vs713.dei.isep.ipp.pt;\ndeny all;\n"))

    def test_invalid_prefix_length_is_rejected(self):
        self.assertTrue(self.validate("allow 10.8.0.0/33;\ndeny all;\n"))

    def test_invalid_ipv6_is_rejected(self):
        self.assertTrue(self.validate("allow 2001:db8:::1;\ndeny all;\n"))

    def test_networks_are_compared_after_normalisation(self):
        errors = self.validate("allow 10.8.0.0/16;\nallow 10.8.5.1/16;\ndeny all;\n")
        self.assertTrue(any("duplicate" in error for error in errors))

    def test_two_deny_all_are_rejected(self):
        self.assertTrue(self.validate("allow 127.0.0.1;\ndeny all;\ndeny all;\n"))

    def test_deny_all_alone_is_rejected(self):
        errors = self.validate("deny all;\n")
        self.assertTrue(any("at least one allow" in error for error in errors))

    def test_extra_spaces_and_comments_are_accepted(self):
        self.assertEqual(
            self.validate("  allow   127.0.0.1;   # health check\n\n# VPN\n  deny all;  \n"),
            [],
        )

    def test_unreadable_file_is_reported(self):
        errors = validate_allowlist(pathlib.Path("/nonexistent/allowlist.conf"))
        self.assertEqual(len(errors), 1)
        self.assertIn("Cannot read", errors[0])

    def test_error_messages_identify_the_line(self):
        errors = self.validate("allow 127.0.0.1;\nallow nope;\ndeny all;\n")
        self.assertTrue(any(error.startswith("Line 2:") for error in errors))


class CommandLine(unittest.TestCase):

    def run_validator(self, content):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "allowlist.conf"
            path.write_text(content, encoding="utf-8")
            return subprocess.run(
                [sys.executable, str(HERE / "validate_allowlist.py"), str(path)],
                capture_output=True, text=True, check=False,
            )

    def test_valid_file_exits_with_zero(self):
        result = self.run_validator("allow 127.0.0.1;\ndeny all;\n")
        self.assertEqual(result.returncode, 0)
        self.assertIn("VALID", result.stdout)

    def test_invalid_file_exits_with_one_and_lists_the_problems(self):
        result = self.run_validator("allow 999.0.0.1;\n")
        self.assertEqual(result.returncode, 1)
        self.assertIn("INVALID", result.stdout)
        self.assertIn("999.0.0.1", result.stdout)


class VersionedPolicy(unittest.TestCase):
    """The policy shipped with the SPA image (SYS02)."""

    def test_repository_policy_is_valid(self):
        self.assertEqual(validate_allowlist(REPOSITORY_POLICY), [])

    def test_repository_policy_keeps_the_local_health_check(self):
        lines = [line.split("#", 1)[0].strip() for line in REPOSITORY_POLICY.read_text().splitlines()]
        self.assertIn("allow 127.0.0.1;", lines)

    def test_repository_policy_denies_everything_else(self):
        active = [
            line.split("#", 1)[0].strip()
            for line in REPOSITORY_POLICY.read_text().splitlines()
            if line.split("#", 1)[0].strip()
        ]
        self.assertEqual(active[-1], "deny all;")

    def test_repository_policy_does_not_open_the_whole_internet(self):
        text = REPOSITORY_POLICY.read_text()
        self.assertNotIn("0.0.0.0/0", text)
        self.assertNotIn("::/0", text)

    def test_proxy_applies_the_policy_to_the_whole_server(self):
        # Included at server level, so both the SPA and /api are restricted.
        conf = NGINX_CONF.read_text()
        include = conf.index("include /etc/nginx/network/allowed-clients.conf;")
        self.assertLess(include, conf.index("location /api/"))
        self.assertLess(include, conf.index("location / "))

    def test_proxy_does_not_trust_client_forwarding_headers_for_access(self):
        # Without real_ip_header / set_real_ip_from, allow/deny use the TCP source address.
        conf = NGINX_CONF.read_text()
        self.assertNotIn("real_ip_header", conf)
        self.assertNotIn("set_real_ip_from", conf)
        self.assertIn("proxy_set_header X-Real-IP $remote_addr;", conf)


if __name__ == "__main__":
    unittest.main()
