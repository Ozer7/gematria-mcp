"""Align the JPS 1917 text to the Hebrew verse numbers. Run once; the result is sources/jps1917.tsv.
usage: python align_jps.py JPS.json    (scrollmapper/bible_databases, sources/en/JPS/JPS.json, public domain)
The source file runs a few Hebrew verses together, which shifts the verses after them."""
import json, re, sys
from pathlib import Path
E = {}
for b in json.load(open(sys.argv[1], encoding="utf-8"))["books"]:
    n = "Song of Songs" if b["name"] == "Song of Solomon" else b["name"]
    for c in b["chapters"]:
        for v in c["verses"]: E[n, c["chapter"], v["verse"]] = v["text"].strip()

def shift(b, c, at, last, by):
    for v in range(last, at, -1): E[b, c, v+by] = E[b, c, v]
def split(b, c, v, parts):
    for i, p in enumerate(parts): E[b, c, v+i] = p.strip()
def cut(b, c, v, before):
    i = E[b, c, v].index(before); return [E[b, c, v][:i], E[b, c, v][i:]]

for b, c, at, last in (("Exodus", 20, 13, 23), ("Deuteronomy", 5, 17, 30)):   # the Ten Commandments
    parts = re.split(r"(?<=\.) ", E[b, c, at]); assert len(parts) == 4, parts
    shift(b, c, at, last, 3); split(b, c, at, parts)
shift("Psalms", 70, 1, 5, 1); split("Psalms", 70, 1, cut("Psalms", 70, 1, "O G-d"))
split("Leviticus", 6, 21, E["Leviticus", 6, 21].split(" 22 "))
split("Psalms", 64, 9, E["Psalms", 64, 9].split(" 10 "))
split("I Samuel", 20, 41, cut("I Samuel", 20, 41, "'Go in peace"))
blank = [k for k, v in E.items() if not v]
print("blank", blank, "digits", [(k, v) for k, v in E.items() if re.search(r"\d", v)][:10])
assert len(blank) == 9 and len(E) == 23213
with open(Path(__file__).parent/"sources"/"jps1917.tsv", "w", encoding="utf-8", newline="\n") as f:
    for (b, c, v), t in E.items(): f.write(f"{b}\t{c}\t{v}\t{t}\n")
