import random, sys
from playwright.sync_api import sync_playwright
RUNS=int(sys.argv[1]) if len(sys.argv)>1 else 3
with sync_playwright() as p:
    br=p.chromium.launch(); errs=[]
    pg=br.new_page(viewport={"width":390,"height":844}, device_scale_factor=2, has_touch=True, is_mobile=True)
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('thr-kai-pref', JSON.stringify({fx:false,speed:0,gfx:GFX}))".replace('GFX',sys.argv[2] if len(sys.argv)>2 else 'true'))
    pg.goto("file:///home/claude/kai/kai.html"); pg.wait_for_timeout(500)
    rnd=random.Random(3); shots=0; menus=set(); wide=set(); reloaded=False
    for run in range(RUNS):
        for step in range(1500):
            mt=pg.locator(".mt").inner_text(); menus.add(mt[:6])
            if run%2==0 and mt=="行き先": pg.evaluate("for(const u of __d.R.party){u.max=u.hp=400}")
            if __import__("random").random()<.02: assert not pg.evaluate("document.querySelectorAll('.ch').length>12")
            ops=pg.locator(".op:not([disabled]),.op2:not([disabled])"); n=ops.count(); labels=[ops.nth(i).evaluate("e=>(e.querySelector(\"b\")||e).innerText") for i in range(n)]
            if mt.endswith("の行動") and shots<2 and pg.evaluate("__d.R.battle.turn>=2"):
                pg.screenshot(path=f"/home/claude/kai/shot{shots}.png"); shots+=1
            if mt.endswith("の行動") and not reloaded and pg.evaluate("__d.R.step>=3"):
                reloaded=True; pg.reload(); pg.wait_for_timeout(400); print("after reload", pg.locator(".op b").all_inner_texts()); pg.locator(".op", has_text="続きから").click(timeout=3000); pg.wait_for_timeout(30); continue
            if mt=="終わり":
                print("run",run,"end:", pg.locator(".ln").all_inner_texts()[-3:]); ops.nth(0).click(); pg.wait_for_timeout(30); break
            if mt=="": i=[k for k,l in enumerate(labels) if l=="登る"][0]
            elif mt.endswith("の行動"):
                cand=[k for k,l in enumerate(labels) if l not in ("状態",) and (l!="戻る" or rnd.random()<0.05) and (not l.startswith("消耗品") or rnd.random()<0.3)]
                i=rnd.choice(cand)
            else:
                cand=[k for k,l in enumerate(labels) if l not in ("状態","状態を見る","戻る","見送る","受け取らない")] or list(range(n))
                if "状態を見る" in labels and rnd.random()<0.05: cand=[labels.index("状態を見る")]
                i=rnd.choice(cand)
            ops.nth(i).click(); pg.wait_for_timeout(10)
        w=pg.evaluate("[...document.querySelectorAll('.ln')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent)")
        for x in w: wide.add(x)
    print("menus:", sorted(menus)); print("overflow:", list(wide)[:6]); print("scrollWidth", pg.evaluate("document.documentElement.scrollWidth"), "errors:", errs)
    br.close()
