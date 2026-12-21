import random, sys
from playwright.sync_api import sync_playwright
RUNS=int(sys.argv[1]) if len(sys.argv)>1 else 3
with sync_playwright() as p:
    br=p.chromium.launch(); errs=[]
    pg=br.new_page(viewport={"width":390,"height":844}, device_scale_factor=2, has_touch=True, is_mobile=True)
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('thr-card-pref', JSON.stringify({fx:false,speed:0}))")
    pg.goto("file:///home/claude/card/card.html"); pg.wait_for_timeout(500)
    rnd=random.Random(3); shots=0; menus=set(); wide=set(); reloaded=False
    for run in range(RUNS):
        for step in range(1500):
            mt=pg.locator(".mt").inner_text(); menus.add(mt[:6])
            ops=pg.locator(".op:not([disabled])"); n=ops.count(); labels=[ops.nth(i).locator("b").inner_text() for i in range(n)]
            if mt.startswith("手札") and shots<2 and pg.evaluate("__d.R.battle.turn>=2"):
                pg.screenshot(path=f"/home/claude/card/shot{shots}.png"); shots+=1
            if mt.startswith("手札") and not reloaded and pg.evaluate("__d.R.step>=3"):
                reloaded=True; pg.reload(); pg.wait_for_timeout(400); print("after reload", pg.locator(".op b").all_inner_texts()); pg.locator(".op", has_text="続きから").click(timeout=3000); pg.wait_for_timeout(30); continue
            if mt=="終わり":
                print("run",run,"end:", pg.locator(".ln").all_inner_texts()[-3:]); ops.nth(0).click(); pg.wait_for_timeout(30); break
            if mt=="": i=[k for k,l in enumerate(labels) if l=="登る"][0]
            elif mt.startswith("手札"):
                cand=[k for k,l in enumerate(labels) if l not in ("状態を見る","ターンを終える") and not l.startswith("消耗品")]
                i=rnd.choice(cand) if cand and rnd.random()<0.9 else labels.index("ターンを終える")
            else:
                cand=[k for k,l in enumerate(labels) if l not in ("状態を見る","戻る","見送る","受け取らない")] or list(range(n))
                if "状態を見る" in labels and rnd.random()<0.05: cand=[labels.index("状態を見る")]
                i=rnd.choice(cand)
            ops.nth(i).click(); pg.wait_for_timeout(10)
        w=pg.evaluate("[...document.querySelectorAll('.ln')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent)")
        for x in w: wide.add(x)
    print("menus:", sorted(menus)); print("overflow:", list(wide)[:6]); print("scrollWidth", pg.evaluate("document.documentElement.scrollWidth"), "errors:", errs)
    br.close()
