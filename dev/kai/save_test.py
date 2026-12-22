# 続きからの確認: 何度読み込み直しても保存が残り、同じ状態に戻るか
from playwright.sync_api import sync_playwright
import random
with sync_playwright() as p:
    br=p.chromium.launch(); bad=0; mism=0; rnd=random.Random(1)
    for k in range(12):
        cx=br.new_context(); pg=cx.new_page(); pg.add_init_script("localStorage.setItem('thr-kai-pref', JSON.stringify({fx:false,speed:0}))")
        pg.goto("http://localhost:8124/kai.html"); pg.locator(".op",has_text="登る").click()
        for i in range(rnd.randint(1,40)):
            o=pg.locator(".op:not([disabled])"); 
            if pg.locator(".mt").inner_text()=="終わり": break
            o.nth(rnd.randrange(o.count())).click()
        if pg.evaluate("!__d.R||['over','clear'].includes(__d.R.phase)"): cx.close(); continue
        pg.wait_for_timeout(400); a=pg.evaluate("JSON.stringify(__d.R)")
        for j in range(2):
            pg.reload(); pg.wait_for_timeout(300)
            if not pg.locator(".op",has_text="続きから").count(): bad+=1; print("消えた",k,j,pg.evaluate("Object.keys(localStorage)")); break
        else:
            pg.locator(".op",has_text="続きから").click(); b=pg.evaluate("JSON.stringify(__d.R)"); L=pg.evaluate("!__d.R.battle||__d.R.battle.party===__d.R.party")
            if a!=b or not L: mism+=1; print("違う",k)
        cx.close()
    print("消えた",bad,"違う",mism)
