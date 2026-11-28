"""Keep only portable, non-sensitive provider result metadata."""

from pathlib import Path
import json
import re


ART = Path(__file__).resolve().parent
for filename in ["generation-results.json", "walk-generation-results.json"]:
    path = ART / filename
    if not path.exists():
        continue
    records = json.loads(path.read_text(encoding="utf-8"))
    cleaned = []
    for record in records:
        stderr = record.pop("stderr", "") or ""
        stdout = record.pop("stdout", "") or ""
        response = {}
        try:
            response = json.loads(stdout)
        except (TypeError, json.JSONDecodeError):
            pass
        status = re.search(r"HTTP (\d+)", stderr)
        if status:
            record["httpStatus"] = int(status.group(1))
        record["output"] = f"art/source/{record['name']}.png"
        if response.get("bytes"):
            record["bytes"] = response["bytes"]
        if response.get("format"):
            record["format"] = response["format"]
        if not record.get("success"):
            record["error"] = (
                "fetch failed" if "fetch failed" in stderr
                else "request timed out" if "超时" in stderr
                else "generation failed"
            )
        cleaned.append(record)
    path.write_text(json.dumps(cleaned, indent=2, ensure_ascii=False), encoding="utf-8")
print("Provider result records contain portable paths and status fields.")
