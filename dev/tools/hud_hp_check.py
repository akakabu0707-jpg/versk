from playwright.sync_api import sync_playwright
import random, sys
seed=int(sys.argv[1]) if len(sys.argv)>1 else 3
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={"width":393,"height":852},has_touch=True,is_mobile=True); errs=[]
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.route("**/fonts.googleapis.com/**",lambda r:r.abort())
    pg.goto("file:///tmp/term_test.html"); pg.evaluate("localStorage.clear(); localStorage.setItem('versk-term', JSON.stringify({fx:true,speed:14,tempo:0}))"); pg.reload(); pg.wait_for_timeout(700)
    pg.evaluate("""(()=>{ const o=Battle.prototype.say; Battle.prototype.say=function(t,c){ o.call(this,t,c); if(!this.silent&&this.log.length){ this.log[this.log.length-1].snap=Object.fromEntries([...this.party,...this.enemies].map(x=>[x.id,Math.max(0,x.hp)])); } };
      window.__mm=[]; window.__used=new Set();
      const chk=(n)=>{ const B=__t.B; if(!B||!n||n.__done) return; const txt=n.textContent; if(!txt) return;
         const idx=n.dataset.li==null?-1:+n.dataset.li; if(idx<0||!B.log[idx]||!B.log[idx].snap||B.log[idx].t!==txt) return; n.__done=true; __used.add(idx); const l=B.log[idx];
         const hud={}; document.querySelectorAll('#hud .u').forEach(u=>{ hud[u.dataset.id]=+u.querySelector('.n span').textContent; });
         for(const id in l.snap) if(hud[id]!==undefined && hud[id]!==l.snap[id]) __mm.push(l.t+' | '+id+' hud='+hud[id]+' real='+l.snap[id]); };
      new MutationObserver(ms=>{ for(const m of ms){ const n=m.target.nodeType===3?m.target.parentNode:(m.addedNodes[0]||m.target); if(n&&n.classList&&n.classList.contains('ln')) chk(n); else if(m.addedNodes) for(const a of m.addedNodes) if(a.classList&&a.classList.contains('ln')) chk(a); } }).observe(document.getElementById('log'),{childList:true,subtree:true,characterData:true});
    })()""")
    C=lambda t: pg.locator(".op:not([disabled])",has_text=t).last.evaluate("e=>e.click()")
    for t in ["出撃","PATROL","出撃 ▶"]: C(t); pg.wait_for_timeout(200)
    rnd=random.Random(seed)
    encs=['["strayW","strayS","dog"]','["bomber","trapper","strayS"]','["thrower","brute","smedic"]','["zealot","volk","strayW"]','["looter","lookout","dog"]']
    for fight in range(3):
        pg.evaluate("(()=>{const R=__t.R; for(const u of R.members){u.skills=[...u.pool].slice(%d,%d+3); u.hp=u.max;} R.items=['grenade','medkit','stun']; R.startBattle(%s,'battle'); window.__used=new Set(); __t.route()})()" % (fight, fight, encs[fight]))
        pg.wait_for_timeout(400)
        for step in range(300):
            mt=pg.locator(".mt").inner_text()
            if "戦闘終了" in mt: break
            if "交戦中" in mt: pg.wait_for_timeout(80); continue
            for w in range(60):
                if pg.evaluate("(()=>{const l=document.querySelector('#log .ln:last-child'); return !l || l.classList.contains('cur');})()"): break
                pg.wait_for_timeout(50)
            ops=pg.locator(".op:not([disabled])"); n=ops.count()
            labs=[ops.nth(i).locator("b").inner_text() for i in range(n)]
            cand=[i for i,l in enumerate(labs) if l not in ("戻る","状態を見る")]
            ops.nth(rnd.choice(cand) if cand else 0).evaluate("e=>e.click()"); pg.wait_for_timeout(20)
    mm=pg.evaluate("__mm"); print("mismatches", len(mm)); print("\n".join(mm[:25])); print("errors",errs); br.close()
