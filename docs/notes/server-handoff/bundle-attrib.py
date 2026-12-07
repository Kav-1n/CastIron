"""Attribute the initial-route JS of a built apps/web to source areas.

Usage: python bundle-attrib.py [repo_root] [--depth N] [--top N]
Reads apps/web/dist/index.html (entry scripts + modulepreload), follows static imports like
scripts/check-bundle.ts, then groups apps/web/node_modules/.vite/chunk-modules.json rendered lengths
(pre-minification) by area. Prints per-area rendered KB and the share of the gzip total.
"""
import gzip
import json
import os
import re
import sys
from collections import defaultdict

args = [a for a in sys.argv[1:]]
depth = 1
top = 40
root = "."  # the repo root; pass it as the first argument when running from another folder
i = 0
while i < len(args):
    if args[i] == "--depth":
        depth = int(args[i + 1]); i += 2; continue
    if args[i] == "--top":
        top = int(args[i + 1]); i += 2; continue
    root = args[i]; i += 1

dist = os.path.join(root, "apps", "web", "dist")
html = open(os.path.join(dist, "index.html"), encoding="utf-8").read()
entries = set()
for m in re.finditer(r"<script\b[^>]*\bsrc\s*=\s*[\"']([^\"']+)[\"'][^>]*>", html, re.I):
    if not m.group(1).startswith("http"):
        entries.add(m.group(1))
for m in re.finditer(r"<link\b[^>]*\brel\s*=\s*[\"']modulepreload[\"'][^>]*>", html, re.I):
    h = re.search(r"\bhref\s*=\s*[\"']([^\"']+)[\"']", m.group(0), re.I)
    if h and re.search(r"\.m?js$", h.group(1)):
        entries.add(h.group(1))

from_re = re.compile(r"\b(?:import|export)\b[^;{}]*?(?:\{[^}]*\})?[^;]*?\bfrom\s*[\"'](\.[^\"']+\.m?js)[\"']")
side_re = re.compile(r"\bimport\s*[\"'](\.[^\"']+\.m?js)[\"']")


def to_path(p):
    p = p.split("?")[0].split("#")[0].lstrip("/")
    return os.path.normpath(os.path.join(dist, p))


queue = [to_path(e) for e in entries]
seen = set()
while queue:
    f = queue.pop(0)
    if f in seen:
        continue
    seen.add(f)
    code = open(f, encoding="utf-8").read()
    for rx in (from_re, side_re):
        for m in rx.finditer(code):
            t = os.path.normpath(os.path.join(os.path.dirname(f), m.group(1)))
            if t not in seen:
                queue.append(t)

gz_total = 0
for f in seen:
    gz_total += len(gzip.compress(open(f, "rb").read(), 9))

report = json.load(open(os.path.join(root, "apps", "web", "node_modules", ".vite", "chunk-modules.json"), encoding="utf-8"))
chunks = report["chunks"]


def area(mid):
    mid = mid.replace("\\", "/").replace("\x00", "")
    m = re.search(r"(?:^|/)(node_modules/(?!.*node_modules/).*)$", mid)
    if m:
        parts = m.group(1).split("/")
        pkg = parts[1] + ("/" + parts[2] if parts[1].startswith("@") and len(parts) > 2 else "")
        return "npm:" + pkg
    m = re.search(r"(?:^|/)apps/web/src/(.*)$", mid)
    if m:
        sub = m.group(1).split("/")
        if sub[0] == "features" and len(sub) > 2:
            return "web/features/" + "/".join(sub[1:1 + depth])
        if len(sub) > 1:
            return "web/" + sub[0]
        return "web/(root)/" + sub[0]
    m = re.search(r"(?:^|/)packages/([^/]+)/src/(.*)$", mid)
    if m:
        sub = m.group(2).split("/")
        return "pkg:" + m.group(1) + "/" + (sub[0] if len(sub) > 1 else "(root)")
    return "other:" + mid[:60]


by_area = defaultdict(int)
rendered_total = 0
for f in seen:
    rel = os.path.relpath(f, dist).replace("\\", "/")
    mods = chunks.get(rel)
    if mods is None:
        print("missing chunk in report:", rel)
        continue
    for mid, ln in mods.items():
        by_area[area(mid)] += ln
        rendered_total += ln

print(f"initial files: {len(seen)}; gzip total {gz_total / 1024:.2f} KB; rendered total {rendered_total / 1024:.1f} KB")
for a, ln in sorted(by_area.items(), key=lambda kv: -kv[1])[:top]:
    share = ln / rendered_total if rendered_total else 0
    print(f"{ln / 1024:9.1f} KB rendered  ~{share * gz_total / 1024:6.2f} KB gz  {a}")
