// ボス同士の強さ比べ: 各層のボス戦だけをボットで繰り返す(断罪+0の補正、層の強さ、全スキル)
const E = require(require("path").resolve(process.argv[2] || "/home/claude/refactor/engine.js"));
const P = (process.env.PARTY || "ARGUS Assault,ARGUS Support,ARGUS Tank").split(","), N = +(process.env.N || 40), BOT = process.env.BOT || "軽いスキル連打";
const hpMul = [1, 1.25, 1.55, 1.9]; // 層ごとの味方の育ち具合(大ざっぱ)
for (let st = 1; st <= 4; st++) {
  const r0 = new E.Run(1, P, { diff: "diamond" }); r0.stage = st;
  const rows = [];
  for (const k of [...r0.stageMaps(st), ...(st === 4 && process.env.REF ? ["exodus"] : [])]) {
    let win = 0, turns = 0, hpLeft = 0, err = null;
    for (let s = 1; s <= N; s++) {
      const r = new E.Run(1000 + s, P, { diff: "diamond" }); r.chooseRelic(null); r.stage = st; r.map = k;
      for (const u of r.members) { u.max = Math.round(u.max * hpMul[st - 1]); u.hp = u.max; u.atk = Math.round(u.atk * (1 + 0.15 * (st - 1))); u.skills = u.pool.slice(0, 3); if (st >= 3) u.up = u.skills.slice(0, 2); }
      try { r.startBattle(E.MAPS[k].boss, "boss"); const b = r.battle; while (!b.result && b.turn < 40) { b.startTurn(); b.resolve(E.Bots[BOT](b)); }
        if (b.result === "win") { win++; hpLeft += b.party.reduce((a, u) => a + Math.max(0, u.hp), 0) / b.party.reduce((a, u) => a + u.max, 0); } turns += b.turn; } catch (e) { err = e.stack.split("\n").slice(0, 2).join(" "); break; }
    }
    rows.push(`  ${E.MAPS[k].bossName.padEnd(14, "　")} 勝ち${String(win).padStart(3)}/${N}  平均${(turns / N).toFixed(1)}ターン  勝ったときの残りHP${win ? Math.round(hpLeft / win * 100) : 0}%${err ? "  例外 " + err : ""}`);
  }
  console.log(`第${st}層`); console.log(rows.join("\n"));
}
