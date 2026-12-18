// 新レリックの単体テスト: 各レリックを持たせて戦い、効果が出たかを見る
const E = require(require("path").resolve(process.argv[2] || "/home/claude/refactor/engine.js"));
const party = ["ARGUS Assault", "ARGUS Support", "ARGUS Tank"];
function mk(relics, encI = 0, seed = 1, opt = {}) {
  E.CFG.party = opt.party || party; E.CFG.allSkills = true;
  const members = (opt.party || party).map((k, i) => E.makeMember(E.PARTY_ALL.find(p => p.key === k), true, i));
  if (opt.pre) opt.pre(members);
  return new E.Battle(E.ENCOUNTERS[encI], seed, { members, items: opt.items || [], med: { left: 999 }, relics, startAp: 0 });
}
function run(b, bot = "全員攻撃", max = 40) { while (!b.result && b.turn < max) { b.startTurn(); if (b._pre) b._pre(b); b.resolve(E.Bots[bot](b)); } return b; }
const logs = b => b.log.map(l => l.t).join("\n");
let ok = 0, ng = 0; const T = (n, c, info = "") => { if (c) ok++; else { ng++; console.log("NG", n, info); } };
const boss = E.ENCOUNTERS.findIndex(e => e.ids && e.ids.some(id => E.ENEMIES[id] && E.ENEMIES[id].boss));
const armored = E.ENCOUNTERS.findIndex(e => e.ids && e.ids.some(id => E.ENEMIES[id] && E.ENEMIES[id].armor > 0));
// 全部の新レリックで、10戦ずつ例外が出ないこと
const NEW = Object.keys(E.RELICS).filter(k => k[0] !== "_").slice(60);
for (const r of NEW) for (let s = 1; s <= 10; s++) { try { run(mk([r], s % E.ENCOUNTERS.length, s), ["全員攻撃", "軽いスキル連打", "守り重視", "溜めて大技"][s % 4]); } catch (e) { T(r + " 例外", false, e.stack.split("\n").slice(0, 3).join(" ")); break; } }
// 個別
{ const b = run(mk(["rustBlade"], 0, 2)); T("錆びた刃", /出血している\(1ターン\)/.test(logs(b))); }
{ let hit = 0; for (let s = 1; s < 15 && !hit; s++) { const b = run(mk(["rustBlade", "bloodBowl"], s % 6, s)); if (/瀉血の器/.test(logs(b))) hit = 1; } T("瀉血の器", hit); }
{ const b = mk(["inkpot"], 0, 1); b.startTurn(); const e = b.enemies[0]; e.mark = 2; e.markV = 30; const h0 = e.hp; b.hit(b.party[0], e, 100, true); T("墨壺", h0 - e.hp === 140 || /印\+40%/.test(logs(b)), logs(b)); }
{ const b = mk(["banner"], boss, 1); b.startTurn(); T("標旗", b.enemies.some(e => e.boss && e.mark === 2 && e.markV >= 25)); }
{ const b = mk(["studGlove"], 0, 1); b.startTurn(); const u = b.party[2]; u.counter = 20; const e = b.enemies[0], h = e.hp; b.hit(e, u, 10, true); T("鉄鋲の籠手", h - e.hp >= 30, `${h - e.hp}`); }
{ const b = mk(["oldShield"], 0, 1); b.startTurn(); const u = b.party[0]; b.act({ actor: u, kind: "guard" }); b.endTurn(); b.startTurn(); T("古い盾", Math.abs(u.cut - 0.15) < 1e-9, u.cut); }
{ const b = mk(["waterJar"]); T("水瓶", b.apMax() === E.CFG.apMax + 1); }
{ const b = mk(["swiftShoes"], 0, 1); b.startTurn(); const q = b.order(E.Bots["全員攻撃"](b)); const fi = q.findIndex(a => a.actor.side === "enemy"), la = q.map(a => a.actor.side).lastIndexOf("ally"); T("早足の靴 1ターン目", la < fi); b.resolve(E.Bots["全員攻撃"](b)); b.startTurn(); T("早足の靴 2ターン目は普通", !b.mod("allyFirst", false, { turn: b.turn })); }
{ const R = { has: r => r === "leatherBag" }; T("革の鞄", E.itemCap(R) === 6 && E.itemCap({ has: () => false }) === 5); }
{ const b = mk(["prayer"], 0, 1, { pre: m => m.forEach(u => u.hp = 50) }); b.startTurn(); T("祈りの言葉", b.party.every(u => u.hp === 55)); }
{ let g = 0; for (let s = 1; s < 12 && !g; s++) { const b = run(mk(["beastFang"], 3 + s % 5, s, { pre: m => m.forEach(u => u.hp = 60) })); if (/獣の牙/.test(logs(b))) g = 1; } T("獣の牙", g); }
{ const b = mk(["lamp"], 0, 1); b.startTurn(); b.reveal = true; const e = b.enemies[0], h = e.hp; b.hit(b.party[0], e, 100, true); T("灯明", h - e.hp >= 105, h - e.hp); }
{ const b = mk(["bloodPool"], 0, 1); b.startTurn(); const e = b.enemies[0]; e.lacer = 2; e.lacerV = 5; e.armor = 0; const h = e.hp; b.hit(b.party[0], e, 100, true); T("血溜まり", h - e.hp === 120, h - e.hp); }
{ const b = mk(["bloodCloth"], 0, 1); b.startTurn(); const e = b.enemies[0]; e.lacer = 2; e.lacerV = 5; const h = e.hp; b.resolve([]); T("血染めの布", /出血 → .* 8/.test(logs(b)), logs(b).split("\n").filter(l => l.includes("出血")).join("|")); }
{ const b = mk(["openWound"], 0, 1); b.startTurn(); const e = b.enemies[0]; e.hp = 999; e.lacer = 3; e.lacerV = 5; b.resolve([]); b.startTurn(); b.resolve([]); T("開いた傷口", e.lacerV === 9, e.lacerV); }
{ const b = mk(["huntMark"], 0, 1); b.startTurn(); const e = b.enemies[0]; e.mark = 2; e.markV = 30; b.endTurn(); T("狩人の目印 1", e.mark === 2); b.endTurn(); T("狩人の目印 2", e.mark === 1); b.endTurn(); T("狩人の目印 3", e.mark === 0 && !e.markX); }
{ const b = mk(["saucer"], 0, 1); b.startTurn(); b.ap = 0; b.party[0].coverBy = b.party[2]; b.hit(b.enemies[0], b.party[0], 10, true); b.hit(b.enemies[0], b.party[0], 10, true); T("受け皿", b.ap === 1, b.ap); }
{ const b = mk(["leadWeight"], 0, 1); b.startTurn(); b.curSkill = { cost: 5 }; const e = b.enemies[0]; e.armor = 0; const h = e.hp; b.hit(b.party[0], e, 100, true); b.curSkill = { cost: 4 }; const h2 = e.hp; b.hit(b.party[0], e, 10, true); T("鉛の重り", h - h2 === 130 && h2 - e.hp === 10, `${h - h2} ${h2 - e.hp}`); }
{ const b = mk(["chargeStone"], 0, 1); b.ap = 7; b.startTurn(); T("溜め石 on", b.stoneOn === true); b.ap = 0; b.startTurn(); T("溜め石 off", b.stoneOn === false); }
{ const b = mk(["hawkFeather"], 0, 1); b.startTurn(); b.curSkill = { pri: 1 }; const e = b.enemies[0]; e.armor = 0; const h = e.hp; b.hit(b.party[0], e, 100, true); T("鷹の羽", h - e.hp === 125, h - e.hp); }
{ let good = 0; for (let s = 1; s < 10; s++) { const b = run(mk(["shadowCloak"], 0, s)); if (/影の外套/.test(logs(b))) good++; } T("影の外套", good > 0); }
{ const b = mk(["silverSpoon"], 0, 1, { pre: m => m.forEach(u => u.hp = 10) }); b.startTurn(); const u = b.party[0]; T("銀の匙 回復", b.heal(u, 30, true) === 45); const e = b.enemies[0], h = e.hp; b.hit({ name: "火壺", side: "ally", id: "item" }, e, 20, false); T("銀の匙 ダメ", h - e.hp >= 27, h - e.hp); }
{ const m = E.makeMember(E.PARTY_ALL.find(p => p.key === "ARGUS Assault"), true, 0); const off = E.ROLE_POOL.support.find(s => E.SKILLS[s].cost >= 2 && !m.pool.includes(s)); const own = m.pool.find(s => E.SKILLS[s].cost >= 2); const c0 = E.skOf(m, off).cost; m.foreign = true; T("異国の書 他ロール", E.skOf(m, off).cost === c0 - 1, off); T("異国の書 自ロール", E.skOf(m, own).cost === E.SKILLS[own].cost); }
{ const b = mk(["motley"], 0, 1, { party: ["ARGUS Assault", "ARGUS Support", "ARGUS Tank"] }); b.startTurn(); const u = b.party[0], h = u.hp; b.hit({ name: "x", side: "enemy", id: "x" }, u, 100, false); T("寄せ集めの旗", h - u.hp === 92, h - u.hp); }
{ const b2 = mk(["motley"], 0, 1, { party: ["ARGUS Assault", "VOLK Assault", "ARGUS Tank"] }); b2.startTurn(); const u = b2.party[0], h = u.hp; b2.hit({ name: "x", side: "enemy", id: "x" }, u, 100, false); T("寄せ集めの旗 2ロール", h - u.hp === 100); }
{ const b = mk(["ironWedge"], 0, 1); b.startTurn(); const e = b.enemies[0]; e.armor = 50; e.armorRed = 5; const a0 = e.armor; b.hit(b.party[0], e, 25, true, true); T("鉄の楔", a0 - e.armor === 10, a0 - e.armor); }
{ const b = mk(["shroud"], 0, 1); b.startTurn(); const u = b.party[0]; u.hp = 20; b.hit({ name: "x", side: "enemy", id: "x" }, u, 10, false); T("死に装束", u.hp === 13, u.hp); }
{ const b = mk(["scent"], 1, 1); b.startTurn(); const [e1, e2] = b.alive(b.enemies); if (e2) { e1.mark = 2; e1.markV = 30; e1.armor = 0; b.hit(b.party[0], e1, 9999, true); T("移り香", e2.mark === 2 && e2.markV === 30, logs(b)); } else T("移り香(敵1体のみ)", false); }
{ const b = mk(["vengeBell", "studGlove"], 0, 1); b.startTurn(); const tot = () => b.enemies.reduce((s, e) => s + e.hp, 0); const h = tot(); b.hit(b.enemies[0], b.party[0], 10, true); T("報いの鐘(+籠手)", h - tot() >= 15, h - tot()); }
{ const b = mk(["firstCock"], 0, 1); b.startTurn(); b.allyActed = 0; b.by = b.party[0].id; const e = b.enemies[0]; e.armor = 0; const h = e.hp; b.hit(b.party[0], e, 100, true); b.allyActed = 1; const h2 = e.hp; b.hit(b.party[0], e, 10, true); T("一番鶏", h - h2 === 150 && h2 - e.hp === 10, `${h - h2}`); }
{ const b = mk(["thinGloves"], 0, 1, { items: ["medkit", "medkit", "medkit"], pre: m => m.forEach(u => u.hp = 10) }); b.startTurn(); const a = b.useItemNow("medkit", b.party[0]), c = b.useItemNow("medkit", b.party[0]), d = b.useItemNow("medkit", b.party[0]); T("薄手の手袋", a && c && !d); b.resolve([]); b.startTurn(); T("薄手の手袋 次のターン", b.canUseItem()); }
{ const b = mk([], 0, 1, { items: ["medkit", "medkit"], pre: m => m.forEach(u => u.hp = 10) }); b.startTurn(); const a = b.useItemNow("medkit", b.party[0]), c = b.useItemNow("medkit", b.party[0]); T("手袋なしは1個", a && !c); }
{ const b = mk(["threeSwords"], 0, 1, { party: ["ARGUS Assault", "VOLK Assault", "ARGUS Tank"] }); b.startTurn(); const e = b.enemies[0]; e.armor = 0; e.hp = 9999; const h = e.hp; b.hit(b.party[0], e, 100, true); const h2 = e.hp; b.hit(b.party[2], e, 100, true); T("三振りの剣", h - h2 >= 114 && h2 - e.hp === 100, `${h - h2} ${h2 - e.hp}`); }
{ const b = mk(["altarAsh"]); T("祭壇の灰", b.apMax() === E.CFG.apMax + 4 && b.apRegen() === E.CFG.apRegen - 1); }
{ const b = mk(["cursedRing"], 0, 1); b.startTurn(); T("呪われた指輪 HP", b.party.every(u => u.hp === u.max - 5)); const e = b.enemies[0]; e.armor = 0; const h = e.hp; b.hit(b.party[0], e, 100, true); T("呪われた指輪 与ダメ", h - e.hp === 125, h - e.hp); }
{ const b = mk(["emptyCrown"], boss, 1); b.startTurn(); const e = b.enemies.find(x => x.boss); e.armor = 0; e.hp = 9999; const h = e.hp; b.hit(b.party[0], e, 100, false); T("空の王冠", h - e.hp === 140, h - e.hp); }
{ const b = mk(["ashIncense"], 0, 1); b.startTurn(); T("灰の香", b.enemies.every(e => e.lacer === 3) && b.party.every(u => u.bleed)); }
// 連戦側
{ E.CFG.party = party; const r = new E.Run(5, party, { diff: "silver" }); r.gainRelic("patchMail"); T("継ぎ当ての鎧", r.members.find(u => u.cls === "tank").max === 165); r.gainRelic("emptyCrown"); T("空の王冠 最大HP", r.members[0].max === 80); r.gainRelic("foreignBook"); T("異国の書 付与", r.members.every(u => u.foreign)); r.gainRelic("leatherBag"); T("革の鞄 Run", E.itemCap(r) === 6);
  r.gainRelic("twinBells"); r.members.forEach(u => u.skills = u.pool.slice(0, 4)); r.upCands = null; T("双子の鈴", r.upgradeCands().length === 4);
  r.gainRelic("wornPurse"); r.rub = 999; r.openShop && 0; }
console.log(`ok ${ok} / ng ${ng}`);
