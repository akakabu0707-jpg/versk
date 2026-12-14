import random
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    br=p.chromium.launch(); errs=[]
    pg=br.new_page(viewport={"width":390,"height":844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.route("**/fonts.googleapis.com/**",lambda r:r.abort())
    pg.goto("file:///tmp/term_test.html")
    pg.wait_for_timeout(1500); pg.screenshot(path="/tmp/t_title.png")
    rnd=random.Random(4); shots={}
    boost = True
    for runno in range(2):
        for step in range(2500):
            if boost: pg.evaluate("if(__t.R){for(const u of __t.R.members){u.max=Math.max(u.max,600);u.hp=Math.max(u.hp,500)}; __t.R.rub=Math.max(__t.R.rub,400)}")
            mt=pg.locator(".mt").inner_text()
            key=mt.split(" ")[1] if " " in mt else mt
            if key not in shots and len(shots)<10:
                pg.wait_for_timeout(300); pg.screenshot(path=f"/tmp/t_{len(shots)}.png"); shots[key]=len(shots)
            if mt.startswith("> 終了"):
                break
            opsl=pg.locator(".op:not([disabled])"); n=opsl.count()
            labels=[opsl.nth(i).locator("b").inner_text() for i in range(n)]
            # prefer progressing options
            pref=[i for i,l in enumerate(labels) if not l.startswith("状態") and not l.startswith("◀") and not l.startswith("やめる") and not l.startswith("戻る") and "画面効果" not in l and "文字送り" not in l]
            if mt.startswith("> VERSK"): i=[k for k,l in enumerate(labels) if l.startswith("出撃")][0]
            elif "難易度" in mt: i=[k for k,l in enumerate(labels) if "PATROL" in l][0]
            elif "分隊を編成" in mt: i=[k for k,l in enumerate(labels) if "出撃" in l][0]
            elif "所持" in mt and rnd.random()<0.5: i=[k for k,l in enumerate(labels) if "店を出る" in l][0]
            else: i=rnd.choice(pref) if pref else 0
            opsl.nth(i).evaluate("e=>e.click()")
        print("run",runno,"ended at:",pg.locator(".mt").inner_text(), "| log tail:", pg.locator(".ln").last.inner_text())
        pg.locator(".op").first.evaluate("e=>e.click()")
    print("screens:",list(shots.keys()))
    print("scrollWidth", pg.evaluate("document.documentElement.scrollWidth"), "errors:", errs)
    br.close()
