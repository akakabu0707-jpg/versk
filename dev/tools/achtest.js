// 断罪の実績のテスト
const E = require(require("path").resolve(process.argv[2] || "/home/claude/refactor/engine.js"));
const P = ["ARGUS Assault", "ARGUS Support", "ARGUS Tank"];
let ok = 0, ng = 0; const T = (n, c, i = "") => { if (c) ok++; else { ng++; console.log("NG", n, i); } };
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const D = E.UNLOCKS.filter(u => u.id.startsWith("d_"));
T("16個", D.length === 16);
T("ご褒美はすべて新しいレリック", D.every(u => u.kind === "relic" && Object.keys(E.RELICS).indexOf(u.key) >= 60));
T("ご褒美が重ならない", new Set(D.map(u => u.key)).size === 16 && !E.UNLOCKS.filter(u => !u.id.startsWith("d_")).some(u => D.some(d => d.key === u.key)));
{ const m = E.newMeta(); const locked = E.lockedRelics(m); T("最初は出ない", D.every(u => locked.includes(u.key))); const r = new E.Run(1, P, { diff: "silver", lockedRelics: locked }); T("ランの候補から外れる", D.every(u => !r.relicPool().includes(u.key))); }
// ボス撃破・頂
const win = (m, diff, asc, map) => { const r = new E.Run(Math.floor(rnd() * 1e9), P, { diff, asc }); if (r.relicOffer) r.chooseRelic(null); E.metaStart(m, r); r.stage = 4; r.map = map || r.stageMaps(4)[0]; r.step = r.steps; r.nodes = r.genNodes(); r.members.forEach(u => { u.max = u.hp = 99999; });
  r.choose(0); for (let k = 0; k < 2 && r.phase === "battle"; k++) { r.battle.enemies.forEach(e => e.hp = 0); r.endBattle(); } return E.metaSync(m, r).map(u => u.id); };
{ const m = E.newMeta(); const f = win(m, "diamond", 0, "root"); T("断罪で頂", f.includes("d_clear0") && f.includes("d_giant") && !f.includes("d_clear3"), f.join(","));
  const f2 = win(m, "diamond", 3, "heirs"); T("+3で頂", f2.includes("d_clear3") && f2.includes("d_luca") && !f2.includes("d_clear6"), f2.join(","));
  const f3 = win(m, "diamond", 9, "rookery"); T("+9で頂(+6も同時)", f3.includes("d_clear6") && f3.includes("d_clear9") && f3.includes("d_agata"), f3.join(","));
  const g = win(m, "gold", 0); T("贖罪の罪食いも数える", g.includes("d_sin"), g.join(","));
  T("解放後は出る", !E.lockedRelics(m).includes("twinBells")); }
// 遺物
{ const m = E.newMeta(); m.ash = 99999; for (let i = 0; i < 10; i++) { E.vestPray(m, "deep", rnd); E.vestBreak(m, 0); }
  const f = E.metaCheck(m).map(u => u.id); T("深い祈り10回・遺物10個", f.includes("d_deep10") && f.includes("d_vest10"), f.join(","));
  const m2 = E.newMeta(); m2.ash = 120; m2.pity = E.PITY; E.vestPray(m2, "deep", rnd); T("極を手に入れる", E.metaCheck(m2).some(u => u.id === "d_vestX")); }
console.log(`ok ${ok} / ng ${ng}`);
