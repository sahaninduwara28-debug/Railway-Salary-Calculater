#!/usr/bin/env python3
"""Regression tests proving Trivy summaries do not reveal matched values."""
from __future__ import annotations

import importlib.util
from pathlib import Path

source = Path(__file__).with_name("summarize-trivy-report.py")
spec = importlib.util.spec_from_file_location("trivy_summary", source)
if spec is None or spec.loader is None:
    raise RuntimeError("Unable to load Trivy summary module.")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

canary = "DO_NOT_LEAK_SYNTHETIC_SECRET_9f2d71"
report = {
    "Results": [{
        "Target": "src/config.js",
        "Vulnerabilities": [{
            "VulnerabilityID": "CVE-2099-12345",
            "PkgName": "example-package",
            "InstalledVersion": "1.0.0",
            "FixedVersion": "1.0.1",
            "Severity": "HIGH",
        }],
        "Misconfigurations": [{
            "ID": "TEST-001",
            "Title": "Synthetic insecure setting",
            "Severity": "MEDIUM",
            "Message": canary,
        }],
        "Secrets": [{
            "RuleID": "generic-api-key",
            "Category": "Generic",
            "Title": "Potential API key",
            "Severity": "CRITICAL",
            "StartLine": 4,
            "EndLine": 4,
            "Match": canary,
            "Code": {"Lines": canary},
            "Raw": canary,
        }],
        "Licenses": [{
            "PkgName": "example-package",
            "Name": "MIT",
            "Severity": "LOW",
        }],
    }]
}

summary = module.render_summary(report)
assert canary not in summary, "Synthetic secret canary leaked into the sanitized report."
assert "src/config.js" in summary
assert "generic-api-key" in summary
assert "CVE-2099-12345" in summary
assert "Vulnerabilities: **1**" in summary
assert "Potential secrets: **1**" in summary
assert "CRITICAL" in summary
print("PASS: Trivy report retains useful finding metadata.")
print("PASS: secret Match/Code/Raw data and untrusted messages are omitted.")

overflow_headers = ["one", "two", "three"]
overflow_rows = [["x", "y", "z"] for _ in range(101)]
overflow = module._table(overflow_headers, overflow_rows)
assert overflow[-2] == "| … | … | … |", "Overflow row must match the actual table column count."
print("PASS: long scan summaries keep Markdown table columns aligned.")
