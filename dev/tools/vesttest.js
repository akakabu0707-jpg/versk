// 遺物のテスト(v2.7: 428種・数値の幅・格・振り直し・天井)
const E = require(require("path").resolve(process.argv[2] || "/home/claude/refactor/engine.js"));
const P = ["ARGUS Assault", "ARGUS Support", "ARGUS Tank"];
let ok = 0, ng = 0; const T = (n, c, i = "") => { if (c) ok++; else { ng++; console.log("NG", n, i); } };
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const V = (...fx) => ({ base: "指輪", fx: fx.map(x => typeof x === "string" ? { k: x, v: E.VEST_FX[x].max } : x) });
// 名前・作り方
T("名前", E.vestName(V("dmg")) === "煤けた指輪" && E.vestName(V("dmg", "cut", "heal", "relic")) === "主のない指輪");
T("極の名前", E.vestName(V("dmg", "capPlus")) === "シオンの箒");
T("★", E.vestLines(V("dmg"))[0].endsWith("★") && !E.vestLines(V({ k: "dmg", v: 3 }))[0].includes("★"));
T("古い形式を読める", E.vestName({ base: "鍵", fx: ["dmg", "cut"] }) === "擦り切れた鍵");
{ let bad = 0, xs = 0, N = 20000; const tiers = { n: 0, r: 0, x: 0 }, cats = {};
  for (let i = 0; i < N / 4; i++) { const v = E.makeVestige(rnd, 4); if (v.fx.length !== 4) bad++; if (v.fx.filter(x => E.VEST_FX[x.k].tier === "x").length > 1) bad++;
    for (const x of v.fx) { const f = E.VEST_FX[x.k]; tiers[f.tier]++; cats[f.cat] = (cats[f.cat] || 0) + 1; if (x.v < f.min || x.v > f.max) bad++; } }
  T("作り方(数・極1つまで・範囲)", !bad, bad); console.log("  効果2万個の内訳:", JSON.stringify(tiers), JSON.stringify(cats));
  T("極は1%前後", tiers.x > N * 0.005 && tiers.x < N * 0.02, tiers.x); }
// 出撃時
const run = (vo, diff = "diamond") => { const r = new E.Run(5, P, { diff, vest: vo }); if (r.relicOffer) r.chooseRelic(null); return r; };
{ const a = run(null), b = run(V("silver", "maxHp", "tankHp", "item"));
  T("銀片", b.rub === a.rub + 80); T("最大HP", b.members[0].max === a.members[0].max + 14 && b.members[2].max === a.members[2].max + 49); T("消耗品+1", b.items.length === a.items.length + 1); }
T("断罪以外では効かない", run(V("silver"), "gold").rub === run(null, "gold").rub && !run(V("silver"), "gold").vest);
{ const a = run(null), b = run(V("ch.hp.ARGUS Tank", "ch.spd.ARGUS Assault", "ch.up.ARGUS Support")); T("キャラ専用", b.members[2].max === a.members[2].max + 40 && b.members[0].spd === a.members[0].spd + 3 && b.members[1].up.length === 1 && b.members[0].up.length === 0); }
{ const b = run(V("sk.learn.snipe")); T("スキルを覚えて出る", b.members.some(u => u.skills.includes("snipe"))); }
{ const b = run(V("sk.pow.shot", "sk.cost.burst")); const u = b.members[0]; T("威力+35%", E.skOf(u, "shot").val === Math.round(E.SKILLS.shot.val * 1.35) && E.skOf(u, "shot").desc.includes(String(Math.round(E.SKILLS.shot.val * 1.35))), E.skOf(u, "shot").desc); T("AP-1", E.skOf(u, "burst").cost === E.SKILLS.burst.cost - 1); }
{ const b = run(V("capPlus")); T("極: スキル枠+1", E.capOf(b.members[0]) === 4); }
{ const b = run(V("allUp")); T("極: 全員の最初のスキル強化", b.members.every(u => u.up.length === 1)); }
{ const b = run(V("bossRelic")); T("極: ボス報酬レリック", b.relics.length === 1 && E.RELICS[b.relics[0]].tier === "b"); }
// 戦闘
const bat = (vo, ids = ["stray"]) => { const r = run(vo); r.startBattle(ids, "battle"); const b = r.battle; b.startTurn(); for (const e of b.enemies) { e.hp = e.max = 9999; e.armor = 0; } return [r, b]; };
const hit = (b, u, e, base = 100) => { const h = e.hp; b.hit(u, e, base, true); return h - e.hp; };
{ const [, a] = bat(null), [, b] = bat(V("ap1")); T("1ターン目AP+1", b.ap === a.ap + 1); }
{ const [, b] = bat(V("apRegen")); T("極: AP回復+1", b.apRegen() === E.CFG.apRegen + 1); }
{ const [, b] = bat(V("dmg", "atkRole")); T("与ダメ+8%・アタッカー+15%", hit(b, b.party[0], b.enemies[0]) === 123 && hit(b, b.party[2], b.enemies[0]) === 108); }
{ const [, b] = bat(V("ch.dmg.ARGUS Assault")); T("キャラ専用 与ダメ", hit(b, b.party[0], b.enemies[0]) >= 114 && hit(b, b.party[1], b.enemies[0]) === 100); }
{ const [, b] = bat(V("t1", "vsMark")); const e = b.enemies[0]; T("1ターン目+30%", hit(b, b.party[0], e) === 130); e.mark = 1; e.markV = 0; T("印の敵+12%", hit(b, b.party[0], e) === 142); }
{ const [, b] = bat(V("lowHp")); const u = b.party[0]; u.hp = 10; T("HP半分以下+20%", hit(b, u, b.enemies[0]) === 120); }
{ const [, b] = bat(V("cut", "singleCut")); const u = b.party[0]; u.hp = 500; b.hit({ name: "x", side: "enemy", id: "x" }, u, 100, true); T("被ダメ-6%・単体-8%", u.hp === 500 - Math.floor(100 * 0.94 * 0.92), u.hp); }
{ const [, b] = bat(V("heal", "supHeal")); const u = b.party[0]; u.hp = 10; b.by = b.party[1].id; T("回復+15%・サポーター+25%", b.heal(u, 50) === 70); }
{ const [, b] = bat(V("killAp")); b.ap = 0; const e = b.enemies[0]; e.hp = 1; b.hit(b.party[0], e, 10, true); T("極: 倒すとAP+1", b.ap === 1); }
{ const [, b] = bat(V("lastStand")); const u = b.party[0]; u.hp = 5; b.hit({ name: "x", side: "enemy", id: "x" }, u, 999, false); T("極: 踏みとどまる", u.hp === 1); b.hit({ name: "x", side: "enemy", id: "x" }, u, 999, false); T("二度目はない", u.hp === 0); }
{ const [, a] = bat(null), [, b] = bat(V("twinBasic")); const ea = a.enemies[0], eb = b.enemies[0], ha = ea.hp, hb = eb.hp; a.act({ actor: a.party[0], kind: "attack", target: ea }); b.act({ actor: b.party[0], kind: "attack", target: eb }); T("極: 通常攻撃2回", hb - eb.hp === 2 * (ha - ea.hp), `${ha - ea.hp} ${hb - eb.hp}`); }
{ const [, b] = bat(V("sk.pri.burst")); T("先制になる", b.priority({ kind: "skill", skill: "burst", actor: b.party[0] }) === 1); }
{ const [, b] = bat(V("openBleed")); b.startTurn(); T("開始時に出血", b.enemies.some(e => e.lacer > 0)); }
// 保存
{ const b = run(V("dmg", "ap1")); const x = E.loadRun(E.saveRun(b)); T("保存", x.vest && x.vest.dmg === 8 && x.vestObj.fx.length === 2); }
// 保管・分解・祈り・振り直し・磨き直し・封じ・天井
{ const m = E.newMeta(); m.vest = [{ base: "鍵", fx: ["dmg", "cut"] }]; E.vestFix(m); T("古い保管データを直す", m.vest[0].fx[0].k === "dmg" && m.vest[0].fx[0].v === 8);
  const r = run(null); r.phase = "over"; r.stage = 3; T("ランの後にもらえる", E.vestGrant(m, r, rnd) && m.vest.length === 2 && !E.vestGrant(m, r, rnd));
  m.ash = 1000; const before = JSON.stringify(m.vest[0].fx[1]); E.vestReroll(m, 0, 1, rnd); T("振り直し", m.ash === 970 && JSON.stringify(m.vest[0].fx[1]) !== before);
  m.vest[0].fx[0] = { k: "dmg", v: 3 }; let got = false; for (let i = 0; i < 30 && !got; i++) { E.vestPolish(m, 0, 0, rnd); if (m.vest[0].fx[0].v !== 3) got = true; } T("磨き直し", got && m.vest[0].fx[0].k === "dmg");
  E.vestLock(m, 0, 0); T("封じ", m.vest[0].fx[0].lock); T("封じた効果は振り直せない", !E.vestReroll(m, 0, 0, rnd)); E.vestLock(m, 0, 1); T("封じは1つだけ(移る)", !m.vest[0].fx[0].lock && m.vest[0].fx[1].lock);
  m.vest = []; m.pity = E.PITY; m.ash = 120; const d = E.vestPray(m, "deep", rnd); T("天井で極", E.vestName(d) === E.VEST_FX[d.fx.find(x => E.VEST_FX[x.k].tier === "x").k].named && m.pity === 0);
  T("極の分解は灰+60", E.vestAshOf(d) === E.VEST_ASH[d.fx.length] + 60); }
// 全428種を持って戦っても例外が出ないこと(1つずつ)
{ let err = 0; for (const k in E.VEST_FX) { try { const [, b] = bat(V(k), ["stray", "stray", "dog"]); for (let t = 0; t < 3 && !b.result; t++) { b.resolve(E.Bots["軽いスキル連打"](b)); b.startTurn(); } } catch (e) { if (!err++) console.log("  例外", k, e.message); } } T("全効果で戦える", !err, err); }
console.log(`ok ${ok} / ng ${ng}`);
