from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={"width":390,"height":844},device_scale_factor=2); errs=[]
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.goto("file:///tmp/term_test.html"); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(800)
    labs=lambda: [pg.locator(".op").nth(i).inner_text().replace("\n"," | ") for i in range(pg.locator(".op").count())]
    print([l for l in labs() if "Recon" in l or "実績" in l])
    pg.locator(".op",has_text="実績").evaluate("e=>e.click()"); pg.wait_for_timeout(300)
    for t in ["出撃","PATROL","出撃 ▶"]:
        pg.locator(".op:not([disabled])",has_text=t).last.evaluate("e=>e.click()"); pg.wait_for_timeout(300)
    # ステージ1のボスを倒した状態にして画面を進める
    pg.evaluate("(()=>{const R=__t.R; R.bossesKilled=['harbor','plant7','plant7']; R.stats.elites=5; R.obsKills=12; __t.route()})()"); pg.wait_for_timeout(1500)
    print([t for t in pg.locator(".ln").all_inner_texts() if "解放" in t])
    pg.screenshot(path="/tmp/meta1.png")
    pg.reload(); pg.wait_for_timeout(800)
    print([l for l in labs() if "Recon" in l or "実績" in l])
    pg.locator(".op",has_text="実績").evaluate("e=>e.click()"); pg.wait_for_timeout(1500)
    print([t for t in pg.locator(".ln").all_inner_texts() if "◆" in t or "◇" in t or "出撃" in t][-8:])
    pg.screenshot(path="/tmp/meta2.png")
    print("errors",errs); br.close()
