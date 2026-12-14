# 断片3つでステージ3のボス直前に飛ばし、gate→Exodus Port→真のクリアまで遊ぶ(HPは底上げ)
import random, sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    br=p.chromium.launch(); errs=[]
    pg=br.new_page(viewport={"width":390,"height":844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.route("**/fonts.googleapis.com/**",lambda r:r.abort())
    pg.goto("file:///tmp/term_test.html"); pg.wait_for_timeout(800)
    pg.evaluate("localStorage.clear()")
    rnd=random.Random(int(sys.argv[1]) if len(sys.argv)>1 else 3); seen=set(); jumped=False; shots=0
    for step in range(3000):
        if jumped: pg.evaluate("if(__t.R){for(const u of __t.R.members){u.max=Math.max(u.max,700);u.hp=Math.max(u.hp,650)}; __t.R.rub=Math.max(__t.R.rub,300)}")
        mt=pg.locator(".mt").inner_text()
        if not jumped and mt.startswith("> 行き先"):
            pg.evaluate("const R=__t.R; R.stage=3; R.map='northcape'; R.step=8; R.frags=3; R.fragStage=true; R.nodes=R.genNodes(); __t.route()")
            jumped=True; continue
        body=pg.locator("body").inner_text()
        for k in ["脱出地点","Exodus Port","OBSIDIAN","Commander Vorne","砲撃","通信妨害","閃光弾","ガード不可","スキル封じ","砲撃目標","真のクリア","強化命令","断片"]:
            if k in body and k not in seen:
                seen.add(k)
                if shots<6: pg.screenshot(path=f"/tmp/s4_{shots}.png"); shots+=1
        if mt.startswith("> 終了"): break
        opsl=pg.locator(".op:not([disabled])"); n=opsl.count()
        labels=[opsl.nth(i).locator("b").inner_text() for i in range(n)]
        if mt.startswith("> VERSK"): i=[k for k,l in enumerate(labels) if l.startswith("出撃")][0]
        elif "難易度" in mt: i=[k for k,l in enumerate(labels) if "PATROL" in l][0]
        elif "分隊を編成" in mt: i=[k for k,l in enumerate(labels) if "出撃" in l][0]
        elif "どうする" in mt and any("Exodus" in l for l in labels): i=[k for k,l in enumerate(labels) if "Exodus" in l][0]
        else:
            pref=[i for i,l in enumerate(labels) if not l.startswith("状態") and not l.startswith("◀") and not l.startswith("やめる") and not l.startswith("戻る")]
            i=rnd.choice(pref) if pref else 0
        opsl.nth(i).evaluate("e=>e.click()")
    print("end:", pg.locator(".ln").last.inner_text())
    print("seen:", sorted(seen))
    print("scrollWidth", pg.evaluate("document.documentElement.scrollWidth"), "errors:", errs)
    br.close()
