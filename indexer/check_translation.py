"""Check that each English verse sits next to the right Hebrew verse.
Names that appear in the Hebrew must appear in the English of the same verse. A shifted chapter fails many times over."""
import re, sys, collections
NAMES = {"יהוה":"HaShem|L-RD|G-D|GOD|LORD","משה":"Moses","דוד":"David","דויד":"David","ישראל":"Israel","אהרן":"Aaron","יהודה":"Judah","ירושלם":"Jerusalem","מצרים":"Egypt|Mizraim","יעקב":"Jacob",
 "אברהם":"Abraham","יצחק":"Isaac","יוסף":"Joseph","שאול":"Saul|Shaul","שלמה":"Solomon","פרעה":"Pharaoh","בבל":"Babylon|Babel|Shinar","לוי":"Levi","בנימן":"Benjamin","אפרים":"Ephraim","מואב":"Moab","יהושע":"Joshua|Jeshua",
 "ציון":"Zion","שמואל":"Samuel|Shemuel","אליהו":"Elijah|Elihu","ירמיהו":"Jeremiah","מרדכי":"Mordecai","אסתר":"Esther","המן":"Haman","איוב":"Job","דניאל":"Daniel","יונתן":"Jonathan","אבשלום":"Absalom","יואב":"Joab","גלעד":"Gilead","אדום":"Edom","עשו":"Esau","לבן":"Laban|white|son","בלעם":"Balaam|Bileam|Ibleam","בלק":"Balak"}
pre = re.compile(r"^[ובלמהכש]{1,3}(?=.)")
en = {}
for l in open("indexer/sources/jps1917.tsv", encoding="utf-8"):
    b, c, v, t = l.rstrip("\n").split("\t"); en[b, c, v] = t
tests = collections.Counter(); fails = collections.defaultdict(list); lead = collections.defaultdict(lambda: [0, 0, 0])
heb = {}
for l in open(sys.argv[1], encoding="utf-8"):
    p = l.split("\t"); heb[p[2], p[5], p[6]] = p[7].split(" ")
def need(ws):
    out = set()
    for w in ws:
        for x in (w, pre.sub("", w)):
            if x in NAMES and x != "לבן": out.add(x)
        for x in NAMES:
            if x != "לבן" and re.fullmatch("[ובלמהכש]{0,2}" + x, w): out.add(x)
    return out
def hits(ns, t): return sum(bool(re.search(NAMES[n], t, re.I)) for n in ns)
for (b, c, v), ws in heb.items():
    ns, t = need(ws), en[b, c, v]
    if not t or not ns: continue
    ok = hits(ns, t); tests[b, c] += len(ns)
    s = lead[b, c]; s[1] += ok
    s[0] += hits(ns, en.get((b, c, str(int(v)-1)), "")); s[2] += hits(ns, en.get((b, c, str(int(v)+1)), ""))
    if ok < len(ns): fails[b, c].append((v, [n for n in ns if not re.search(NAMES[n], t, re.I)]))
T = sum(tests.values()); F = sum(len(n) for x in fails.values() for _, n in x)
print(f"{T} names checked in {len(tests)} chapters, {F} missing ({100*F/T:.2f}%)")
print("chapters that fit a neighbouring verse as well or better:", [(k, s, tests[k]) for k, s in lead.items() if max(s[0], s[2]) >= s[1] and tests[k] >= 3])
print("worst chapters:", sorted(((round(sum(len(n) for _, n in f)/tests[k], 2), tests[k], k, f[:4]) for k, f in fails.items() if tests[k] >= 4 and sum(len(n) for _, n in f)/tests[k] > .25), reverse=True)[:25])
print("\nmisses other than words that also mean something else:")
AMBIG = {"עשו","שאול","דוד","אדום","אסתר","יוסף","לוי"}
for k, f in sorted(fails.items()):
    for v, ns in f:
        r = [n for n in ns if n not in AMBIG]
        if r: print(k[0], k[1]+":"+v, r, "|", en[k[0], k[1], v][:170])
