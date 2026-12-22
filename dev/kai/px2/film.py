# 解決中の動きをコマ送りで確かめる
from playwright.sync_api import sync_playwright
from PIL import Image
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={"width":393,"height":700},device_scale_factor=1.5); er=[]
    pg.on("pageerror",lambda e:er.append(str(e))); pg.goto("file:///home/claude/kai/kai.html"); pg.wait_for_timeout(200); pg.locator(".op",has_text="登る").click(); pg.wait_for_timeout(300)
    pg.evaluate("""()=>{const R=__d.R,K=__d.K;R.boss=K.ENC.boss[2];const b=R.battle=K.newBattle(R,['dog','argus','strayW'],'battle');R.phase='battle';b.enemies[0].hp=15;R.party[1].hp=8;__d.route()}"""); pg.wait_for_timeout(1500)
    c=lambda t:(pg.locator(".op",has_text=t).first.click(),pg.wait_for_timeout(120))
    c("攻撃"); c("痩せ犬"); c("攻撃"); c("白鴉"); c("ガード")
    fr=[]
    for i in range(40):
        f=f"/tmp/f{i}.png"; pg.locator("#stg").screenshot(path=f,animations="allow"); fr.append(f)
        if pg.locator(".op",has_text="ガード").count(): break
        pg.wait_for_timeout(40)
    pg.wait_for_timeout(700); pg.screenshot(path="/tmp/end.png"); print(len(fr),er)
im=[Image.open(f) for f in fr]; import math
k=max(1,math.ceil(len(im)/12)); im=im[::k][:12]; w,h=im[0].size; o=Image.new('RGB',(w*4,h*3))
for i,x in enumerate(im):o.paste(x,((i%4)*w,(i//4)*h))
o.save('/home/claude/kai/px2/film.png')
