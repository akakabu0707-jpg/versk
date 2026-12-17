// 倍率の掛け合わせ監査: 実際の行動順(resolve)を通して、被ダメ・与ダメの倍率が掛け算で乗るかを見る
const E = require(require("path").resolve(process.argv[2] || "/home/claude/refactor/engine.js"));
const P = ["ARGUS Assault", "ARGUS Support", "ARGUS Tank"];
function mk(relics = [], skillsOf = {}) {
  const ms = P.map((k, i) => { const m = E.makeMember(E.PARTY_ALL.find(p => p.key === k), true, i); m.hp = m.max = 9999; if (skillsOf[i]) m.skills = skillsOf[i]; return m; });
  const b = new E.Battle({ name: "t", ids: ["stray"] }, 1, { members: ms, relics, med: { left: 99999 } });
  b.startTurn(); const e = b.enemies[0]; e.hp = e.max = 99999; e.armor = 0; e.atk = 100; e.bonus = 0; e.ai = "basic";
  for (const k of ["fleeAt", "flee"]) delete e[k];
  return b;
}
// 敵: 1体が指定の味方を100で殴る(渾身なし)。allies: 味方の行動
function enemyHits(b, tgt) { b.intents = [{ actor: b.enemies[0], kind: "shoot", target: b.party[tgt], heavy: false }]; }
function dmgTaken(setup, tgt = 0, relics = []) {
  const b = mk(relics); b.ap = 30; enemyHits(b, tgt); const acts = (setup(b) || []).filter(Boolean);
  const hp = b.party.map(u => u.hp); b.resolve(acts);
  return { d: b.party.map((u, i) => hp[i] - u.hp), log: b.log.filter(l => /→/.test(l.t) || l.cls === "note").map(l => l.t).join(" / ") };
}
function dmgDealt(setup, relics = [], base = "attack") {
  const b = mk(relics); b.ap = 30; b.intents = []; const acts = (setup(b) || []).filter(Boolean);
  const h = b.enemies[0].hp; b.resolve(acts);
  return { d: h - b.enemies[0].hp, log: b.log.filter(l => /→/.test(l.t) || l.cls === "note").map(l => l.t).join(" / ") };
}
const A = (i, kind, o = {}) => b => ({ actor: b.party[i], kind, ...o });
const S = (i, skill, t) => b => ({ actor: b.party[i], kind: "skill", skill, target: t == null ? null : (t === "e" ? b.enemies[0] : b.party[t]) });
const rows = []; const NOOP = null;
const take = (name, acts, expect, tgt = 0, rel = []) => { const r = dmgTaken(b => acts.map(f => f(b)), tgt, rel); rows.push([r.d[tgt] === expect || (Array.isArray(expect) && expect.includes(r.d.join(","))) ? "OK" : "NG", "被", name, `期待${expect}`, `実際${r.d.join(",")}`, r.log]); };
const deal = (name, acts, expect, rel = []) => { const r = dmgDealt(b => acts.map(f => f(b)), rel); rows.push([expect == null ? "--" : r.d === expect ? "OK" : "NG", "与", name, `期待${expect}`, `実際${r.d}`, r.log]); };

// ---- 被ダメ(敵の攻撃100を首狩りが受ける) ----
take("素", [], 100);
take("ガード", [A(0, "guard")], 50);
take("芥子", [S(1, "morphine", 0)], 50);
take("ガード+芥子", [A(0, "guard"), S(1, "morphine", 0)], 25);
take("ガード+芥子+兜", [A(0, "guard"), S(1, "morphine", 0)], 25 * 0.7 | 0, 0, ["helmet"]);
take("芥子+円陣(墓標)", [S(1, "morphine", 0), S(2, "formation")], 32);
take("ガード+鎧下", [A(0, "guard")], 45, 0, ["ceramic"]);
take("ガード+鉄の胸当て", [A(0, "guard")], 35, 0, ["plate"]);
take("庇う(墓標→首狩り)", [S(2, "cover", 0)], [ "0,0,50" ]);
take("庇う+墓標ガード", [S(2, "cover", 0), A(2, "guard")], ["0,0,25"]);
take("庇う+首狩りガード(庇った側は守らない)", [S(2, "cover", 0), A(0, "guard")], ["0,0,50"]);
take("盾(墓標)", [S(2, "shield")], ["0,0,50"]);
take("盾+墓標に芥子", [S(2, "shield"), S(1, "morphine", 2)], ["0,0,25"]);
take("庇う+墓標に芥子", [S(2, "cover", 0), S(1, "morphine", 2)], ["0,0,25"]);
take("庇う+首狩りに芥子(受けない側)", [S(2, "cover", 0), S(1, "morphine", 0)], ["0,0,50"]);
take("名乗り+墓標に芥子", [S(2, "taunt"), S(1, "morphine", 2)], ["0,0,32"]);
take("城壁+墓標に芥子", [S(2, "bastion"), S(1, "morphine", 2)], ["0,0,20"]);
take("返し刃(構え)+芥子", [S(2, "counter"), S(1, "morphine", 2)], 37, 2);
take("ガード+寄せ集めの旗+死に装束なし", [A(0, "guard")], 46, 0, ["motley"]);
take("芥子+鎧下+鉄の胸当て+ガード", [A(0, "guard"), S(1, "morphine", 0)], 15, 0, ["ceramic", "plate"]);
// ---- 与ダメ(首狩りの通常攻撃 atk) ----
const T0 = b => ({ actor: b.party[0], kind: "attack", target: b.enemies[0] });
deal("通常攻撃", [T0], 22);
deal("火酒", [S(1, "stimAtk", 0), T0], Math.floor(22 * 1.6));
{ const r = dmgDealt(b => { b.enemies[0].mark = 2; b.enemies[0].markV = 30; return [S(1, "stimAtk", 0)(b), T0(b)]; }); rows.push([r.d === Math.floor(22 * 1.6 * 1.3) ? "OK" : "NG", "与", "火酒+印30%", "期待" + Math.floor(22 * 1.6 * 1.3), "実際" + r.d, r.log]); }
deal("火酒+獣の血なし+黒い丸薬", [S(1, "stimAtk", 0), T0], Math.floor(22 * 1.6 * 1.2), ["combatDrug"]);
deal("火酒+耳打ち(どちらも与ダメ強化)", [S(1, "stimAtk", 0), S(2, "spotter", 0), T0], Math.floor(22 * 1.6 * 1.3));
deal("黒い丸薬+業物+印30%(喉突き)", [b => { b.enemies[0].mark = 2; b.enemies[0].markV = 30; return S(0, "headshot", "e")(b); }], null, ["combatDrug", "scope2"]);
deal("火酒+黒い丸薬+業物+獣の血なし(喉突き)", [S(1, "stimAtk", 0), S(0, "headshot", "e")], null, ["combatDrug", "scope2"]);
{ // 同じスキルの重ねがけ: 香炉2人が火酒を首狩りに
  const ms = ["ARGUS Assault", "ARGUS Support", "ARGUS Support"].map((k, i) => { const m = E.makeMember(E.PARTY_ALL.find(p => p.key === k), true, i); m.hp = m.max = 9999; return m; });
  const b = new E.Battle({ name: "t", ids: ["stray"] }, 1, { members: ms, med: { left: 99999 } }); b.startTurn(); const e = b.enemies[0]; e.hp = e.max = 99999; e.armor = 0; b.intents = []; b.ap = 30;
  const h = e.hp; b.resolve([{ actor: ms[1], kind: "skill", skill: "stimAtk", target: ms[0] }, { actor: ms[2], kind: "skill", skill: "stimAtk", target: ms[0] }, { actor: ms[0], kind: "attack", target: e }]);
  rows.push([h - e.hp === Math.floor(22 * 1.6 * 1.6) ? "OK" : "NG", "与", "火酒×2", "期待" + Math.floor(22 * 2.56), "実際" + (h - e.hp), ""]); }
console.log(rows.map(r => r.slice(0, 5).join(" ") + (r[0] !== "OK" ? "\n    " + r[5] : "")).join("\n"));
