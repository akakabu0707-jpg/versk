# ダイス版のページを組み立てる: 今のゲームの外枠(書体・色・HUD/ログ/メニュー)+ダイスの見た目 + engine.js + ui.js
import re
src = open('/home/claude/web/term.src.html').read().split('\n')
i = next(k for k, l in enumerate(src) if l.strip() == '/*ENGINE*/')
shell = '\n'.join(src[:i - 1])  # "<script>" の手前まで
shell = shell.replace('<title>THRONELESS</title>', '<title>THRONELESS 改修版</title>')
css = '''<style>
/* 手札: 左にAPの数字 */
.op b .ap{display:inline-block;min-width:1.2em;margin-right:.5em;padding:0 .25em;border:1px solid var(--y);color:var(--y);text-align:center;font-weight:400}
.op:disabled b .ap{border-color:var(--w2);color:var(--w2)}
.op.curse b{color:var(--w2)}
.ln.dim{color:var(--w2)}
/* 手札は2列。説明は短く2行まで */
.hand{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.op.card{text-align:left;min-height:64px;padding:6px 8px}
.op.card b{font-size:16.5px;white-space:nowrap;overflow:hidden}
.op.card small{font-size:13px;line-height:1.3}
.row{display:flex;gap:6px}
.op.mini{min-height:46px;padding:6px 10px;text-align:center;flex:0 0 auto}
.op.mini b{font-size:16px}
.op.mini.end{flex:1 1 auto}
.ln.guard{color:var(--c)}
.ln.old.guard{color:#3a8394}
.ln.miss,.ln.dim{color:var(--w2)}
.u.en .x{line-height:1.3}
.u .x>span{display:inline-block}
/* 舞台 */
.stage{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:2px}
.side{display:flex;flex-direction:column;justify-content:space-around;gap:2px;min-width:0}
.st{display:flex;align-items:center;gap:3px;min-height:70px;transition:transform .12s steps(2)}
.st .u{flex:1 1 0;min-width:0;margin:0;padding:2px 3px}
.st .u .n{gap:0 4px;font-size:13px;line-height:1.2;letter-spacing:-.02em}
.st .u .n small{font-size:11px;color:var(--w2)}
.hud:has(.stage){-webkit-mask-image:none!important;mask-image:none!important}
.glass:has(.stage){grid-template-rows:38fr 19fr 43fr}
.st .u .x{font-size:12.5px;line-height:1.25;white-space:normal;overflow:visible;min-height:1.25em}
.sp{image-rendering:pixelated;flex:0 0 auto;align-self:flex-end}
span.sp{width:56px}
.al.p0,.er.p0{--s:0px}.al.p1{--s:-9px}.al.p2{--s:0px}.er.p1{--s:9px}
.st .sp{transform:translateX(var(--s,0px))}
.al.go .sp{transform:translateX(calc(var(--s,0px) + 8px))}.er.go .sp{transform:translateX(calc(var(--s,0px) - 8px))}
.sp.fall{transform:rotate(-90deg) scale(.9);filter:brightness(.45)}
.sp.gone{visibility:hidden}
</style>'''
eng = open('/home/claude/kai/engine.js').read()
ui = 'const SPRITES = ' + open('/home/claude/kai/px/sprites.json').read() + ';\n' + open('/home/claude/kai/ui.js').read()
out = shell + '\n' + css + '\n<script>\n' + eng + '\n</script>\n<script>\n' + ui + '\n</script>\n</body>\n</html>\n'
# 書体: このページで使う字だけを DotGothic16 から抜き出して埋め込む
import glob, base64, io
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.merge import Merger
body = re.sub(r'(?:font/woff2|image/png);base64,[A-Za-z0-9+/=]+', '', out)
chars = {c for c in body if ord(c) >= 0x80 and not c.isspace()} | {chr(c) for c in range(0x20, 0x7f)}
parts = []
for f in sorted(glob.glob('/home/claude/fonts3/dg16/files/*-400-normal.woff2')):
    t = TTFont(f); cm = t.getBestCmap(); have = [c for c in chars if ord(c) in cm]
    if not have: continue
    o = subset.Options(); o.flavor = None; o.layout_features = []; o.notdef_outline = True; o.name_IDs = ['*']; o.hinting = False
    ss = subset.Subsetter(o); ss.populate(text=''.join(have)); ss.subset(t); t.flavor = None
    p = f'/tmp/kai_{len(parts)}.ttf'; t.save(p); parts.append(p)
fnt = Merger().merge(parts)
if 'FFTM' in fnt: del fnt['FFTM']
fnt.flavor = 'woff2'; buf = io.BytesIO(); fnt.save(buf)
out = re.sub(r'font/woff2;base64,[A-Za-z0-9+/=]+', 'font/woff2;base64,' + base64.b64encode(buf.getvalue()).decode(), out, count=1)
cm = fnt.getBestCmap(); print('書体にない字:', ''.join(sorted(c for c in chars if ord(c) > 0x7f and ord(c) not in cm)), ' 書体', len(buf.getvalue()) // 1024, 'KB')
open('/home/claude/kai/kai.html', 'w').write(out)
print(len(out))
