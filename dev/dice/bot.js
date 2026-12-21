// ダイス版のボット: 第一層を通しで遊ぶ(難しさの目安)
const D = require("./engine.js").DICE;
const N = +(process.argv[2] || 200), VERB = process.env.V;

function incoming(b) {
  let s = 0;
  for (const a of b.intents) { const e = b.enemies.find(x => x.id === a.e); if (!e || e.hp <= 0 || a.k !== "atk") continue; s += Math.floor((a.n + (e.atkB || 0)) * (e.weak ? 0.5 : 1)) * a.hits; }
  return s;
}
// 振り直し: 2個以上ある目と、5・6を残す
function rerollPhase(b) {
  for (let g = 0; g < 4 && b.free > 0 && D.canReroll(b); g++) {
    const vals = D.handVals(b), cnt = {}; for (const v of vals) cnt[v] = (cnt[v] || 0) + 1;
    const y = D.yakuOf(vals);
    if (["three", "full", "four", "five", "stair4", "stair5"].includes(y.id)) break;
    let kept = 0;
    for (const d of b.dice) if (!d.gone) { d.keep = cnt[d.v] >= 2 || d.v >= 5; if (d.keep) kept++; }
    if (kept === D.live(b).length) break;
    D.reroll(b);
  }
}
function evalOpt(b, s, combo, t) {
  const sk = D.SK[s.id], vals = combo.map(i => b.dice[i].v), c = D.skC(b.hero, s), m = b.mult || D.multOf(b), h = b.hero;
  const inc = Math.max(0, incoming(b) - b.block);
  switch (s.id) {
    case "attack": return vals[0] * c * m;
    case "slash": case "drain": return vals[0] * c * m + (s.id === "drain" ? 3 : 0);
    case "twin": return D.sum(vals) * c * m;
    case "crush": case "flow": case "chain": return D.sum(vals) * c * m;
    case "reckless": return D.sum(vals) * c * m - 8;
    case "sweep": return vals[0] * c * m * D.alive(b).length;
    case "mend": case "pray": return Math.min(vals[0] * c * m, h.max - h.hp) * 0.9;
    case "brace": case "wall": return Math.min(D.sum(vals) * c * m, inc);
    case "blind": { const big = b.intents.filter(a => a.k === "atk" && a.e === t.id).reduce((s2, a) => s2 + a.n * a.hits, 0); return t.weak ? 0 : Math.min(big / 2, inc); }
    case "bleed": return t.bleedT > 0 ? 0 : vals[0] * c * Math.min(3, Math.ceil(t.hp / (vals[0] * c)));
    case "mark": return t.mark > 0 ? 0 : 12;
    case "riposte": return b.intents.filter(a => a.k === "atk").reduce((s2, a) => s2 + a.hits, 0) * vals[0] * c * 0.8;
    case "breath": return 4;
    case "hone": return D.live(b).filter(d => !d.used && d.id !== combo[0]).length * c * 2;
    case "flip": return 3;
  }
  return 0;
}
function placePhase(b) {
  for (let g = 0; g < 12 && !b.result; g++) {
    const inc = Math.max(0, incoming(b) - b.block);
    const tgts = D.alive(b).sort((x, y) => x.hp - y.hp);
    let best = null;
    b.hero.skills.forEach((s, si) => {
      for (const cb of D.combos(b, s)) {
        const sk = D.SK[s.id], tlist = sk.tgt === "enemy" ? tgts : [null];
        for (const t of tlist) {
          const val = evalOpt(b, s, cb, t || tgts[0]);
          const blockLoss = inc > 0 ? Math.min(inc, D.sum(cb.map(i => b.dice[i].v)) * (b.mult || D.multOf(b))) : 0;
          const score = val - blockLoss * 1.1;
          if (!best || score > best.score) best = { score, si, cb, t, extra: s.id === "flip" ? b.dice.find(d => !d.gone && !d.used && !cb.includes(d.id) && d.v <= 2)?.id : null };
        }
      }
    });
    if (!best || best.score <= 0) break;
    if (D.SK[b.hero.skills[best.si].id].pickDie && best.extra == null) break;
    D.place(b, best.si, best.cb, best.t && best.t.id, best.extra);
  }
}
function battleTurn(b) {
  const h = b.hero;
  if (h.items.length) { const i = h.items.indexOf("herb"); if (i >= 0 && h.hp < h.max * 0.4) D.useItem(b, i); const j = h.items.indexOf("bomb"); if (j >= 0 && D.alive(b).length >= 2) D.useItem(b, j); }
  if (b.result) return;
  rerollPhase(b); placePhase(b); if (!b.result) D.endTurn(b);
}
function play(seed) {
  const run = D.newRun(seed);
  for (let guard = 0; guard < 400; guard++) {
    if (run.phase === "map") {
      const h = run.hero, ns = run.nodes, pr = t => ({ boss: 9, rest: h.hp < h.max * 0.55 ? 8 : 1, elite: h.hp > h.max * 0.7 ? 6 : 0, trader: h.gold >= 80 ? 5 : 1, battle: 4 })[t];
      let bi = 0; ns.forEach((n, i) => { if (pr(n.t) > pr(ns[bi].t)) bi = i; });
      D.choose(run, bi);
    } else if (run.phase === "battle") {
      const b = run.battle; let t = 0; while (!b.result && t++ < 60) battleTurn(b);
      if (!b.result) b.result = "lose";
      if (VERB) console.log(run.step, b.kind, b.result, run.hero.hp, b.turn);
      D.endBattle(run);
    } else if (run.phase === "reward") {
      const rw = run.reward, h = run.hero;
      if (rw.relics && rw.relics.length) h.relics.push(rw.relics[0]);
      const sk = rw.picks.find(p => p.k === "skill"), cv = rw.picks.find(p => p.k !== "skill");
      if (sk && h.skills.length < D.SKILL_CAP) D.takePick(run, sk); else if (cv) D.takePick(run, cv);
      D.finishReward(run);
    } else if (run.phase === "rest") {
      const h = run.hero;
      if (h.hp < h.max * 0.7) D.restHeal(run); else { const i = h.skills.findIndex(s => !s.lv); if (i >= 0) D.upgrade(run, i); D.finishReward(run); }
    } else if (run.phase === "trader") {
      const g = run.shop.goods;
      for (let i = 0; i < g.length; i++) { const x = g[i]; if (x.k === "relic" || (x.k === "skill" && run.hero.skills.length < D.SKILL_CAP) || (x.k === "heal" && run.hero.hp < run.hero.max * 0.5)) D.buy(run, i); }
      D.finishReward(run);
    } else break;
  }
  return run;
}
let win = 0; const death = {}; let hpSum = 0, turns = 0;
for (let s = 1; s <= N; s++) {
  let run; try { run = play(s * 7919); } catch (e) { console.log("例外 seed", s, e.stack.split("\n").slice(0, 3).join(" ")); process.exit(1); }
  if (run.phase === "clear") { win++; hpSum += run.hero.hp; }
  else { const k = `${run.step}`; death[k] = (death[k] || 0) + 1; }
}
console.log(`第一層 踏破 ${win}/${N}(${Math.round(win / N * 100)}%)  勝ったときの残りHP平均 ${win ? Math.round(hpSum / win) : 0}  全滅した地点:`, JSON.stringify(death));
