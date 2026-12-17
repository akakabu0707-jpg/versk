// 消耗品の単体テスト(v2.4の6個)
const E = require(require("path").resolve(process.argv[2] || "/home/claude/refactor/engine.js"));
const P = ["ARGUS Assault", "ARGUS Support", "ARGUS Tank"];
function mk(items, relics = [], encI = 1) {
  const ms = P.map((k, i) => E.makeMember(E.PARTY_ALL.find(p => p.key === k), true, i));
  const b = new E.Battle(E.ENCOUNTERS[encI], 1, { members: ms, items: [...items], relics, med: { left: 999 } }); b.startTurn();
  for (const e of b.enemies) { e.hp = e.max = 9999; e.armor = 0; }
  return b;
}
let ok = 0, ng = 0; const T = (n, c, i = "") => { if (c) ok++; else { ng++; console.log("NG", n, i); } };
{ const b = mk(["poisonVial"]); const e = b.enemies[0]; T("毒の小瓶 使用", b.useItemNow("poisonVial", e)); T("毒の小瓶 出血", e.lacer === 3 && e.lacerV === 8, `${e.lacer} ${e.lacerV}`); }
{ const b = mk(["poisonVial"], ["silverSpoon"]); const e = b.enemies[0]; b.useItemNow("poisonVial", e); T("毒の小瓶+銀の匙", e.lacerV === 12); }
{ const b = mk(["bengara"]); b.useItemNow("bengara"); T("紅殻", b.enemies.every(e => e.mark === 2 && e.markV === 20)); }
{ const b = mk(["thornBundle"]); const u = b.party[0]; b.useItemNow("thornBundle", u); const e = b.enemies[0], h = e.hp; b.hit(e, u, 10, true); T("荊の束", h - e.hp === 15, h - e.hp); b.resolve([]); b.startTurn(); T("荊の束 翌ターン消える", !u.thornIt); }
{ const b = mk(["thornBundle"], ["studGlove", "silverSpoon"]); const u = b.party[0]; b.useItemNow("thornBundle", u); const e = b.enemies[0], h = e.hp; b.hit(e, u, 10, true); T("荊の束+籠手+匙", h - e.hp >= 32, h - e.hp); }
{ const b = mk(["agedWine"]); b.ap = 0; b.useItemNow("agedWine"); b.resolve([]); b.startTurn(); T("寝かせ酒", b.ap === Math.min(b.apMax(), b.apRegen()) + 5, b.ap); }
{ const b = mk(["whistle"]); b.useItemNow("whistle"); const q = b.order(b.alive(b.party).map(u => ({ actor: u, kind: "attack", target: b.enemies[0] }))); const fe = q.findIndex(a => a.actor.side === "enemy"), la = q.map(a => a.actor.side).lastIndexOf("ally"); T("呼子笛", fe < 0 || la < fe); b.resolve([]); b.startTurn(); T("呼子笛 翌ターンは普通", b.whistleT !== b.turn); }
{ const b = mk(["salts"]); const u = b.party[0]; T("気付けの塩 生きている相手には使えない", !b.useItemNow("salts", u)); u.hp = 0; T("気付けの塩 使用", b.useItemNow("salts", u)); T("気付けの塩 HP30%", u.hp === Math.round(u.max * 0.3), u.hp); }
{ const b = mk(["salts", "medkit"]); const u = b.party[0]; T("薬草は倒れた味方に使えない", (u.hp = 0, !b.useItemNow("medkit", u))); }
// ボット: 自動使用で例外が出ないこと
for (let s = 1; s <= 40; s++) { const ms = P.map((k, i) => E.makeMember(E.PARTY_ALL.find(p => p.key === k), true, i)); const b = new E.Battle(E.ENCOUNTERS[s % E.ENCOUNTERS.length], s, { members: ms, items: ["poisonVial", "bengara", "thornBundle", "agedWine", "whistle", "salts"], med: { left: 999 } });
  try { while (!b.result && b.turn < 40) { b.startTurn(); E.autoItem ? E.autoItem(b) : 0; b.resolve(E.Bots["全員攻撃"](b)); } } catch (e) { T("ボット例外", false, e.stack.split("\n").slice(0, 3).join(" ")); break; } }
console.log(`ok ${ok} / ng ${ng}`);
