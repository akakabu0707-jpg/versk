# ダイス版のページを組み立てる: 今のゲームの外枠(書体・色・HUD/ログ/メニュー)+ダイスの見た目 + engine.js + ui.js
import re
src = open('/home/claude/web/term.src.html').read().split('\n')
i = next(k for k, l in enumerate(src) if l.strip() == '/*ENGINE*/')
shell = '\n'.join(src[:i - 1])  # "<script>" の手前まで
shell = shell.replace('<title>THRONELESS</title>', '<title>THRONELESS ダイス版</title>')
css = '''<style>
/* ダイスの列(メニューの上)。押すと「残す」。残したダイスは黄色 */
.dice{display:flex;gap:7px;justify-content:flex-end;align-self:flex-end;margin:2px 0 6px}
.die{width:54px;height:60px;border:1px solid var(--w2);border-radius:6px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0;background:rgba(255,255,255,.03)}
.die b{font-weight:400;font-size:28px;line-height:1.05}
.die small{font-size:12px;color:var(--w2);min-height:15px;line-height:15px}
.die.keep{border-color:var(--y);color:var(--y);background:rgba(255,225,74,.12)}.die.keep small{color:var(--y)}
.die.used{opacity:.35}
.die.gone{opacity:.3;border-style:dashed}
.die.seal b{color:var(--r)}
.die.tap:active{background:var(--w);color:#000}
.ln.dim{color:var(--w2)}
</style>'''
eng = open('/home/claude/dice/engine.js').read()
ui = open('/home/claude/dice/ui.js').read()
out = shell + '\n' + css + '\n<script>\n' + eng + '\n</script>\n<script>\n' + ui + '\n</script>\n</body>\n</html>\n'
# 書体: このページで使う字だけを DotGothic16 から抜き出して埋め込む
import glob, base64, io
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.merge import Merger
body = re.sub(r'font/woff2;base64,[A-Za-z0-9+/=]+', '', out)
chars = {c for c in body if ord(c) >= 0x80 and not c.isspace()} | {chr(c) for c in range(0x20, 0x7f)}
parts = []
for f in sorted(glob.glob('/home/claude/fonts3/dg16/files/*-400-normal.woff2')):
    t = TTFont(f); cm = t.getBestCmap(); have = [c for c in chars if ord(c) in cm]
    if not have: continue
    o = subset.Options(); o.flavor = None; o.layout_features = []; o.notdef_outline = True; o.name_IDs = ['*']; o.hinting = False
    ss = subset.Subsetter(o); ss.populate(text=''.join(have)); ss.subset(t); t.flavor = None
    p = f'/tmp/dd_{len(parts)}.ttf'; t.save(p); parts.append(p)
fnt = Merger().merge(parts)
if 'FFTM' in fnt: del fnt['FFTM']
fnt.flavor = 'woff2'; buf = io.BytesIO(); fnt.save(buf)
out = re.sub(r'font/woff2;base64,[A-Za-z0-9+/=]+', 'font/woff2;base64,' + base64.b64encode(buf.getvalue()).decode(), out, count=1)
cm = fnt.getBestCmap(); print('書体にない字:', ''.join(sorted(c for c in chars if ord(c) > 0x7f and ord(c) not in cm)), ' 書体', len(buf.getvalue()) // 1024, 'KB')
open('/home/claude/dice/dice.html', 'w').write(out)
print(len(out))
