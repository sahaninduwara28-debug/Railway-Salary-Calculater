#!/usr/bin/env python3
"""Run a local MobSF static APK scan and emit only a sanitized summary.

The full MobSF report may contain source excerpts, extracted strings and other
application details. It is deliberately never written to disk or uploaded as
a GitHub Actions artifact.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path
from typing import Any


def api_request(
    base_url: str,
    api_key: str,
    endpoint: str,
    *,
    fields: dict[str, str] | None = None,
    upload_path: Path | None = None,
    timeout: int = 1800,
) -> Any:
    headers = {"Authorization": api_key}
    if upload_path is not None:
        boundary = "----SalaryProMobSFBoundary7MA4YWxkTrZu0gW"
        file_bytes = upload_path.read_bytes()
        filename = upload_path.name.replace('"', "")
        body = (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'
            "Content-Type: application/vnd.android.package-archive\r\n\r\n"
        ).encode("utf-8") + file_bytes + f"\r\n--{boundary}--\r\n".encode("utf-8")
        headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
    else:
        body = urllib.parse.urlencode(fields or {}).encode("utf-8")
        headers["Content-Type"] = "application/x-www-form-urlencoded"

    request = urllib.request.Request(
        base_url.rstrip("/") + endpoint,
        data=body,
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read()
    except urllib.error.HTTPError as error:
        detail = error.read(2048).decode("utf-8", "replace")
        raise RuntimeError(f"MobSF API {endpoint} returned HTTP {error.code}: {detail}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"MobSF API {endpoint} connection failed: {error}") from error

    try:
        value = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise RuntimeError(f"MobSF API {endpoint} returned invalid JSON.") from error
    if isinstance(value, dict) and value.get("error"):
        raise RuntimeError(f"MobSF API {endpoint} error: {value['error']}")
    return value


def walk_findings(value: Any):
    if isinstance(value, dict):
        severity = value.get("severity")
        title = value.get("title") or value.get("finding") or value.get("issue")
        if isinstance(severity, str) and isinstance(title, str) and title.strip():
            yield severity.strip().lower(), title.strip()
        for child in value.values():
            yield from walk_findings(child)
    elif isinstance(value, list):
        for child in value:
            yield from walk_findings(child)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", required=True, type=Path)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--output-json", default="mobsf-summary.json", type=Path)
    parser.add_argument("--output-md", default="mobsf-summary.md", type=Path)
    args = parser.parse_args()

    api_key = os.environ.get("MOBSF_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("MOBSF_API_KEY environment variable is required.")
    if not args.apk.is_file() or args.apk.suffix.lower() != ".apk":
        raise RuntimeError("Input must be an existing Android APK.")
    if args.apk.stat().st_size < 1024:
        raise RuntimeError("APK is unexpectedly small; refusing to scan.")

    upload = api_request(
        args.base_url, api_key, "/api/v1/upload", upload_path=args.apk, timeout=180
    )
    scan_hash = upload.get("hash") if isinstance(upload, dict) else None
    scan_type = upload.get("scan_type") if isinstance(upload, dict) else None
    file_name = upload.get("file_name") if isinstance(upload, dict) else None
    if not scan_hash or scan_type != "apk" or not file_name:
        raise RuntimeError("MobSF upload response did not contain a valid APK scan handle.")

    try:
        print("MobSF accepted the APK. Starting static analysis...")
        api_request(
            args.base_url,
            api_key,
            "/api/v1/scan",
            fields={
                "hash": str(scan_hash),
                "scan_type": str(scan_type),
                "file_name": str(file_name),
                "re_scan": "0",
            },
            timeout=1800,
        )
        report = api_request(
            args.base_url,
            api_key,
            "/api/v1/report_json",
            fields={"hash": str(scan_hash)},
            timeout=180,
        )
    finally:
        # The container is ephemeral too; delete this scan record explicitly.
        try:
            api_request(
                args.base_url,
                api_key,
                "/api/v1/delete_scan",
                fields={"hash": str(scan_hash)},
                timeout=60,
            )
        except Exception as cleanup_error:  # cleanup must not hide a scan failure
            print(f"MobSF scan cleanup warning: {cleanup_error}", file=sys.stderr)

    counts: Counter[str] = Counter()
    top_findings: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for severity, title in walk_findings(report):
        counts[severity] += 1
        marker = (severity, title)
        if marker not in seen and len(top_findings) < 30:
            seen.add(marker)
            top_findings.append({"severity": severity, "title": title[:180]})

    appsec = report.get("appsec", {}) if isinstance(report, dict) else {}
    score = None
    if isinstance(appsec, dict):
        score = appsec.get("security_score")
        if score is None:
            score = appsec.get("score")

    summary = {
        "scanner": "MobSF",
        "scanner_release": "v4.7.1",
        "artifact_file": args.apk.name,
        "apk_size_bytes": args.apk.stat().st_size,
        "scan_hash": str(scan_hash),
        "security_score": score,
        "finding_counts": dict(sorted(counts.items())),
        "finding_total": sum(counts.values()),
        "findings": top_findings,
        "note": "Sanitized summary only. Full raw MobSF report and extracted source content were not retained."
    }
    args.output_json.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    lines = [
        "# Salary Pro MobSF Static Analysis",
        "",
        f"- Scanner: MobSF {summary['scanner_release']}",
        f"- APK: {args.apk.name}",
        f"- APK size: {args.apk.stat().st_size:,} bytes",
        f"- Security score: {score if score is not None else 'not reported'}",
        f"- Findings parsed: {summary['finding_total']}",
        "",
        "## Findings by severity",
        "",
    ]
    if counts:
        lines.extend(f"- **{severity.upper()}**: {count}" for severity, count in sorted(counts.items()))
    else:
        lines.append("- No severity/title finding entries were returned by the report parser.")
    lines.extend(["", "## Finding titles (sanitized)", ""])
    if top_findings:
        lines.extend(f"- **{item['severity'].upper()}** — {item['title']}" for item in top_findings)
    else:
        lines.append("- None parsed.")
    lines.extend([
        "",
        "> This is a static-analysis report, not proof of complete security. Findings require manual review; no automatic production changes were made.",
        "> The full MobSF report, APK contents and source excerpts were not retained in the workflow artifacts.",
        ""
    ])
    args.output_md.write_text("\n".join(lines), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"MobSF scan failed: {error}", file=sys.stderr)
        raise SystemExit(1)
