"""Create a case-study template for every project in data.py that doesn't have one yet.

    port_backend\\.venv\\Scripts\\python deploy\\new-case-studies.py

Writes port_frontend/src/content/cases/<id>.md. Existing files are never overwritten, so
it's safe to run again after adding a project.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "port_backend"))
from app.data import CONTENT  # noqa: E402

OUT = ROOT / "port_frontend" / "src" / "content" / "cases"

# a starting pipeline per kind of project; edit the labels in each file
PIPES = {
    "field install": [("Sensors", "field"), ("Datalogger", "field"), ("Telemetry link", "link"), ("Server / cloud", "cloud"), ("Dashboard & reports", "app"), ("Client team", "people")],
    "platform": [("Loggers & data sources", "field"), ("Ingest API", "cloud"), ("Database", "cloud"), ("Dashboard, map & alerts", "app"), ("Users", "people")],
    "ai / vision": [("CCTV cameras", "field"), ("Edge device", "field"), ("Detection model", "cloud"), ("Events & alerts", "app"), ("Security / admin team", "people")],
    "proposal": [("Track & weather sensors", "field"), ("Logger", "field"), ("Telemetry link", "link"), ("Server + forecasting", "cloud"), ("Race control dashboard", "app")],
}

q = lambda s: json.dumps(s, ensure_ascii=False)  # a JSON string is a valid YAML string, quotes and all


def template(p: dict) -> str:
    pipe = PIPES.get((p.get("category") or "").lower(), PIPES["field install"])
    arch = "\n".join(f"  - label: {q(label)}\n    detail: {q('✏️ model / brand')}\n    kind: {kind}" for label, kind in pipe)
    hl = "\n".join(f"- {h}" for h in p.get("highlights") or [])
    return f"""---
# Case study for {p['tag']}. Everything below is a template: replace the "✏️" notes with your own
# words (aim for ~400 words in total), then set draft: false.
lede: {q(p.get('summary', '').split('. ')[0].rstrip('.') + '.')}
# The diagram at the top, left to right. kind: field | link | cloud | app | people
architecture:
{arch}
architectureNote: "✏️ One line on how data moves through it, e.g. readings every 10 minutes over 4G."
# Headline numbers for the results strip (leave empty to hide it)
results:
  - value: "✏️ 3"
    label: "stations installed"
  - value: "✏️ 99%"
    label: "data availability"
draft: true
---

## Overview

{p.get('summary', '')}

> ✏️ **What** (about 60 words): who the client is, what they needed, where it is, and when it ran.

## The challenge

> ✏️ **Why** (about 80 words): what problem were they trying to solve? What made it hard:
> the site, the weather, power, access, deadlines, budget, data quality?

## My role

**{p.get('role', '')}**

> ✏️ About 40 words: what you personally owned, who you worked with, and the decisions you made.

## How it works

{hl}

> ✏️ **How** (about 120 words): walk through the diagram above. Why this hardware and these
> links? How is it powered and protected? How does the data get from the field to the screen?

## What went wrong, and what I learned

> ✏️ About 60 words: one real problem on site or in the code, and how you fixed it.

## Results

> ✏️ About 40 words: what's live now, the numbers in the strip above, and what the client does
> with the data.
"""


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for p in CONTENT["projects"]:
        f = OUT / f"{p['id']}.md"
        if f.exists():
            print(f"keep   {f.name}")
            continue
        f.write_text(template(p), encoding="utf-8")
        print(f"create {f.name}")


if __name__ == "__main__":
    main()
