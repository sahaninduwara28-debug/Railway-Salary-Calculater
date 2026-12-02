#!/usr/bin/env python3
"""Extract and syntax-check every executable inline JavaScript block in www/index.html."""
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
HTML_FILE = ROOT / "www" / "index.html"

class InlineScriptParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.scripts = []
        self.current = None
        self.current_type = ""

    def handle_starttag(self, tag, attrs):
        if tag.lower() != "script":
            return
        attrs = dict(attrs)
        if "src" in attrs:
            self.current = None
            return
        script_type = (attrs.get("type") or "").split(";")[0].strip().lower()
        if script_type and script_type not in {
            "text/javascript", "application/javascript", "application/ecmascript",
            "text/ecmascript", "module"
        }:
            self.current = None
            return
        self.current = []
        self.current_type = script_type or "classic"

    def handle_data(self, data):
        if self.current is not None:
            self.current.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "script" and self.current is not None:
            source = "".join(self.current)
            if source.strip():
                self.scripts.append((self.current_type, source))
            self.current = None

if not HTML_FILE.is_file():
    raise SystemExit(f"ERROR: {HTML_FILE} does not exist.")

parser = InlineScriptParser()
parser.feed(HTML_FILE.read_text(encoding="utf-8"))
if not parser.scripts:
    raise SystemExit("ERROR: No executable inline JavaScript blocks were found.")

with tempfile.TemporaryDirectory(prefix="salary-pro-js-check-") as temp:
    for index, (script_type, source) in enumerate(parser.scripts, start=1):
        path = Path(temp) / f"inline-{index}.js"
        path.write_text(source, encoding="utf-8")
        result = subprocess.run(
            ["node", "--check", str(path)],
            text=True,
            capture_output=True,
        )
        if result.returncode:
            print(f"JavaScript syntax error in inline script #{index} ({script_type}):")
            print(result.stdout, end="")
            print(result.stderr, end="")
            raise SystemExit(result.returncode)

print(f"JavaScript syntax check passed for {len(parser.scripts)} inline script block(s).")
