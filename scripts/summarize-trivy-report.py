#!/usr/bin/env python3
"""Create a sanitized Trivy report without exposing matched secret values."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


def clean(value: Any) -> str:
    """Normalize untrusted report fields for safe Markdown output."""
    text = str(value if value is not None else "—")
    return text.replace("|", "/").replace("\r", " ").replace("\n", " ").strip() or "—"


def _table(headers: list[str], rows: list[list[str]]) -> list[str]:
    output = [
        "| " + " | ".join(headers) + " |",
        "| " + " | ".join("---" for _ in headers) + " |",
    ]
    if not rows:
        output.append("| " + " | ".join("—" for _ in headers) + " |")
    else:
        output.extend("| " + " | ".join(row) + " |" for row in rows[:100])
        if len(rows) > 100:
            output.append("| " + " | ".join("…" for _ in headers) + " |")
            output.append(f"_Only the first 100 of {len(rows)} entries are shown._")
    return output


def render_summary(report: dict[str, Any]) -> str:
    results = report.get("Results") or []
    if not isinstance(results, list):
        raise ValueError("Trivy report Results must be an array.")

    vulnerabilities: list[list[str]] = []
    misconfigurations: list[list[str]] = []
    secrets: list[list[str]] = []
    licenses: list[list[str]] = []

    for result in results:
        if not isinstance(result, dict):
            continue
        target = clean(result.get("Target"))
        for item in result.get("Vulnerabilities") or []:
            if not isinstance(item, dict):
                continue
            vulnerabilities.append([
                target,
                clean(item.get("VulnerabilityID")),
                clean(item.get("PkgName")),
                clean(item.get("InstalledVersion")),
                clean(item.get("FixedVersion")),
                clean(item.get("Severity")),
            ])
        for item in result.get("Misconfigurations") or []:
            if not isinstance(item, dict):
                continue
            misconfigurations.append([
                target,
                clean(item.get("ID")),
                clean(item.get("Title")),
                clean(item.get("Severity")),
            ])
        for item in result.get("Secrets") or []:
            if not isinstance(item, dict):
                continue
            # Intentionally omit Match, Code, Raw, Data, and all source excerpts.
            secrets.append([
                target,
                clean(item.get("RuleID") or item.get("Category")),
                clean(item.get("Title") or item.get("Category")),
                clean(item.get("Severity")),
                clean(item.get("StartLine")),
                clean(item.get("EndLine")),
            ])
        for item in result.get("Licenses") or []:
            if not isinstance(item, dict):
                continue
            licenses.append([
                target,
                clean(item.get("PkgName")),
                clean(item.get("Name")),
                clean(item.get("Severity")),
            ])

    sections = [
        "# Trivy sanitized security baseline",
        "",
        "**Mode:** Initial report-only scan. Findings require review before any severity gate is enabled.",
        "",
        "**Secret handling:** Matched secret values, source excerpts and raw match fields are intentionally excluded from this report.",
        "",
        "## Finding counts",
        "",
        f"- Vulnerabilities: **{len(vulnerabilities)}**",
        f"- Misconfigurations: **{len(misconfigurations)}**",
        f"- Potential secrets: **{len(secrets)}**",
        f"- License findings: **{len(licenses)}**",
        "",
        "## Vulnerabilities",
        "",
    ]
    sections.extend(_table(
        ["Target", "Advisory", "Package", "Installed", "Fixed", "Severity"],
        vulnerabilities,
    ))
    sections.extend(["", "## Misconfigurations", ""])
    sections.extend(_table(["Target", "Rule", "Title", "Severity"], misconfigurations))
    sections.extend(["", "## Potential secrets (redacted)", ""])
    sections.extend(_table(
        ["Target", "Detector", "Finding", "Severity", "Start line", "End line"],
        secrets,
    ))
    sections.extend(["", "## Licenses", ""])
    sections.extend(_table(["Target", "Package", "License", "Severity"], licenses))
    sections.extend([
        "",
        "## Triage policy",
        "",
        "Do not copy secret values into issues, CI logs, comments or this report. Confirm each finding in a restricted environment, remove exposed credentials and rotate them where necessary. Document false positives with narrow, reviewed exceptions.",
        "",
        "This report is an automated signal, not an OWASP MASVS certification or a complete penetration test.",
    ])
    return "\n".join(sections) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, default=Path("trivy-results.json"))
    parser.add_argument("--output", type=Path, default=Path("trivy-summary.md"))
    args = parser.parse_args()

    data = json.loads(args.input.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Trivy JSON root must be an object.")
    summary = render_summary(data)
    args.output.write_text(summary, encoding="utf-8")
    results = data.get("Results") or []
    counts = {
        "vulnerabilities": sum(len(item.get("Vulnerabilities") or []) for item in results if isinstance(item, dict)),
        "misconfigurations": sum(len(item.get("Misconfigurations") or []) for item in results if isinstance(item, dict)),
        "potential_secrets": sum(len(item.get("Secrets") or []) for item in results if isinstance(item, dict)),
        "license_findings": sum(len(item.get("Licenses") or []) for item in results if isinstance(item, dict)),
    }
    print("Sanitized Trivy report written:", args.output)
    print("Sanitized finding counts:", json.dumps(counts, sort_keys=True))
    print("Raw secret matches and source excerpts were not included.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
