from PIL import Image
import sys
from playwright.sync_api import sync_playwright
HH=int(sys.argv[1]) if len(sys.argv)>1 else 700
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={"width":393,"height":HH},device_scale_factor=3); er=[]
    pg.on("pageerror",lambda e:er.append(str(e)))
    pg.goto("file:///home/claude/kai/kai.html"); pg.wait_for_timeout(300); pg.locator(".op",has_text="登る").click(); pg.wait_for_timeout(300)
    def go(ids,kind,bi,sk=4,extra=""):
        pg.evaluate("""([ids,kind,bi,sk,extra])=>{const R=__d.R,K=__d.K;R.phase='map';R.battle=null;R.party.forEach(u=>{u.hp=u.max});R.party[0].skills=['smash','behead','huntMark','gouge'].slice(0,sk).map(id=>({id,up:0}));R.boss=K.ENC.boss[bi];const o=K.ENC[kind==='boss'?'boss':'elite'];R.step=8;R.nodes=[{t:'boss'}];const sv=R.boss;R.boss={...sv,ids};K.choose(R,0);R.battle.kind=kind;eval(extra);__d.route()}""",[ids,kind,bi,sk,extra]); pg.wait_for_timeout(1500)
    n=0
    def s():
        global n; pg.screenshot(path=f"/home/claude/kai/px2/m{n}.png"); n+=1
    go(["strak","escort","escort"],"boss",1); s()
    go(["strayW","dog","argus"],"battle",2,4,"const b=R.battle;b.enemies[0].mark={acc:24,cap:32,t:2,m:1};b.enemies[1].bleed=6;b.party[2].block=28"); pg.locator(".op",has_text="強打").click(); pg.wait_for_timeout(200); s()
    go(["zarev","escort","escort"],"boss",0,2)
    pg.locator(".op",has_text="攻撃").click(); pg.wait_for_timeout(120); pg.locator(".foe .bd").first.click(position={"x":0,"y":0},force=True); pg.wait_for_timeout(150)
    for _ in range(2): pg.locator(".op",has_text="ガード").click(); pg.wait_for_timeout(130)
    pg.wait_for_selector(".hit",state="attached",timeout=5000); pg.wait_for_timeout(110); s()
    print(er)
a=[Image.open(f'/home/claude/kai/px2/m{i}.png') for i in range(n)];o=Image.new('RGB',(sum(x.width for x in a)+20*(n-1),a[0].height),'#666')
for i,x in enumerate(a):o.paste(x,(i*(x.width+20),0))
o.save('/home/claude/kai/px2/shots.png')
