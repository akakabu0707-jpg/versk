# DotGothic16(SIL OFL)を、ゲームで使う字だけに絞って woff2 にし、term.src.html に埋め込む
# 使い方: python3 build_font.py   (fonts2/chars.txt に engine.js と term.src.html の字を足してから作る)
import glob, re, base64, sys
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.merge import Merger
SRC = "/home/claude/fonts3/dg16/files"          # npm の @fontsource/dotgothic16 を展開したもの
CH = "/home/claude/fonts2/chars.txt"
OUT = "/home/claude/fonts3/DotGothic16.woff2"
PAGE = "/home/claude/web/term.src.html"
txt = open("/home/claude/web/engine.js").read() + open(PAGE).read()
chars = set(open(CH).read()) | {c for c in txt if ord(c) >= 0x80 and not c.isspace()} | {chr(c) for c in range(0x20, 0x7f)}
open(CH, "w").write("".join(sorted(chars)))
parts = []
for f in sorted(glob.glob(SRC + "/*-400-normal.woff2")):
    t = TTFont(f); cm = t.getBestCmap(); have = [c for c in chars if ord(c) in cm]
    if not have: continue
    o = subset.Options(); o.flavor = None; o.layout_features = []; o.notdef_outline = True; o.name_IDs = ["*"]; o.hinting = False
    s = subset.Subsetter(o); s.populate(text="".join(have)); s.subset(t); t.flavor = None
    p = f"/tmp/dg_{len(parts)}.ttf"; t.save(p); parts.append(p)
f = Merger().merge(parts)
if "FFTM" in f: del f["FFTM"]
f.flavor = "woff2"; f.save(OUT)
cm = f.getBestCmap(); miss = "".join(sorted(c for c in chars if ord(c) > 0x7f and ord(c) not in cm))
s = open(PAGE).read(); b = base64.b64encode(open(OUT, "rb").read()).decode()
s, n = re.subn(r"font/woff2;base64,[A-Za-z0-9+/=]+", "font/woff2;base64," + b, s, count=1); open(PAGE, "w").write(s)
import os; print(f"字数 {len(chars)}  大きさ {os.path.getsize(OUT)//1024}KB  埋め込み {n}  書体にない字: {miss}")
