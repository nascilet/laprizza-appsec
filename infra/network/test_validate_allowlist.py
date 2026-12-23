
#!/usr/bin/env python3
"""SYS03 - Automated tests for allowlist validation."""

import pathlib
import tempfile
import unittest

from validate_allowlist import validate_allowlist


class TestAllowlistValidation(unittest.TestCase):

    def validate(self, content):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "allowlist.conf"
            path.write_text(content, encoding="utf-8")
            return validate_allowlist(path)

    def test_valid_ipv4(self):
        errors = self.validate(
            "allow 127.0.0.1;\n"
            "allow 10.8.0.0/16;\n"
            "deny all;\n"
        )
        self.assertEqual(errors, [])

    def test_valid_ipv6(self):
        errors = self.validate(
            "allow ::1;\n"
            "allow 2001:db8::/32;\n"
            "deny all;\n"
        )
        self.assertEqual(errors, [])

    def test_invalid_ip(self):
        errors = self.validate(
            "allow 999.999.999.999;\n"
            "deny all;\n"
        )
        self.assertTrue(errors)

    def test_missing_deny_all(self):
        errors = self.validate(
            "allow 127.0.0.1;\n"
        )
        self.assertTrue(errors)

    def test_deny_all_not_last(self):
        errors = self.validate(
            "deny all;\n"
            "allow 127.0.0.1;\n"
        )
        self.assertTrue(errors)

    def test_duplicate_network(self):
        errors = self.validate(
            "allow 10.8.0.0/16;\n"
            "allow 10.8.0.0/16;\n"
            "deny all;\n"
        )
        self.assertTrue(errors)

    def test_unknown_directive(self):
        errors = self.validate(
            "allow 127.0.0.1;\n"
            "include /tmp/unsafe.conf;\n"
            "deny all;\n"
        )
        self.assertTrue(errors)

    def test_empty_configuration(self):
        self.assertTrue(self.validate(""))

    def test_comments_are_allowed(self):
        errors = self.validate(
            "# SYS03 configuration\n"
            "allow 127.0.0.1; # health check\n"
            "deny all;\n"
        )
        self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
