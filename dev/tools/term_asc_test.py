import random, sys
from playwright.sync_api import sync_playwright
RUNS=int(sys.argv[1]) if len(sys.argv)>1 else 2
ASC=[9,5,0,8]
with sync_playwright() as p:
    br=p.chromium.launch(); errs=[]
    pg=br.new_page(viewport={"width":390,"height":844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.route("**/fonts.googleapis.com/**",lambda r:r.abort())
    pg.add_init_script("localStorage.setItem('versk-term', JSON.stringify({fx:false,speed:0,tempo:0})); if(!localStorage.getItem('versk-term-meta')) localStorage.setItem('versk-term-meta', JSON.stringify({v:1,unlocked:[],done:{runs:0,elites:0,clears:0,trueClears:0},maxBossStage:0,maxFrags:0,bosses:[],cur:null,trueBy:{silver:true,gold:true},ascOpen:9,ascBest:2}))")
    pg.goto("file:///tmp/term_test.html")
    pg.wait_for_timeout(1200)
    rnd=random.Random(4); seen=set(); maxw=0; wide=[]
    for runno in range(RUNS):
        for step in range(3000):
            pg.evaluate("if(__t.R){for(const u of __t.R.members){u.max=Math.max(u.max,600);u.hp=Math.max(u.hp,500)}; __t.R.rub=Math.max(__t.R.rub,400)}")
            mt=pg.locator(".mt").inner_text()
            seen.add(mt.split(" ")[0][:8])
            if mt.startswith("終わり"): break
            opsl=pg.locator(".op:not([disabled])"); n=opsl.count()
            labels=[opsl.nth(i).locator("b").inner_text() for i in range(n)]
            pref=[i for i,l in enumerate(labels) if not l.startswith("状態") and not l.startswith("やめる") and not l.startswith("戻る") and not l.startswith("前のキャラ") and "画面効果" not in l and "文字送り" not in l and "テンポ" not in l and not l.startswith("実績") and not l.startswith("設定")]
            if any(l.startswith("実績") for l in labels): i=[k for k,l in enumerate(labels) if l.startswith("挑む")][0]
            elif "難易度" in mt: i=[k for k,l in enumerate(labels) if l=="断罪"][0]
            elif mt.startswith("断罪の段"): i=[k for k,l in enumerate(labels) if l.endswith("断罪+%d"%ASC[runno%len(ASC)])][0]; print("asc", labels[i])
            elif mt.startswith("同行者"): i=[k for k,l in enumerate(labels) if l=="登る"][0]
            elif mt.startswith("銀片") and rnd.random()<0.5: i=[k for k,l in enumerate(labels) if "立ち去る" in l][0]
            else: i=rnd.choice(pref) if pref else 0
            opsl.nth(i).evaluate("e=>e.click()")
            if step%25==0:
                w=pg.evaluate("Math.max(0,...[...document.querySelectorAll('.ln')].map(e=>e.scrollWidth-e.clientWidth))")
                if w>0: wide+=pg.evaluate("[...document.querySelectorAll('.ln')].filter(e=>e.scrollWidth>e.clientWidth).map(e=>e.textContent)")
        print("  hud:", pg.locator("#hud").inner_text().replace("\n"," ")[:60])
        print("run",runno,"ended:",pg.locator(".mt").inner_text(),"|",pg.locator(".ln").last.inner_text())
        pg.locator(".op").first.evaluate("e=>e.click()"); pg.wait_for_timeout(300)
    print("menus:",sorted(seen))
    print("overflow lines:",sorted(set(wide))[:15])
    print("scrollWidth", pg.evaluate("document.documentElement.scrollWidth"), "errors:", errs)
    br.close()
