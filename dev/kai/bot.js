// 改修版のボット: 毎ターン、3人の行動の組み合わせを全部試して1ターン先を見て選ぶ(難しさの目安)
// 使い方: node bot.js [回数]   環境変数 V=1 で戦闘ごとの結果、PREF=bleed|mark|counter|fast で型を狙う
const K = require("./engine.js").KAI;
const N = +(process.argv[2] || 200), VERB = process.env.V, PREF = process.env.PREF || "";
const clone = b => JSON.parse(JSON.stringify(b));

function options(b, u) {
  if (u.hp <= 0 || u.stun) return [{ u: u.id, k: "wait" }];
  const en = K.alive(b.enemies), al = K.alive(b.party), out = [{ u: u.id, k: "guard" }];
  for (const e of en) out.push({ u: u.id, k: "attack", t: e.id });
  u.skills.forEach((s, i) => {
    const d = K.SK[s.id]; if (!K.skillUsable(b, u, i) || K.skCost(s) > b.ap) return;
    const add = t => out.push({ u: u.id, k: "skill", s: i, t });
    if (d.tgt === "enemy") en.forEach(e => add(e.id));
    else if (d.tgt === "ally") al.forEach(a => add(a.id));
    else if (d.tgt === "other") al.filter(a => a !== u).forEach(a => add(a.id));
    else if (d.tgt === "down") b.party.filter(a => a.hp <= 0).forEach(a => add(a.id));
    else add(null);
  });
  return out;
}
function score(b0, b) {
  let s = 0;
  for (const e of b0.enemies) { const x = b.enemies.find(y => y.id === e.id); const lost = (e.hp + e.armor) - (x.hp + x.armor); s += lost; if (e.hp > 0 && x.hp <= 0) s += 18 + e.atk; }
  for (const e of K.alive(b.enemies)) { { let n = e.bleed || 0, v = 0; for (let i = 0; i < 4 && n > 0; i++, n--) v += K.tickOf(b, n); s += v * 0.8; } if (e.mark) s += e.mark.acc * 0.6 + e.mark.cap * 0.25; if (e.fract) s += 4; }
  for (const u of b0.party) { const x = b.party.find(y => y.id === u.id); s -= Math.max(0, u.hp - x.hp) * 1.7; s += Math.max(0, x.hp - u.hp) * (u.hp < u.max * 0.5 ? 1.2 : 0.4); if (u.hp > 0 && x.hp <= 0) s -= 60; if (x.braceNext) s += x.atk * 1.2; s += (x.grudgeNext || 0) * 0.7 + (x.blockNext || 0) * 0.5 + (x.keepNext || 0) * 0.5; }
  s += Math.min(b.ap, 9) * 1.5;
  if (b.result === "win") s += 200; if (b.result === "lose") s -= 1000;
  return s;
}
function pickActs(b) {
  const lists = b.party.map(u => options(b, u));
  let best = null, n = 0;
  const rec = (i, acc, cost) => {
    if (i === lists.length) {
      n++;
      const c = clone(b); c.log = [];
      try { K.resolve(c, acc); } catch (e) { return; }
      const sc = score(b, c);
      if (!best || sc > best.s) best = { s: sc, acc };
      return;
    }
    for (const o of lists[i]) { const k = K.actCost(b, o); if (cost + k <= b.ap) rec(i + 1, [...acc, o], cost + k); }
  };
  rec(0, [], 0);
  return best.acc;
}
function items(b) {
  for (let i = b.items.length - 1; i >= 0; i--) {
    const k = b.items[i];
    if (k === "herb") { const w = K.alive(b.party).sort((x, y) => x.hp / x.max - y.hp / y.max)[0]; if (w && w.hp < w.max * 0.35) K.useItem(b, i, w.id); }
    else if (k === "salts") { const d = b.party.find(u => u.hp <= 0); if (d) K.useItem(b, i, d.id); }
    else if (k === "bomb") { if (b.kind !== "battle" || K.alive(b.enemies).length >= 3) K.useItem(b, i); }
    else if (k === "oil") { if (b.kind === "boss" && b.turn >= 2) K.useItem(b, i, "pA"); }
  }
}
// 技の好み(型を狙うときは、その型の技を上げる)
const LIKE = { behead: 7, sweep: 6, flurry: 6, saw: 5, gouge: 5, brace: 5, reckless: 6, oath: 4, vanguard: 5, huntMark: 5, executioner: 8,
  order: 6, inspire: 6, wardAll: 7, suture: 6, markS: 5, blind: 5, poison: 4, trip: 4, rally: 5, deepMark: 6,
  taunt: 7, bigShield: 7, riposte: 6, ironWall: 6, bash: 5, grudge: 5, stand: 6, bulwark: 6 };
const TYPES = { bleed: ["saw", "gouge", "poison"], mark: ["huntMark", "markS", "executioner", "deepMark", "flurry"], counter: ["riposte", "taunt", "bash", "grudge", "bulwark", "ironWall"], fast: ["vanguard", "behead", "brace", "inspire", "reckless", "order"] };
const like = id => (LIKE[id] || 3) + ((TYPES[PREF] || []).includes(id) ? 6 : 0);
function learnBest(run, ids) {
  const c = ids.slice().sort((x, y) => like(y) - like(x))[0]; if (!c) return;
  const u = run.party.find(x => x.role === K.SK[c].role);
  if (u.skills.length < K.SKILL_CAP) return K.learn(run, c);
  const worst = u.skills.map((s, i) => [i, like(s.id) + (s.up ? 2 : 0)]).sort((a, b) => a[1] - b[1])[0];
  if (like(c) > worst[1] + 1) K.learn(run, c, worst[0]);
}
function play(seed) {
  const run = K.newRun(seed), log = [];
  for (let g = 0; g < 300; g++) {
    if (run.phase === "map") {
      const hp = run.party.reduce((s, u) => s + u.hp / u.max, 0) / 3, ns = run.nodes;
      const pr = t => ({ boss: 9, rest: hp < 0.6 ? 8 : 1, elite: hp > 0.7 ? 6 : 0, trader: run.gold >= 90 ? 5 : 1, battle: 4 })[t];
      let bi = 0; ns.forEach((n, i) => { if (pr(n.t) > pr(ns[bi].t)) bi = i; });
      K.choose(run, bi);
    } else if (run.phase === "battle") {
      const b = run.battle;
      while (!b.result && b.turn < 40) { items(b); if (b.result) break; K.resolve(b, pickActs(b)); }
      if (!b.result) b.result = "lose";
      log.push({ kind: b.kind, ids: b.enemies.map(e => e.key).join("+"), res: b.result, turns: b.turn, lost: run.hp0 - run.party.reduce((s, u) => s + Math.max(0, u.hp), 0) });
      if (VERB) console.log(run.step, b.kind, log[log.length - 1].ids, b.result, "T" + b.turn, run.party.map(u => u.hp).join("/"));
      K.endBattle(run);
    } else if (run.phase === "reward") {
      if (run.reward.relics && run.reward.relics.length) run.relics.push(run.reward.relics[0]);
      learnBest(run, run.reward.skills); K.finishReward(run);
    } else if (run.phase === "rest") {
      const hp = run.party.reduce((s, u) => s + u.hp / u.max, 0) / 3;
      if (hp < 0.65) K.restHeal(run);
      else { let best = null; for (const u of run.party) u.skills.forEach((s, i) => { if (!s.up && (!best || like(s.id) > best.l)) best = { r: u.role, i, l: like(s.id) }; }); if (best) K.upgrade(run, best.r, best.i); K.finishReward(run); }
    } else if (run.phase === "trader") {
      const g = run.shop.goods;
      g.forEach((x, i) => { if (x.k === "relic") K.buy(run, i); });
      g.forEach((x, i) => { if (x.k === "skill" && like(x.id) >= 7) { const u = run.party.find(y => y.role === K.SK[x.id].role); if (u.skills.length < K.SKILL_CAP) K.buy(run, i); } });
      const hp = run.party.reduce((s, u) => s + u.hp / u.max, 0) / 3;
      g.forEach((x, i) => { if (x.k === "heal" && hp < 0.6) K.buy(run, i); if (x.k === "item" && x.id === "herb") K.buy(run, i); });
      K.finishReward(run);
    } else break;
  }
  return { run, log };
}
if (require.main === module) {
  let win = 0; const death = {}, all = [];
  const t0 = Date.now();
  for (let s = 1; s <= N; s++) { const { run, log } = play(s * 7919); all.push(...log); if (run.phase === "clear") win++; else { const k = run.step; death[k] = (death[k] || 0) + 1; } }
  const by = k => { const x = all.filter(l => l.kind === k && l.res === "win"); const t = x.map(l => l.turns).sort((a, b) => a - b); return x.length ? `${k}: 勝ち${x.length} ターン中央${t[t.length >> 1]} 無傷${Math.round(x.filter(l => l.lost <= 0).length / x.length * 100)}% 被ダメ平均${Math.round(x.reduce((s, l) => s + l.lost, 0) / x.length)}` : `${k}: なし`; };
  console.log(`第一層 踏破 ${win}/${N}(${Math.round(win / N * 100)}%)${PREF ? " 型:" + PREF : ""}  倒れた地点 ${JSON.stringify(death)}  ${((Date.now() - t0) / N / 1000).toFixed(1)}秒/回`);
  console.log(" ", by("battle")); console.log(" ", by("elite")); console.log(" ", by("boss"));
}
module.exports = { play, pickActs };
