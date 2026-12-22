from PIL import Image
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={"width":393,"height":760},device_scale_factor=2); er=[]
    pg.on("pageerror",lambda e:er.append(str(e)))
    pg.goto("file:///home/claude/kai/kai.html"); pg.wait_for_timeout(300); pg.locator(".op",has_text="登る").click(); pg.wait_for_timeout(300)
    for i,ids in enumerate([["strayW","dog","argus"],["strak","strayS"]]):
        pg.evaluate("""([ids,i])=>{const R=__d.R,K=__d.K;R.phase='map';R.battle=null;R.step=8;R.nodes=[{t:'boss'}];R.party[0].skills=['smash','behead','huntMark','gouge'].map(id=>({id,up:0}));R.boss={ids,name:i?'眠らぬシオン':'—',map:i?'墓標の石段':'崩れ門'};K.choose(R,0);const b=R.battle;b.enemies[0].mark={acc:24,cap:88,t:2,m:1};b.enemies[0].bleed=6;b.party[2].block=28;__d.route()}""",[ids,i]); pg.wait_for_timeout(1700); pg.screenshot(path=f"px/m{i}.png")
        print(pg.evaluate("[hudV.scrollHeight-hudV.clientHeight,menuV.scrollHeight-menuV.clientHeight]"))
    for _ in range(3): pg.locator(".op",has_text="ガード").click(); pg.wait_for_timeout(120)
    pg.wait_for_selector(".er.go"); pg.wait_for_timeout(150); pg.screenshot(path="px/m2.png"); print(er)
a=[Image.open(f'px/m{i}.png') for i in(0,1,2)];o=Image.new('RGB',(a[0].width*3+32,a[0].height),'#555')
for i,x in enumerate(a):o.paste(x,(i*(x.width+16),0))
o.save('px/stage_sample.png')
