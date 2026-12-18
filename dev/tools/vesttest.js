// 遺物のテスト
const E = require(require("path").resolve(process.argv[2] || "/home/claude/refactor/engine.js"));
const P = ["ARGUS Assault", "ARGUS Support", "ARGUS Tank"];
let ok = 0, ng = 0; const T = (n, c, i = "") => { if (c) ok++; else { ng++; console.log("NG", n, i); } };
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const V = (...fx) => ({ base: "指輪", fx });
// 名前・作り方
T("名前", E.vestName(V("dmg")) === "煤けた指輪" && E.vestName(V("dmg", "cut", "heal", "relic")) === "主のない指輪");
for (let n = 1; n <= 4; n++) for (let i = 0; i < 200; i++) { const v = E.makeVestige(rnd, n); if (v.fx.length !== n || (n < 4 && v.fx.includes("relic")) || v.fx.filter(k => k === "eliteRelic").length > 1) { T("作り方 " + n, false, JSON.stringify(v)); break; } }
T("足し算", E.vestSum(V("dmg", "dmg")).dmg === 10);
// 出撃時
const run = (vo, diff = "diamond") => { const r = new E.Run(5, P, { diff, vest: vo }); if (r.relicOffer) r.chooseRelic(null); return r; };
{ const a = run(null), b = run(V("silver", "maxHp", "tankHp", "item"));
  T("銀片+60", b.rub === a.rub + 60); T("最大HP", b.members[0].max === a.members[0].max + 10 && b.members[2].max === a.members[2].max + 35); T("消耗品+1", b.items.length === a.items.length + 1); }
T("断罪以外では効かない", run(V("silver"), "gold").rub === run(null, "gold").rub && !run(V("silver"), "gold").vest);
{ const a = run(null), b = run(V("learn")); T("スキルを覚えている", b.members.reduce((s, u) => s + u.skills.length, 0) === a.members.reduce((s, u) => s + u.skills.length, 0) + 1); }
{ const b = run(V("relic", "dmg", "cut", "heal")); T("レリックを持っている", b.relics.length === 1 && E.RELICS[b.relics[0]].tier === "c"); }
// 戦闘
const bat = (vo, ids = ["stray"]) => { const r = run(vo); r.startBattle(ids, "battle"); const b = r.battle; b.startTurn(); for (const e of b.enemies) { e.hp = e.max = 9999; e.armor = 0; } return [r, b]; };
{ const [, a] = bat(null), [, b] = bat(V("ap1", "ap1")); T("1ターン目AP+2", b.ap === a.ap + 2, `${a.ap} ${b.ap}`); }
{ const [, b] = bat(V("dmg", "atkRole")); const e = b.enemies[0], h = e.hp; b.hit(b.party[0], e, 100, true); const h2 = e.hp; b.hit(b.party[2], e, 100, true); T("与ダメ+5%・アタッカー+10%", h - h2 === 115 && h2 - e.hp === 105, `${h - h2} ${h2 - e.hp}`); }
{ const [, b] = bat(V("cut", "guard")); const u = b.party[0]; u.hp = 500; b.hit({ name: "x", side: "enemy", id: "x" }, u, 100, false); T("被ダメ-4%", u.hp === 404, u.hp); }
{ const [, b] = bat(V("heal", "supHeal")); const u = b.party[0]; u.hp = 10; b.by = b.party[1].id; const h = b.heal(u, 50); T("回復+10%・サポーター+20%", h === 65, h); b.by = b.party[0].id; u.hp = 10; T("サポーター以外は+10%だけ", b.heal(u, 50) === 55); }
{ const [, b] = bat(V("mark")); const e = b.enemies[0]; e.mark = 2; e.markV = 20; const h = e.hp; b.hit(b.party[0], e, 100, true); T("印+5%", h - e.hp === 125, h - e.hp); }
{ const [, b] = bat(V("bleed")); const e = b.enemies[0]; e.lacer = 2; e.lacerV = 5; const h = e.hp; b.resolve([]); T("出血+2", h - e.hp === 7, h - e.hp); }
{ const [, b] = bat(V("killHeal")); const u = b.party[0]; u.hp = 50; const e = b.enemies[0]; e.hp = 1; b.by = u.id; b.hit(u, e, 100, true); T("倒すとHP+2", u.hp === 52, u.hp); }
{ const [, a] = bat(null), [, b] = bat(V("basic")); const ea = a.enemies[0], eb = b.enemies[0], ha = ea.hp, hb = eb.hp; a.act({ actor: a.party[0], kind: "attack", target: ea }); b.act({ actor: b.party[0], kind: "attack", target: eb }); T("通常攻撃+3", (hb - eb.hp) - (ha - ea.hp) === 3, `${ha - ea.hp} ${hb - eb.hp}`); }
// 道中
{ const a = run(null), b = run(V("shop")); a.rub = b.rub = 999; a.openTrader("May"); b.openTrader("May"); T("行商人-10%", b.shop.goods[1].price < a.shop.goods[1].price); }
// 保存
{ const b = run(V("dmg", "ap1")); const x = E.loadRun(E.saveRun(b)); T("保存", x.vest && x.vest.dmg === 5 && x.vestObj.fx.length === 2); }
// 保管・分解・祈り
{ const m = E.newMeta(); const r = run(null); r.phase = "over"; r.stage = 3;
  const v = E.vestGrant(m, r, rnd); T("ランの後にもらえる", v && m.vest.length === 1); T("同じランで二度もらえない", !E.vestGrant(m, r, rnd) && m.vest.length === 1);
  const g = new E.Run(6, P, { diff: "gold" }); T("断罪以外ではもらえない", !E.vestGrant(m, g, rnd));
  for (let i = 0; i < 5; i++) m.vest.push(V("dmg")); const r2 = run(null); r2.seed = 99; r2.phase = "clear"; r2.stage = 4; E.vestGrant(m, r2, rnd); T("いっぱいなら置き場待ち", m.vest.length === 6 && m.vestNew);
  const a0 = m.ash || 0; E.vestBreak(m, 1); T("分解で灰、待ちが入る", m.ash === a0 + 10 && m.vest.length === 6 && !m.vestNew);
  m.ash = 39; T("灰が足りないと祈れない", !E.vestPray(m, "small", rnd)); m.ash = 500; E.vestBreak(m, 0);
  const s = E.vestPray(m, "small", rnd); T("小さな祈り", s && s.fx.length <= 2 && m.ash < 500); T("いっぱいだと祈れない", !E.vestPray(m, "deep", rnd));
  E.vestBreak(m, 0); const d = E.vestPray(m, "deep", rnd); T("深い祈り", d && d.fx.length >= 2); }
// 効果の数の分布: 頂・高い段ほど多い
{ const avg = (st, clear, asc) => { let s = 0; for (let i = 0; i < 2000; i++) s += E.vestOfRun({ stage: st, phase: clear ? "clear" : "over", asc }, rnd).fx.length; return s / 2000; };
  const a = avg(1, false, 0), b = avg(4, true, 0), c = avg(4, true, 9); T("登るほど効果が多い", a < b && b < c, `${a.toFixed(2)} ${b.toFixed(2)} ${c.toFixed(2)}`); console.log(`  効果の数の平均: 第一層で全滅 ${a.toFixed(2)} / 頂+0 ${b.toFixed(2)} / 頂+9 ${c.toFixed(2)}`); }
console.log(`ok ${ok} / ng ${ng}`);
