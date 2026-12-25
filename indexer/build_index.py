"""Build the gematria index from the Westminster Leningrad Codex (OSHB XML).

usage: python build_index.py <path to morphhb/wlc> <output dir>

Writes tab-separated files ready for Postgres COPY:
  verses.tsv       one row per verse
  occurrences.tsv  one row per whole verse and per 1- to 5-word sequence, everywhere it occurs
  texts.tsv        one row per distinct text, with every gematria method and its frequency
"""
import json, re, sys, unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

NS = "{http://www.bibletechnologies.net/2003/OSIS/namespace}"
BOOKS = [  # file, English, Hebrew, section
 ("Gen","Genesis","בראשית","Torah"),("Exod","Exodus","שמות","Torah"),("Lev","Leviticus","ויקרא","Torah"),
 ("Num","Numbers","במדבר","Torah"),("Deut","Deuteronomy","דברים","Torah"),
 ("Josh","Joshua","יהושע","Neviim"),("Judg","Judges","שופטים","Neviim"),("1Sam","I Samuel","שמואל א","Neviim"),
 ("2Sam","II Samuel","שמואל ב","Neviim"),("1Kgs","I Kings","מלכים א","Neviim"),("2Kgs","II Kings","מלכים ב","Neviim"),
 ("Isa","Isaiah","ישעיהו","Neviim"),("Jer","Jeremiah","ירמיהו","Neviim"),("Ezek","Ezekiel","יחזקאל","Neviim"),
 ("Hos","Hosea","הושע","Neviim"),("Joel","Joel","יואל","Neviim"),("Amos","Amos","עמוס","Neviim"),
 ("Obad","Obadiah","עובדיה","Neviim"),("Jonah","Jonah","יונה","Neviim"),("Mic","Micah","מיכה","Neviim"),
 ("Nah","Nahum","נחום","Neviim"),("Hab","Habakkuk","חבקוק","Neviim"),("Zeph","Zephaniah","צפניה","Neviim"),
 ("Hag","Haggai","חגי","Neviim"),("Zech","Zechariah","זכריה","Neviim"),("Mal","Malachi","מלאכי","Neviim"),
 ("Ps","Psalms","תהלים","Ketuvim"),("Prov","Proverbs","משלי","Ketuvim"),("Job","Job","איוב","Ketuvim"),
 ("Song","Song of Songs","שיר השירים","Ketuvim"),("Ruth","Ruth","רות","Ketuvim"),("Lam","Lamentations","איכה","Ketuvim"),
 ("Eccl","Ecclesiastes","קהלת","Ketuvim"),("Esth","Esther","אסתר","Ketuvim"),("Dan","Daniel","דניאל","Ketuvim"),
 ("Ezra","Ezra","עזרא","Ketuvim"),("Neh","Nehemiah","נחמיה","Ketuvim"),("1Chr","I Chronicles","דברי הימים א","Ketuvim"),
 ("2Chr","II Chronicles","דברי הימים ב","Ketuvim"),
]
VALUES = dict(zip("אבגדהוזחטיכלמנסעפצקרשת",
    [1,2,3,4,5,6,7,8,9,10,20,30,40,50,60,70,80,90,100,200,300,400]))
VALUES.update({"ך":20,"ם":40,"ן":50,"ף":80,"ץ":90})
gem = lambda s: sum(VALUES.get(c, 0) for c in s)
letters = lambda s: re.sub(r"[^א-ת]", "", unicodedata.normalize("NFKD", s))

JOINING = set(map(chr, range(0x5a2, 0x5ad)))                          # conjunctive te'amim
PAUSING = set(map(chr, [*range(0x591, 0x5a2), 0x5ad, 0x5ae]))         # disjunctive te'amim

def verse_words(verse):
    """Written text (ksiv) only: <note> holds the kri and editorial notes, so skip it.
    Every <w> is its own word, so words joined by a maqaf are already separate.
    joined[i] is True when a maqaf or a joining accent ties word i to the next word."""
    words, display, joined = [], [], []
    def walk(node):
        for el in node:
            if el.tag == NS + "note":
                continue
            if el.tag == NS + "w":
                raw = "".join(el.itertext()).replace("/", "").strip()
                if letters(raw):
                    words.append(letters(raw)); display.append(raw)
                    joined.append(bool(JOINING & set(raw)) and not PAUSING & set(raw))
            elif el.tag == NS + "seg" and el.get("type") == "x-maqqef":
                if display: display[-1] += "־"; joined[-1] = True
            elif el.tag == NS + "seg" and el.get("type") == "x-paseq":
                if joined: joined[-1] = False
            else:
                walk(el)
    walk(verse)
    return words, re.sub("־ ", "־", " ".join(display)), joined

BASE = str.maketrans("ךםןףץ", "כמנפצ")
ALEF = "אבגדהוזחטיכלמנסעפצקרשת"
ORD = {c: i+1 for i, c in enumerate(ALEF)}
FINALS = {"ך":500,"ם":600,"ן":700,"ף":800,"ץ":900}

def methods(t):
    """gadol, katan, siduri, atbash (standard is gem())"""
    gadol = katan = siduri = atbash = 0
    for c in t:
        if c == " ": continue
        b = c.translate(BASE); v = VALUES[b]; o = ORD[b]
        gadol += FINALS.get(c, v)
        katan += int(str(v)[0])
        siduri += o
        atbash += VALUES[ALEF[22-o]]
    return gadol, katan, siduri, atbash

MAX_WORDS = 5   # the assignment needs 1-3; 4 and 5 are extra

def main(src, out):
    src, out = Path(src), Path(out); out.mkdir(parents=True, exist_ok=True)
    here = Path(__file__).parent / "sources"
    english = {}
    for line in open(here/"jps1917.tsv", encoding="utf-8"):
        b, c, v, t = line.rstrip("\n").split("\t"); english[b, int(c), int(v)] = t
    starts = {(p["book"], *map(int, p["start"].split(":"))): p["name"]
              for p in json.load(open(here/"parshiyot.json", encoding="utf-8"))}
    parsha = None; seen = 0
    vid = 0; counts = {}
    texts = {}      # text -> [id, words, is_verse, occurrences, first verse, first position, natural occurrences]
    with open(out/"verses.tsv","w",encoding="utf-8",newline="\n") as fv, \
         open(out/"occurrences.tsv","w",encoding="utf-8",newline="\n") as fo:
        for order,(f,en,he,sec) in enumerate(BOOKS,1):
            for v in ET.parse(src/f"{f}.xml").getroot().iter(NS+"verse"):
                _, ch, vs = v.get("osisID").split(".")
                words, display, joined = verse_words(v)
                if not words:
                    print("no words:", v.get("osisID")); continue
                vid += 1
                text = " ".join(words)
                at = (en, int(ch), int(vs))
                if sec != "Torah": parsha = None
                elif at in starts: parsha = starts[at]; seen += 1
                fv.write("\t".join(map(str,(vid,order,en,he,sec,ch,vs,text,display,gem(text),len(words),
                    words[0][0].translate(BASE),words[-1][-1].translate(BASE),
                    "".join(w[0] for w in words).translate(BASE),"".join(w[-1] for w in words).translate(BASE),
                    english[at] or "\\N", parsha or "\\N")))+"\n")
                rows = [(True, len(words), 1, text)]
                for n in range(1, MAX_WORDS+1):
                    rows += [(False, n, i+1, " ".join(words[i:i+n])) for i in range(len(words)-n+1)]
                for whole, n, pos, t in rows:
                    k = "verse" if whole else n; counts[k] = counts.get(k,0)+1
                    e = texts.setdefault(t, [len(texts)+1, n, False, 0, vid, pos, 0])
                    e[2] |= whole
                    # a short verse is also an n-word sequence: count that place once
                    if not (whole and n <= MAX_WORDS):
                        e[3] += 1
                        # natural: the te'amim do not tie its last word to the next word
                        e[6] += n == 1 or not joined[pos+n-2]
                    fo.write(f"{vid}\t{e[0]}\t{'t' if whole else 'f'}\t{n}\t{pos}\t{t}\t{gem(t)}\n")
    with open(out/"texts.tsv","w",encoding="utf-8",newline="\n") as ft:
        for t,(i,n,whole,occ,fv_,fp_,nat) in texts.items():
            ft.write("\t".join(map(str,(i,t,n,'t' if whole else 'f',occ,fv_,fp_,'t' if nat*2 >= occ else 'f',gem(t),*methods(t))))+"\n")
    print("verses", vid, "rows", sum(counts.values()), "by length", counts, "distinct texts", len(texts))
    assert seen == 54, "parsha starts"
    assert vid == 23213 and counts[1] == 305507, "source text changed"

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
