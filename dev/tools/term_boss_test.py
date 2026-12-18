# 新ボス8体と画面で戦う(HPを盛って、勝つか一定手数まで)
import random, json
from playwright.sync_api import sync_playwright
MAPS=["chapel","bridge","archive","altar","exodusW","root","heirs","rookery"]
meta={"v":1,"unlocked":[],"done":{"runs":0,"elites":0,"clears":0,"trueClears":0},"maxBossStage":0,"maxFrags":0,"bosses":[],"cur":None,"trueBy":{"silver":True,"gold":True},"ascOpen":0}
with sync_playwright() as p:
    br=p.chromium.launch(); errs=[]
    pg=br.new_page(viewport={"width":390,"height":844}, has_touch=True, is_mobile=True)
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('versk-term', JSON.stringify({fx:false,speed:0,tempo:0})); localStorage.setItem('versk-term-meta', %s)" % json.dumps(json.dumps(meta)))
    pg.goto("file:///tmp/term_test.html"); pg.wait_for_timeout(800)
    rnd=random.Random(3)
    def click(lbl):
        l=pg.locator(".op")
        for i in range(l.count()):
            if l.nth(i).locator("b").inner_text().startswith(lbl): l.nth(i).evaluate("e=>e.click()"); pg.wait_for_timeout(60); return True
        return False
    click("挑む"); click("断罪"); click("断罪+0"); click("登る"); click("持っていかない")
    for k in MAPS:
        pg.evaluate("""k=>{const R=__t.R; R.relicOffer=null; R.startOffer=false; R.phase='map'; R.stage=STAGES.findIndex(s=>s.maps.includes(k))+1; R.map=k; R.step=R.steps; R.nodes=R.genNodes();
          for(const u of R.members){u.max=900;u.hp=900;u.skills=u.pool.slice(0,3);} __t.route();}""", k)
        pg.wait_for_timeout(200); seen=[]
        click("ボス戦")
        for step in range(500):
            mt=pg.locator(".mt").inner_text()
            if not pg.evaluate("!!(__t.B && !__t.B.result)"): break
            opsl=pg.locator(".op:not([disabled])"); n=opsl.count()
            labels=[opsl.nth(i).locator("b").inner_text() for i in range(n)]
            pref=[i for i,l in enumerate(labels) if not l.startswith(("状態","戻る","前のキャラ","やめる"))]
            i=rnd.choice(pref) if pref else 0
            opsl.nth(i).evaluate("e=>e.click()"); pg.wait_for_timeout(15)
        lines=pg.locator(".ln").all_inner_texts()
        b=pg.evaluate("__t.B ? [__t.B.result, __t.B.turn, __t.B.enemies.map(e=>e.name+':'+e.hp).join(' ')] : null")
        print(k, b)
        wide=pg.evaluate("[...document.querySelectorAll('.ln')].filter(e=>e.scrollWidth>e.clientWidth).map(e=>e.textContent)")
        if wide: print("  overflow:", wide[:3])
        # 戦闘後、マップに戻す
        pg.evaluate("__t.R.phase='map'; __t.R.battle=null;")
    print("errors:", errs)
    br.close()
