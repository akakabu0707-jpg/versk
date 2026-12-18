# 祭壇と遺物の画面テスト
from playwright.sync_api import sync_playwright
import json
V=lambda *fx: {"base":"指輪","fx":list(fx)}
meta={"v":1,"unlocked":[],"done":{"runs":0,"elites":0,"clears":0,"trueClears":0},"maxBossStage":0,"maxFrags":0,"bosses":[],"cur":None,
      "trueBy":{"silver":True,"gold":True},"ascOpen":2,"ash":30,"vest":[V("dmg"),V("silver","maxHp"),V("ap1","cut","heal"),V("dmg","cut","heal","relic"),V("mark"),V("bleed","rest")]}
with sync_playwright() as p:
    br=p.chromium.launch(); errs=[]
    pg=br.new_page(viewport={"width":390,"height":844}, has_touch=True, is_mobile=True)
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('versk-term', JSON.stringify({fx:false,speed:0,tempo:0})); localStorage.setItem('versk-term-meta', %s)" % json.dumps(json.dumps(meta)))
    pg.goto("file:///tmp/term_test.html"); pg.wait_for_timeout(800)
    def ops(): l=pg.locator(".op"); return [(l.nth(i).locator("b").inner_text(), l.nth(i).get_attribute("disabled")) for i in range(l.count())]
    def click(lbl):
        l=pg.locator(".op"); 
        for i in range(l.count()):
            if l.nth(i).locator("b").inner_text().startswith(lbl): l.nth(i).evaluate("e=>e.click()"); pg.wait_for_timeout(150); return
        raise Exception("no "+lbl+" in "+str(ops()))
    mt=lambda: pg.locator(".mt").inner_text()
    print("title:", [o[0] for o in ops()])
    click("祭壇"); print(mt(), ops()[:3])
    click("主のない"); print(mt(), ops()); click("分解する"); click("分解する"); print("after break:", mt())
    pg.evaluate("localStorage.setItem('versk-term-meta', JSON.stringify({...JSON.parse(localStorage.getItem('versk-term-meta'))}))")
    click("小さな祈り"); print("pray:", mt(), pg.locator(".ln").last.inner_text())
    click("擦り切れた"); click("振り直す"); print("reroll menu:", mt(), [o for o in ops()]); pg.locator(".op").nth(1).evaluate("e=>e.click()"); pg.wait_for_timeout(150); print("  ->", pg.locator(".ln").last.inner_text(), "|", mt())
    click("封じる"); pg.locator(".op").nth(1).evaluate("e=>e.click()"); pg.wait_for_timeout(150); print("lock ->", pg.locator(".ln").last.inner_text())
    click("振り直す"); print("reroll after lock:", ops())
    click("戻る"); click("磨き直す"); print("polish menu:", ops()); pg.locator(".op:not([disabled])").nth(1).evaluate("e=>e.click()"); pg.wait_for_timeout(150); print("  ->", pg.locator(".ln").last.inner_text())
    click("戻る"); click("戻る"); click("挑む"); click("断罪"); click("断罪+2"); click("登る"); print("vestPick:", mt(), [o[0] for o in ops()])
    click("煤けた"); print("start:", mt(), "|", " / ".join(pg.locator(".ln").all_inner_texts()[-4:]))
    # ランを終わらせる(全滅)→遺物を拾う
    pg.evaluate("__t.R.phase='over'; __t.R.stage=4; window.__t.route ? __t.route() : 0")
    pg.wait_for_timeout(300)
    print("end:", mt(), "|", " / ".join(pg.locator(".ln").all_inner_texts()[-6:]))
    print("errors:", errs)
    br.close()
