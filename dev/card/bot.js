// カード版のボット: 第一層を通しで遊ぶ(難しさの目安)。それなりに賢い欲張り方
const C = require("./engine.js").CARD;
const N = +(process.argv[2] || 200), VERB = process.env.V;

function incoming(b) {
  let s = 0;
  for (const a of b.intents) { const e = b.enemies.find(x => x.id === a.e); if (!e || e.hp <= 0 || a.k !== "atk") continue; s += (a.n + e.atkB) * a.hits; }
  return s;
}
// 1枚の価値をざっくり見積もる(試しに使ってみて、敵HPの減りと守りの増えを測る)
function simScore(b, i, tid) {
  const snap = JSON.stringify(b), log = b.log.length;
  const before = C.alive(b).reduce((s, e) => s + e.hp, 0), killsB = C.alive(b).length, blk = b.block, hp = b.hero.hp, hand = b.hand.length, ap = b.ap;
  const bb = JSON.parse(snap); bb.hero = b.hero; // ヒーローは共有なのでHPを戻す
  const hcopy = JSON.stringify(b.hero);
  for (const c of bb.hand) C.defOf(c);
  C.play(bb, i, tid);
  const dmg = before - C.alive(bb).reduce((s, e) => s + e.hp, 0), kills = killsB - C.alive(bb).length;
  const inc = Math.max(0, incoming(bb) - blk);
  const blkGain = Math.min(bb.block - blk, inc);
  const drawn = bb.hand.length - (hand - 1), apGain = bb.ap - (ap - C.cardCost(b.hand[i]));
  const selfDmg = hp - b.hero.hp;
  Object.assign(b.hero, JSON.parse(hcopy));
  const bleedAdd = bb.enemies.reduce((s, e) => s + (e.bleed || 0), 0) - b.enemies.reduce((s, e) => s + (e.bleed || 0), 0);
  const markAdd = bb.enemies.filter((e, k) => e.mark > b.enemies[k].mark).length;
  let sc = dmg + kills * 8 + blkGain * 2.2 + drawn * 3 + apGain * 4 + bleedAdd * 1.6 + markAdd * 5 - selfDmg;
  const d = C.CARDS[b.hand[i].id];
  if (["hone", "bloodRite", "headhunt", "ashFire"].includes(b.hand[i].id)) sc += b.turn <= 2 ? 12 : 4;
  if (b.hand[i].id === "breath") sc += 5;
  if (b.hand[i].id === "prayer") sc = Math.min(8, b.hero.max - b.hero.hp) * 0.8;
  if (b.hand[i].id === "lastResort") sc = b.hand.some((c, k) => k !== i && c.id !== "ash" && C.cardCost(c) > b.ap) ? 8 : 0;
  if (d.kw && d.kw.includes("charge") && b.turn < 3 && b.hand.length > 2) sc *= 0.6; // 溜めは少し寝かせたい
  return sc / Math.max(0.6, C.cardCost(b.hand[i]));
}
function battleTurn(b) {
  const h = b.hero;
  const hi = h.items.indexOf("herb"); if (hi >= 0 && h.hp < h.max * 0.35) C.useItem(b, hi);
  const bi = h.items.indexOf("bomb"); if (bi >= 0 && (C.alive(b).length >= 2 || b.kind !== "battle")) C.useItem(b, bi);
  const ii = h.items.indexOf("ink"); if (ii >= 0 && b.kind !== "battle") C.useItem(b, ii);
  for (let g = 0; g < 20 && !b.result; g++) {
    let best = null;
    const tg = C.alive(b).sort((x, y) => x.hp - y.hp);
    b.hand.forEach((c, i) => {
      if (!C.canPlay(b, i)) return;
      const ts = C.CARDS[c.id].tgt === "enemy" ? tg : [null];
      for (const t of ts) { const s = simScore(b, i, t && t.id); if (!best || s > best.s) best = { s, i, t }; }
    });
    if (!best || best.s <= 0.5) break;
    C.play(b, best.i, best.t && best.t.id);
  }
  if (!b.result) C.endTurn(b);
}
// 報酬の好み: 強い順。山札が薄いうちは何でも取る、厚くなったら選ぶ
const LIKE = { frenzy: 9, headhunt: 6, bloodRite: 6, execute: 8, whirl: 8, reckless: 7, openWound: 6, bleedEdge: 7, sawEdge: 6, bigSwing: 6, hone: 7, firstCut: 6, quick: 6, gale: 5, sweep: 6, ironWall: 6, riposte: 5, stand: 5, shieldBash: 4, patience: 4, sentence: 5, huntEye: 5, bloodlet: 5, breath: 4, lastResort: 3, prayer: 4, ashFire: 4 };
function play(seed) {
  const run = C.newRun(seed);
  for (let guard = 0; guard < 400; guard++) {
    if (run.phase === "map") {
      const h = run.hero, ns = run.nodes, pr = t => ({ boss: 9, rest: h.hp < h.max * 0.55 ? 8 : 1, elite: h.hp > h.max * 0.7 ? 6 : 0, trader: h.gold >= 90 ? 5 : 1, battle: 4 })[t];
      let bi = 0; ns.forEach((n, i) => { if (pr(n.t) > pr(ns[bi].t)) bi = i; });
      C.choose(run, bi);
    } else if (run.phase === "battle") {
      const b = run.battle; let t = 0; while (!b.result && t++ < 60) battleTurn(b);
      if (!b.result) b.result = "lose";
      if (VERB) console.log(run.step, b.kind, b.enemies.map(e => e.key).join("+"), b.result, run.hero.hp, "T" + b.turn);
      C.endBattle(run);
    } else if (run.phase === "reward") {
      const rw = run.reward, h = run.hero;
      if (rw.relics && rw.relics.length) h.relics.push(rw.relics[0]);
      const c = rw.cards.slice().sort((x, y) => (LIKE[y] || 0) - (LIKE[x] || 0))[0];
      if (c && (LIKE[c] || 0) >= (h.deck.length < 16 ? 3 : 6)) C.addCard(run, c);
      C.finishReward(run);
    } else if (run.phase === "rest") {
      const h = run.hero;
      if (h.hp < h.max * 0.6) C.restHeal(run);
      else { const pri = h.deck.map((c, i) => [i, c.up ? -1 : c.id === "behead" ? 9 : (LIKE[c.id] || 1)]).sort((a, b) => b[1] - a[1])[0]; C.upgrade(run, pri[0]); C.finishReward(run); }
    } else if (run.phase === "trader") {
      const g = run.shop.goods, h = run.hero;
      for (let i = 0; i < g.length; i++) {
        const x = g[i];
        if (x.k === "relic") C.buy(run, i);
        else if (x.k === "remove") { const k = h.deck.findIndex(c => c.id === "slash") >= 0 ? h.deck.findIndex(c => c.id === "slash") : h.deck.findIndex(c => c.id === "guard"); if (k >= 0) C.buy(run, i, k); }
        else if (x.k === "card" && (LIKE[x.id] || 0) >= 7) C.buy(run, i);
        else if (x.k === "item" && x.id === "herb" && h.hp < h.max * 0.5) C.buy(run, i);
      }
      C.finishReward(run);
    } else break;
  }
  return run;
}
let win = 0; const death = {}; let hpSum = 0;
for (let s = 1; s <= N; s++) {
  let run; try { run = play(s * 7919); } catch (e) { console.log("例外 seed", s, e.stack.split("\n").slice(0, 4).join(" ")); process.exit(1); }
  if (run.phase === "clear") { win++; hpSum += run.hero.hp; }
  else { const k = `${run.step}`; death[k] = (death[k] || 0) + 1; }
}
console.log(`第一層 踏破 ${win}/${N}(${Math.round(win / N * 100)}%)  勝ったときの残りHP平均 ${win ? Math.round(hpSum / win) : 0}  倒れた地点:`, JSON.stringify(death));
