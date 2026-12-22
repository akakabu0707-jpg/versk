# 全編成で、名札・予告どうしの重なりと枠からのはみ出しを調べる
from playwright.sync_api import sync_playwright
from PIL import Image
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={"width":393,"height":700},device_scale_factor=2); er=[]
    pg.on("pageerror",lambda e:er.append(str(e))); pg.goto("file:///home/claude/kai/kai.html"); pg.wait_for_timeout(200); pg.locator(".op",has_text="登る").click(); pg.wait_for_timeout(300)
    encs=pg.evaluate("""()=>{const E=__d.K.ENC;return [...E.early.map(x=>[x,'battle',2]),...E.late.map(x=>[x,'battle',1]),...E.elite.map(x=>[x,'elite',0]),...E.boss.map((x,i)=>[x.ids,'boss',i])]}""")
    encs.append([["lookout","strayW","dog","strayW"],"battle",2]); shots=[]; bad=0
    for n,(ids,kind,bi) in enumerate(encs):
        for t in range(4):
            r=pg.evaluate("""([ids,kind,bi,t])=>{const R=__d.R,K=__d.K;R.party.forEach(u=>u.hp=u.max);R.boss=K.ENC.boss[bi];const b=R.battle=K.newBattle(R,ids,kind);R.phase='battle';b.log=[];for(let i=0;i<t;i++){b.log=[];K.startTurn(b)}b.enemies.forEach((e,i)=>{if((i+t)%2){e.mark={acc:88,cap:100,t:2,m:1};e.bleed=12}});__d.route();
              const s=document.getElementById('stg').getBoundingClientRect(),o=[];document.querySelectorAll('.ch').forEach(c=>{const nm=c.querySelector('.nm b').textContent;for(const q of ['.pl','.it span','.ft em'])c.querySelectorAll(q).forEach(x=>{const r=x.getBoundingClientRect();if(r.width)o.push([nm,q,r.x-s.x,r.y-s.y,r.right-s.x,r.bottom-s.y])})});
              const bad=[];for(const a of o){if(a[2]<-1||a[3]<-1||a[4]>s.width+1||a[5]>s.height+1)bad.push('外:'+a[0]+a[1]+a.slice(2).map(Math.round));for(const c of o)if(a<c&&a[0]!==c[0]){const w=Math.min(a[4],c[4])-Math.max(a[2],c[2]),h=Math.min(a[5],c[5])-Math.max(a[3],c[3]);if(w>2&&h>2)bad.push(`重:${a[0]}${a[1]}×${c[0]}${c[1]} ${Math.round(w)}x${Math.round(h)}`)}}return bad}""",[ids,kind,bi,t])
            if r: bad+=1; print(ids,t,r)
        pg.wait_for_timeout(60); pg.locator("#stg").screenshot(path=f"/tmp/l{n}.png"); shots.append(f"/tmp/l{n}.png")
    print("問題のあった場面",bad,"/",len(encs)*4,er)
im=[Image.open(f).convert('RGB') for f in shots]; w,h=im[0].size; C=6; o=Image.new('RGB',(C*w//2,((len(im)+C-1)//C)*h//2))
for i,x in enumerate(im): o.paste(x.resize((w//2,h//2)),((i%C)*w//2,(i//C)*h//2))
o.save('/home/claude/kai/px2/all.png')
