from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    br=p.chromium.launch(); errs=[]
    pg=br.new_page(viewport={"width":1280,"height":900})
    pg.on("pageerror",lambda e: errs.append(str(e)+" "+str(e.stack)[:400]))
    pg.route("**/fonts.googleapis.com/**",lambda r:r.abort())
    pg.goto("file:///tmp/test.html")
    seen=set(); shots=0
    for run in range(1):
        if run: pg.click("#newrun")
        visited=set()
        pg.evaluate("(()=>{const R=__t.R; R.stage=3; R.map='oldbase'; R.step=8; R.frags=3; R.fragStage=true; R.nodes=R.genNodes();})()")
        for step in range(2000):
            if pg.locator("#newrun").count(): break
            pg.evaluate("for(const u of __t.R.members){u.max=999;u.hp=Math.max(u.hp,900)}; __t.R.rub=Math.max(__t.R.rub,500)")
            if not pg.locator("#board").is_hidden():
                if pg.locator("#again").count(): pg.click("#again"); continue
                for ci in range(3):
                    c=pg.locator("#party .card").nth(ci)
                    if c.locator(".act.on").count(): continue
                    acts=c.locator(".act:not([disabled])")
                    if acts.count()==0: continue
                    acts.nth(acts.count()-1 if step%3==0 else 0).click()
                    t=pg.locator(".card.targetable")
                    if t.count(): t.first.click()
                if not pg.locator("#go").is_disabled(): pg.click("#go")
                continue
            h2=pg.locator("#runview h2").inner_text(); key=h2.split(" ")[0]
            if key not in seen and shots<8: pg.screenshot(path=f"/tmp/pc4_{shots}.png", full_page=True); shots+=1
            seen.add(key)
            if pg.locator("[data-gate]").count(): pg.locator("[data-gate='1']").click(); continue
            if pg.locator("[data-relic]").count(): pg.locator("[data-relic]").first.click(); continue
            if pg.locator("[data-ups],[data-upr]").count(): pg.locator("[data-ups],[data-upr]").first.click(); continue
            if pg.locator("[data-small]:not([disabled])").count(): pg.locator("[data-small]:not([disabled])").first.click(); continue
            if pg.locator("[data-skill]").count(): pg.locator("[data-skill]").first.click(); continue
            if pg.locator("[data-upt]").count(): pg.locator("[data-upt]").first.click(); continue
            if pg.locator("[data-upe]").count(): pg.locator("[data-upe]").first.click(); continue
            if "トレーダー" in h2 and pg.locator("[data-buy]:not([disabled])").count() and step%4!=3:
                pg.locator("[data-buy]:not([disabled])").nth(step % pg.locator("[data-buy]:not([disabled])").count()).click(); continue
            if pg.locator("[data-ev]:not([disabled])").count():
                evs=pg.locator("[data-ev]:not([disabled])"); evs.nth(evs.count()-1 if "小屋" in h2 else 0).click(); continue
            if pg.locator("#nextbtn").count(): pg.locator("#nextbtn").click(); continue
            nodes=pg.locator("[data-node]"); n=nodes.count()
            names=[nodes.nth(i).locator("b").inner_text() for i in range(n)]
            order=["トレーダー","安全地帯","イベント","強敵","戦闘","ボス戦"]
            i=min(range(n), key=lambda i:(names[i] in visited, order.index(names[i]) if names[i] in order else 99))
            visited.add(names[i]); nodes.nth(i).click()
        print("run",run,"final:", pg.locator("#runview h2").inner_text() if pg.locator("#newrun").count() else "unfinished",
              pg.evaluate("__t.R.members.map(u=>u.name+':'+u.skills.join(',')+' up='+u.up.join(','))"), pg.evaluate("__t.R.journal.slice(-4)"))
    print("seen screens:", seen); print("errors:",errs)
    br.close()
