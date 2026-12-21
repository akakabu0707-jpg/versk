import random, sys
from playwright.sync_api import sync_playwright
RUNS=int(sys.argv[1]) if len(sys.argv)>1 else 2
with sync_playwright() as p:
    br=p.chromium.launch(); errs=[]
    pg=br.new_page(viewport={"width":390,"height":844}, device_scale_factor=2, has_touch=True, is_mobile=True)
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('thr-dice-pref', JSON.stringify({fx:false,speed:0}))")
    pg.goto("file:///home/claude/dice/dice.html"); pg.wait_for_timeout(500)
    rnd=random.Random(5); shots=0; menus=set(); wide=set()
    for run in range(RUNS):
        for step in range(900):
            mt=pg.locator(".mt").inner_text(); menus.add(mt[:8])
            ops=pg.locator(".op:not([disabled])"); n=ops.count(); labels=[ops.nth(i).locator("b").inner_text() for i in range(n)]
            if mt.startswith("役:") and shots<2 and pg.evaluate("__d.R && __d.R.battle && __d.R.battle.turn>=2"):
                pg.screenshot(path=f"/home/claude/dice/shot{shots}.png"); shots+=1
            if mt=="終わり":
                print("run",run,"end:", pg.locator(".ln").all_inner_texts()[-2:]); ops.nth(0).click(); pg.wait_for_timeout(30); break
            if mt=="" : i=[k for k,l in enumerate(labels) if l=="登る"][0]
            elif mt.startswith("捧げる"):
                pg.locator(".die.tap").first.click(); pg.wait_for_timeout(15); continue
            elif mt.startswith("裏返す"):
                pg.locator(".die.tap").first.click(); pg.wait_for_timeout(15); continue
            elif mt.startswith("役:") and "この出目で決める" in labels:
                # 2つ目以降の振り直しは捧げない。ランダムに残して1回振る
                if "振り直す(無料" in "".join(labels) and rnd.random()<0.7:
                    for d in pg.locator(".die.tap").all():
                        if rnd.random()<0.5: d.click()
                    i=[k for k,l in enumerate(labels) if l.startswith("振り直す")][0]
                else: i=labels.index("この出目で決める")
            elif mt.startswith("役:"):
                cand=[k for k,l in enumerate(labels) if l not in ("状態を見る","ターンを終える") and not l.startswith("消耗品")]
                i=rnd.choice(cand) if cand and rnd.random()<0.85 else labels.index("ターンを終える")
            else:
                cand=[k for k,l in enumerate(labels) if l not in ("状態を見る","戻る","やめる","見送る","受け取らない")] or list(range(n))
                i=rnd.choice(cand)
            ops.nth(i).click(); pg.wait_for_timeout(15)
        w=pg.evaluate("[...document.querySelectorAll('.ln')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent)")
        for x in w: wide.add(x)
    print("menus:", sorted(menus)); print("overflow:", list(wide)[:6]); print("scrollWidth", pg.evaluate("document.documentElement.scrollWidth"), "errors:", errs)
    br.close()
