// 断罪の段(+0〜+9)のテスト
const E = require(require("path").resolve(process.argv[2] || "/home/claude/refactor/engine.js"));
const P = ["ARGUS Assault", "ARGUS Support", "ARGUS Tank"];
let ok = 0, ng = 0; const T = (n, c, i = "") => { if (c) ok++; else { ng++; console.log("NG", n, i); } };
const R = (asc, diff = "diamond", seed = 7) => new E.Run(seed, P, { diff, asc });
// 補正の値
{ const g = R(0, "gold"), d0 = R(0), d9 = R(9);
  T("+0は贖罪と同じ補正", JSON.stringify(g.battleDiff()) === JSON.stringify({ ...d0.battleDiff() }), JSON.stringify([g.battleDiff(), d0.battleDiff()]));
  T("巡礼・贖罪には初期ボーナスなし", !g.relicOffer && !R(0, "silver").relicOffer);
  T("断罪+0: 初期ボーナス3択", d0.relicOffer && d0.relicOffer.length === 3 && new Set(d0.relicOffer).size === 3 && d0.relicOffer.every(r => E.RELICS[r].tier !== "b"));
  d0.chooseRelic(1); T("初期ボーナスを受け取れる", d0.relics.length === 1 && !d0.relicOffer && !d0.startOffer);
  const bd = d9.battleDiff(), b0 = d0.battleDiff();
  T("+2 通常の敵HP+10%", Math.abs(bd.hp / b0.hp - 1.1) < 1e-9);
  T("+4 ボスHP+10%", Math.abs(bd.bossHp / b0.bossHp - 1.1) < 1e-9);
  T("+7 敵の攻撃+8%", Math.abs(bd.atk / b0.atk - 1.08) < 1e-9 && Math.abs(bd.bossAtk / b0.bossAtk - 1.08) < 1e-9);
  T("+8 1ターン目AP-2", bd.ap1 === -2 && !b0.ap1);
  T("+3 安息地35%", d9.dm().rest === 0.35 && d0.dm().rest == null);
  T("+6 戦闘後の回復が半分", Math.abs(d9.dm().heal - (2 / 3) * 0.5) < 1e-9);
  T("+5 物資と銀片0", d9.items.length === 0 && d9.rub === 0 && R(4).rub > 0);
  T("+9 ボス2連戦の旗", d9.dm().twinBoss && !R(8).dm().twinBoss);
  T("段の上限", R(15).asc === 9 && R(3, "gold").asc === 0);
  // 1つ下の段ではまだ効いていないこと
  T("+1だけ: 強敵の重み", R(1).dm().eliteW === 2 && !R(1).dm().ascHp);
}
// +1 強敵の地点が増える(地点の候補に強敵が出る割合)
{ const cnt = asc => { let n = 0, t = 0; for (let s = 0; s < 300; s++) { const r = R(asc, "diamond", s); r.step = 3; for (let k = 0; k < 5; k++) { const ns = r.genNodes(); t += ns.length; n += ns.filter(x => x.type === "elite").length; } } return n / t; };
  const a = cnt(0), b = cnt(1); T("+1 強敵が増える", b > a * 1.2, `${a.toFixed(3)} → ${b.toFixed(3)}`); }
// +8 戦闘で1ターン目のAPが2減る
{ const r = R(8); r.chooseRelic(null); r.startBattle(["stray"], "battle"); const b = r.battle; b.startTurn(); const r0 = R(7); r0.chooseRelic(null); r0.startBattle(["stray"], "battle"); r0.battle.startTurn(); T("+8 戦闘中のAP", b.ap === r0.battle.ap - 2, `${b.ap} vs ${r0.battle.ap}`); b.resolve([]); b.startTurn(); T("+8 2ターン目は普通", b.ap > 0); }
// 保存と読み込み
{ const r = R(6); const s = E.saveRun(r); const x = E.loadRun(s); T("保存: 段", x.asc === 6 && x.diff === "diamond" && x.relicOffer && x.startOffer); }
// +9 ボス2連戦: 第四層のボスを倒すと、もう1体ボスが出る
{ const r = R(9); r.chooseRelic(null); r.stage = 4; r.map = r.stageMaps(4)[0]; r.step = r.steps; r.nodes = r.genNodes(); r.members.forEach(u => { u.max = u.hp = 99999; u.atk = 999; });
  r.choose(0); const win = () => { const b = r.battle; b.enemies.forEach(e => e.hp = 0); r.endBattle(); };
  win(); T("+9 2体目が始まる", r.phase === "battle" && r.battleKind === "boss" && r.twinMap && r.twinMap !== "exodus", r.phase + " " + r.twinMap);
  win(); T("+9 2体目を倒すと頂", r.phase === "clear" && r.bossesKilled.slice(-2).length === 2 && r.bossesKilled.at(-1) === r.twinMap, JSON.stringify(r.bossesKilled));
  // 解放: 断罪+9で頂 → ascOpen は9のまま
  const m = E.newMeta(); m.cur = null; E.metaStart(m, r); T("記録: 段の解放", m.ascOpen === 9 && m.ascBest === 9, JSON.stringify([m.ascOpen, m.ascBest])); }
{ const r = R(3); r.chooseRelic(null); r.stage = 4; r.map = r.stageMaps(4)[0]; r.step = r.steps; r.nodes = r.genNodes(); r.choose(0); r.battle.enemies.forEach(e => e.hp = 0); r.endBattle();
  T("+3では連戦なし", r.phase === "clear"); const m = E.newMeta(); E.metaStart(m, r); T("+3で頂 → +4が開く", m.ascOpen === 4, m.ascOpen); }
// ボス抽選: only を持つマップは断罪のときだけ候補
{ E.MAPS.harbor.only = "diamond"; T("onlyのマップは断罪だけ", R(0).stageMaps(1).includes("harbor") && !R(0, "gold").stageMaps(1).includes("harbor")); delete E.MAPS.harbor.only; }
console.log(`ok ${ok} / ng ${ng}`);
