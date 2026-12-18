const E = require(process.env.ENG || "/home/claude/refactor/engine.js");
const comp = process.argv[2].split(","), N = +process.argv[3] || 30;
const where = {}, bossRes = {}; let clear = 0, gate = 0, tru = 0, fr = [0,0,0,0]; const hpAt = {};
for (let i = 0; i < N; i++) {
  const r = new E.Run(+(process.env.S0||9000) + i, comp, { diff: process.env.DIFF || "silver", asc: +(process.env.ASC || 0), lockedRelics: process.env.OLDREL ? JSON.parse(require("fs").readFileSync("/tmp/newrel.json","utf8")) : process.env.LOCK ? ["goggles","adrenal","ceramic","flare","lootbag","manual","surgeon"] : [] }); let g = 0;
  while (!["over", "clear"].includes(r.phase) && g++ < 600) {
    if (r.phase === "map" && r.relicOffer) { r.chooseRelic(0); continue; }
    if (r.phase === "map") {
      const hpr = r.members.reduce((s, u) => s + u.hp, 0) / r.members.reduce((s, u) => s + u.max, 0);
      const pref = hpr < 0.55 ? ["rest", "trader", "event", "battle", "elite", "boss"] : ["elite", "battle", "trader", "event", "rest", "boss"];
      const idx = r.nodes.map((n, k) => [pref.indexOf(n.type), k]).sort((a, b) => a[0] - b[0])[0][1];
      if (r.nodes[idx].type === "boss") { const k = "S" + r.stage; hpAt[k] = (hpAt[k] || []).concat(hpr); }
      r.choose(idx);
    } else if (r.phase === "battle") {
      const b = r.battle; while (!b.result && b.turn < 60) { b.startTurn(); b.resolve(E.Bots["先読み"](b)); }
      if (!b.result) b.party.forEach(u => u.hp = 0);
      if (r.battleKind === "boss") { const k = E.MAPS[r.map].bossName; bossRes[k] = bossRes[k] || [0, 0]; bossRes[k][1]++; if (b.result === "win") bossRes[k][0]++; }
      if (b.result === "lose") { const k = `S${r.stage} ${r.battleKind}`; where[k] = (where[k] || 0) + 1; }
      r.endBattle();
    } else if (r.phase === "gate") { gate++; r.gateChoose(true); }
    else if (r.phase === "rest") r.next();
    else if (r.phase === "reward" && r.relicOffer) { const P = ["rig","armor","blackbox","contract","serum","hooch","handload","hmgMount","combatDrug"]; let bi = 0, bs = 99; r.relicOffer.forEach((x, i) => { const k = P.indexOf(x); const sc = k < 0 ? 5 : k; if (sc < bs) { bs = sc; bi = i; } }); r.chooseRelic(bi); }
    else if (r.phase === "reward") { const T = ["burst","double","launcher","stimAtk","ammo","shield","bash","flash","smoke","pinDown","focus","vestAll","formation","shieldBash","stim","scatter","headshot","taunt","aid","counter"]; E.autoGrow(r, T); }
    else if (r.phase === "trader") {
      const hpr = r.members.reduce((s, u) => s + u.hp, 0) / r.members.reduce((s, u) => s + u.max, 0);
      r.shop.goods.forEach((x, k) => { if (x.kind === "heal" && hpr < 0.7) r.buy(k); });
      r.shop.goods.forEach((x, k) => { if (x.kind === "relic" || x.kind === "skill") r.buy(k); });
      r.shop.goods.forEach((x, k) => { if (x.kind === "upgrade" && r.canUpgrade()) { const u = r.members.find(m => m.skills.some(s => !m.up.includes(s))); r.buy(k, { u, s: u.skills.find(s => !u.up.includes(s)) }); } });
      r.next();
    } else if (r.phase === "event") { if (r.event.id === "cabin" && r.canUpgrade()) { const u = r.members.find(m => m.skills.some(s => !m.up.includes(s))); r.eventChoose(1, { u, s: u.skills.find(s => !u.up.includes(s)) }); } else if (r.event.id === "checkpoint") { r.eventChoose(r.rub >= E.BRIBE + 60 ? 1 : 0); } else if (!r.eventChoose(0)) r.eventChoose(1); if (r.phase === "event") r.next(); }
  }
  if (r.phase === "clear") clear++; if (r.clearType === "true") tru++; fr[r.frags]++;
}
console.log(comp.join("/"), "クリア", clear + "/" + N, "ゲート", gate, "真", tru, "断片分布", fr.join(","), "全滅:", JSON.stringify(where));
console.log("  ボス別 勝ち/挑戦:", Object.entries(bossRes).map(([k, v]) => `${k} ${v[0]}/${v[1]}`).join("  "));
console.log("  ボス到達時HP率:", Object.entries(hpAt).map(([k, v]) => `${k} ${(v.reduce((a, b) => a + b, 0) / v.length * 100).toFixed(0)}%`).join("  "));
