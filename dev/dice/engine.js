// THRONELESS ダイス版 試作(第一層のみ)
// 戦闘: 毎ターン5個のダイスを振り、振り直し、役を決め、出目を技に置く。置かなかった出目は守りになる
// 状態はすべてただのデータ(JSONで保存できる)。関数はこのファイルに置く
(function (G) {
"use strict";

// ---------- 乱数(状態に種を持たせて、保存しても続きから同じ流れになる) ----------
function rnd(st) { let s = st.seed >>> 0 || 1; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; st.seed = s; return s / 4294967296; }
const pick = (st, a) => a[Math.floor(rnd(st) * a.length)];
const shuffle = (st, a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(st) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- 役 ----------
const YAKU = [
  { id: "five",   name: "五つ子", m: 2.5 },
  { id: "stair5", name: "天梯",   m: 2.0 },
  { id: "four",   name: "四つ子", m: 2.0 },
  { id: "full",   name: "満ち欠け", m: 1.8 },
  { id: "stair4", name: "踊り場", m: 1.6 },
  { id: "three",  name: "三つ子", m: 1.6 },
  { id: "twopair",name: "二対",   m: 1.4 },
  { id: "pair",   name: "対",     m: 1.2 },
  { id: "none",   name: "役なし", m: 1.0 },
];
function yakuOf(vals) {
  const cnt = {}; for (const v of vals) cnt[v] = (cnt[v] || 0) + 1;
  const cs = Object.values(cnt).sort((a, b) => b - a), mx = cs[0] || 0;
  let run = 0, cur = 0; for (let v = 1; v <= 6; v++) { if (cnt[v]) { cur++; run = Math.max(run, cur); } else cur = 0; }
  const has = id => YAKU.find(y => y.id === id);
  if (mx >= 5) return has("five");
  if (run >= 5) return has("stair5");
  if (mx >= 4) return has("four");
  if (mx === 3 && cs[1] >= 2) return has("full");
  if (run >= 4) return has("stair4");
  if (mx >= 3) return has("three");
  if (mx === 2 && cs[1] >= 2) return has("twopair");
  if (mx >= 2) return has("pair");
  return has("none");
}

// ---------- 置ける出目の条件 ----------
const sum = a => a.reduce((s, x) => s + x, 0);
const isRun = a => { const s = [...a].sort((x, y) => x - y); return s.every((v, i) => i === 0 || v === s[i - 1] + 1); };
const NEED = {
  any:   { n: 1, t: () => "どれでも1個", ok: () => true },
  hi5:   { n: 1, t: l => `${5 - l}以上を1個`, ok: (a, l) => a[0] >= 5 - l },
  hi4:   { n: 1, t: l => `${4 - l}以上を1個`, ok: (a, l) => a[0] >= 4 - l },
  lo3:   { n: 1, t: l => `${3 + l}以下を1個`, ok: (a, l) => a[0] <= 3 + l },
  even:  { n: 1, t: () => "偶数を1個", ok: a => a[0] % 2 === 0 },
  odd:   { n: 1, t: () => "奇数を1個", ok: a => a[0] % 2 === 1 },
  one:   { n: 1, t: l => l ? "1か2を1個" : "1を1個", ok: (a, l) => a[0] <= 1 + l },
  six:   { n: 1, t: l => l ? "5か6を1個" : "6を1個", ok: (a, l) => a[0] >= 6 - l },
  two:   { n: 1, t: () => "2を1個", ok: a => a[0] === 2 },
  pair:  { n: 2, t: () => "同じ目を2個", ok: a => a[0] === a[1] },
  odd2:  { n: 2, t: () => "奇数を2個", ok: a => a.every(v => v % 2) },
  even2: { n: 2, t: () => "偶数を2個", ok: a => a.every(v => v % 2 === 0) },
  run2:  { n: 2, t: () => "続き目を2個", ok: a => isRun(a) },
  run3:  { n: 3, t: () => "続き目を3個", ok: a => isRun(a) },
  sum15: { n: 3, t: l => `3個で合計${15 - 2 * l}以上`, ok: (a, l) => sum(a) >= 15 - 2 * l },
  six2:  { n: 2, t: () => "6を2個", ok: a => a.every(v => v === 6) },
};

// ---------- 技 ----------
// need: 置ける出目、c: 係数(Lvで上がる)、once: 1ターン1回、tgt: "enemy"|"all"|"self"
// use(b, vals, tgt, k): k = その技の効き目(係数×倍率を通した数)を計算するための関数
const SK = {
  attack:  { name: "攻撃",     need: "any",   c: [1, 2],   tgt: "enemy", rep: true, d: c => `出目×${c}ダメージ。何度でも置ける`,
    use: (b, v, t, c) => hitE(b, t, v[0] * c) },
  slash:   { name: "斬りつけ", need: "hi5",   c: [3, 4],   tgt: "enemy", d: c => `出目×${c}ダメージ`,
    use: (b, v, t, c) => hitE(b, t, v[0] * c) },
  mend:    { name: "手当て",   need: "even",  c: [2, 3],   tgt: "self",  d: c => `HP+出目×${c}`,
    use: (b, v, t, c) => healH(b, v[0] * c) },
  blind:   { name: "目潰し",   need: "one",   c: [0, 0],   tgt: "enemy", d: () => "その敵のこのターンの攻撃を半分にする",
    use: (b, v, t) => { t.weak = true; say(b, `${t.name} の目を潰した(攻撃半減)`, "skill"); } },
  twin:    { name: "二段突き", need: "pair",  c: [2, 3],   tgt: "enemy", d: c => `出目×${c}ダメージを2回`,
    use: (b, v, t, c) => { hitE(b, t, v[0] * c); if (t.hp > 0) hitE(b, t, v[1] * c); } },
  crush:   { name: "礎砕き",   need: "sum15", c: [2, 3],   tgt: "enemy", d: c => `合計×${c}ダメージ。守りを無視`,
    use: (b, v, t, c) => hitE(b, t, sum(v) * c, { pierce: true }) },
  brace:   { name: "庇いの構え", need: "odd2", c: [2, 3],  tgt: "self",  d: c => `守り+合計×${c}`,
    use: (b, v, t, c) => addBlock(b, sum(v) * c) },
  sweep:   { name: "薙ぎ払い", need: "hi4",   c: [2, 2],   tgt: "all",   d: c => `敵全体に出目×${c}ダメージ`,
    use: (b, v, t, c) => { for (const e of alive(b)) hitE(b, e, v[0] * c); } },
  flow:    { name: "流し斬り", need: "run2",  c: [2, 3],   tgt: "enemy", d: c => `合計×${c}ダメージ`,
    use: (b, v, t, c) => hitE(b, t, sum(v) * c) },
  bleed:   { name: "血の刃",   need: "lo3",   c: [2, 3],   tgt: "enemy", d: c => `出血(3ターン、毎ターン出目×${c})`,
    use: (b, v, t, c) => { t.bleed = Math.max(t.bleed || 0, v[0] * c); t.bleedT = 3; say(b, `${t.name} は出血している`, "skill"); } },
  mark:    { name: "宣告",     need: "two",   c: [30, 50], tgt: "enemy", d: c => `その敵の被ダメ+${c}%(このターンと次のターン)`,
    use: (b, v, t, c) => { t.mark = 2; t.markV = c; say(b, `${t.name} に印を付けた`, "skill"); } },
  pray:    { name: "祈り",     need: "six",   c: [3, 4],   tgt: "self",  d: c => `HP+出目×${c}`,
    use: (b, v, t, c) => healH(b, v[0] * c) },
  wall:    { name: "鉄壁",     need: "even2", c: [2, 3],   tgt: "self",  d: c => `守り+合計×${c}`,
    use: (b, v, t, c) => addBlock(b, sum(v) * c) },
  riposte: { name: "返し刃",   need: "any",   c: [2, 3],   tgt: "self",  d: c => `このターン、攻撃を受けるたびに出目×${c}を返す`,
    use: (b, v, t, c) => { b.riposte = (b.riposte || 0) + v[0] * c; say(b, "返し刃を構えた", "skill"); } },
  breath:  { name: "息を整える", need: "lo3", c: [1, 2],   tgt: "self",  d: c => `次のターン、振り直しが${c}回増える`,
    use: (b, v, t, c) => { b.nextFree = (b.nextFree || 0) + c; say(b, "息を整えた", "skill"); } },
  hone:    { name: "目を研ぐ", need: "one",   c: [1, 2],   tgt: "self",  d: c => `残りのダイスの目を+${c}(6まで)`,
    use: (b, v, t, c) => { for (const d of b.dice) if (!d.used && !d.gone) d.v = Math.min(6, d.v + c); say(b, "残りの目を研いだ", "skill"); } },
  flip:    { name: "転がし",   need: "lo3",   c: [0, 0],   tgt: "self",  d: () => "残りのダイスから1個選び、裏返す(7-出目)",
    use: (b, v, t, c, extra) => { const d = b.dice.find(x => x.id === extra); if (d && !d.used && !d.gone) { d.v = 7 - d.v; say(b, `ダイスを裏返した(${d.v})`, "skill"); } }, pickDie: true },
  reckless:{ name: "捨て身",   need: "six2",  c: [4, 5],  tgt: "enemy", d: c => `合計×${c}ダメージ。自分も8ダメージ`,
    use: (b, v, t, c) => { hitE(b, t, sum(v) * c); hurtH(b, 8, "捨て身"); } },
  drain:   { name: "啜り斬り", need: "hi5",   c: [2, 3],   tgt: "enemy", d: c => `出目×${c}ダメージ。与えた分の半分回復`,
    use: (b, v, t, c) => { const d = hitE(b, t, v[0] * c); if (d) healH(b, Math.floor(d / 2)); } },
  chain:   { name: "連撃",     need: "run3",  c: [2, 3],   tgt: "enemy", d: c => `出目ごとに×${c}ダメージ(3回)`,
    use: (b, v, t, c) => { for (const x of v) { const tt = t.hp > 0 ? t : alive(b)[0]; if (tt) hitE(b, tt, x * c); } } },
};
const START_SKILLS = ["attack", "slash", "mend", "blind"];
const SKILL_POOL = Object.keys(SK).filter(k => !START_SKILLS.includes(k));
const SKILL_CAP = 6;
const skC = (h, s) => SK[s.id].c[Math.min(s.lv || 0, SK[s.id].c.length - 1)];
const skDesc = (h, s) => `${NEED[SK[s.id].need].t(s.lv || 0)}: ${SK[s.id].d(skC(h, s))}`;

// ---------- 刻印(面に足す効果) ----------
const MARKS = {
  blood:  { name: "血", t: "置くと、相手に出血(3ターン、出目×2)" },
  shield: { name: "盾", t: "置かずに残すと、守りが2倍" },
  lamp:   { name: "灯", t: "振ってこの面が出ると、振り直しが1回増える" },
};

// ---------- レリック ----------
const RELICS = {
  whet:    { name: "研ぎ石の欠片", tier: "c", t: "攻撃の係数+1" },
  gaunt:   { name: "古い籠手",     tier: "c", t: "毎ターン、守り+3から始まる" },
  herb:    { name: "薬草袋",       tier: "c", t: "戦闘に勝つとHP+6" },
  eyeP:    { name: "狩人の目",     tier: "c", t: "対の倍率+0.3" },
  boneD:   { name: "骨の賽",       tier: "c", t: "最初の振りで出た1は、もう一度振られる" },
  purse:   { name: "擦り切れた財布", tier: "c", t: "戦闘で得る銀片+50%" },
  tri:     { name: "三つ子の印",   tier: "u", t: "三つ子と満ち欠けの倍率+0.4" },
  stairS:  { name: "階の石",       tier: "u", t: "踊り場と天梯の倍率+0.4" },
  wedge:   { name: "鉄の楔",       tier: "u", t: "使わなかった守りの半分が、次のターンに残る" },
  lamp:    { name: "灯明",         tier: "u", t: "毎ターンの振り直し(無料)+1" },
  bloodC:  { name: "血染めの布",   tier: "u", t: "敵の出血ダメージ+3" },
  even:    { name: "偶数の冠",     tier: "r", t: "手元の出目がすべて偶数なら、倍率+0.6" },
  twinB:   { name: "双子の鈴",     tier: "r", t: "二対の倍率+0.6" },
  low:     { name: "鉛の重り",     tier: "r", t: "手元の出目の合計が12以下なら、倍率+0.5" },
};
const has = (h, r) => h.relics.includes(r);

// ---------- 消耗品 ----------
const ITEMS = {
  herb:  { name: "薬草",   price: 20, t: "HP+15", use: b => healH(b, 15) },
  bomb:  { name: "火壺",   price: 25, t: "敵全体に10ダメージ", use: b => { for (const e of alive(b)) hitE(b, e, 10, { raw: true }); } },
  sand:  { name: "砂袋",   price: 20, t: "このターン、振り直し(無料)+2", use: b => { b.free += 2; say(b, "振り直しが2回増えた", "skill"); } },
};
const ITEM_CAP = 3;

// ---------- 敵 ----------
// plan(b, e): このターンの行動(予告)を返す。pre はターンの始めに効く(予告に出る妨害)
const EN = {
  strayW: { name: "巡礼者", look: "擦り切れた巡礼服。杖の先が錆びている。", hp: 54, plan: (b, e) => cyc(e, [atk(17), atk(9, 2), guard(10)]) },
  strayS: { name: "巡礼者", look: "擦り切れた巡礼服。杖の先が錆びている。", hp: 65, plan: (b, e) => cyc(e, [atk(23), guard(12), atk(14, 2)]) },
  dog:    { name: "痩せ犬", look: "骨の浮いた犬。片耳がない。", hp: 36, plan: (b, e) => cyc(e, [atk(9, 2), atk(9, 2), atk(21)]) },
  looter: { name: "盗人", look: "指という指に、指輪をはめている。", hp: 54, plan: (b, e) => b.turn >= 4 ? { k: "flee" } : cyc(e, [atk(16), { k: "steal", n: 12 }, atk(16)]) },
  vet:    { name: "老巡礼", look: "背が曲がっている。数珠の玉が足りない。", hp: 61, plan: (b, e) => cyc(e, [{ k: "buffAll", n: 2 }, atk(21), atk(21)]) },
  sniper: { name: "弓持ち", look: "粗い木の弓。矢羽根が黒い。", hp: 47, plan: (b, e) => cyc(e, [{ k: "aim" }, atk(47)]) },
  thrower:{ name: "油売り", look: "背負った樽から、油が滴っている。", hp: 50, plan: (b, e) => cyc(e, [{ k: "seal", n: 6 }, atk(16, 2), atk(29)]) },
  brute:  { name: "荷運び", look: "大きな背負子を背負っている。", hp: 94, plan: (b, e) => cyc(e, [guard(15), atk(41), { k: "stealDie" }]) },
  smedic: { name: "縫い師", look: "指先が、黒い糸で汚れている。", hp: 50, plan: (b, e) => { const w = alive(b).filter(x => x !== e && x.hp < x.max); return w.length && e.cyc % 2 === 0 ? (e.cyc++, { k: "healAlly", n: 14 }) : (e.cyc++, atk(16)); } },
  lookout:{ name: "鐘鳴らし", look: "首から、小さな鐘を提げている。", hp: 43, plan: (b, e) => cyc(e, [{ k: "noReroll" }, atk(16), atk(16)]) },
  // 強敵
  argus:  { name: "白鴉", look: "白い羽根を兜に挿した傭兵。", hp: 129, elite: true, plan: (b, e) => cyc(e, [atk(33), { k: "cap", n: 18 }, atk(20, 2), atk(44)]) },
  argusH: { name: "鉄の白鴉", look: "全身を鉄で覆っている。羽根は折れている。", hp: 199, elite: true, armor: 6, plan: (b, e) => cyc(e, [guard(21), atk(53), { k: "noReroll" }, atk(28, 2)]) },
  // ボス
  strak:  { name: "シオン", look: "柄の黒ずんだ箒を持っている。", hp: 378, boss: true, plan: (b, e) => cyc(e, [atk(17, 2), { k: "stealDie" }, { k: "windup" }, atk(72), guard(24), { k: "seal", n: 6 }]) },
  zarev:  { name: "巡礼者の長", look: "誰よりも古い巡礼服を着ている。", hp: 306, boss: true, plan: (b, e) => {
    if (!e.rage && alive(b).length === 1 && b.enemies.length > 1) { e.rage = true; e.atkB = (e.atkB || 0) + 5; return { k: "roar" }; }
    return cyc(e, [{ k: "buffAll", n: 3 }, atk(31), { k: "cap", n: 20 }, atk(21, 2)]); } },
  escort: { name: "付き人", look: "顔を布で覆っている。", hp: 72, plan: (b, e) => cyc(e, [atk(14), guard(9), atk(17)]) },
};
const atk = (n, hits = 1) => ({ k: "atk", n, hits });
const guard = n => ({ k: "guard", n });
function cyc(e, list) { const a = list[e.cyc % list.length]; e.cyc++; return a; }

const ENC = {
  early: [["strayW"], ["dog", "dog"], ["looter"], ["strayW", "dog"]],
  late:  [["strayS", "strayW"], ["vet", "strayW"], ["sniper", "strayW"], ["thrower", "dog"], ["brute"], ["smedic", "strayS"], ["lookout", "strayW", "dog"], ["dog", "dog", "dog"]],
  elite: [["argus"], ["argusH"], ["argus", "dog"]],
  boss:  [{ ids: ["strak", "escort"], name: "眠らぬシオン", map: "墓標の石段" }, { ids: ["zarev", "escort", "escort"], name: "最初の巡礼者", map: "巡礼者の野営地" }],
};

// ---------- 戦闘 ----------
const alive = b => b.enemies.filter(e => e.hp > 0);
function say(b, t, cls = "") { b.log.push({ t, cls }); }
function mkEnemy(id, i, nameIdx) {
  const d = EN[id];
  return { id: "e" + i, key: id, name: d.name + (nameIdx || ""), look: d.look, hp: d.hp, max: d.hp, cyc: 0, block: d.armor || 0, atkB: 0, elite: !!d.elite, boss: !!d.boss };
}
function newBattle(run, ids, kind) {
  const h = run.hero, cnt = {};
  for (const id of ids) cnt[EN[id].name] = (cnt[EN[id].name] || 0) + 1;
  const seen = {};
  const enemies = ids.map((id, i) => { const n = EN[id].name; seen[n] = (seen[n] || 0) + 1; return mkEnemy(id, i, cnt[n] > 1 ? "ABCD"[seen[n] - 1] : ""); });
  const b = { kind, seed: (rnd(run) * 1e9) | 0, turn: 0, enemies, dice: [], log: [], intents: [], block: 0, free: 0, phase: "roll", sealed: [], noReroll: false, result: null, hero: h, nextFree: 0, usedSk: [], yaku: null, riposte: 0, gold: 0 };
  for (const e of enemies) say(b, `${e.name} が現れた。`, "head2"), say(b, `  ${e.look}`, "dim");
  startTurn(b);
  return b;
}
function rollDie(b, d) {
  const die = b.hero.dice[d.di], f = Math.floor(rnd(b) * 6);
  d.f = f; d.v = die[f].v; d.mark = die[f].mark || null;
}
function startTurn(b) {
  const h = b.hero;
  b.turn++; b.phase = "roll"; b.usedSk = []; b.yaku = null; b.riposte = 0;
  b.block = has(h, "wedge") ? Math.floor(b.block / 2) : 0;
  if (has(h, "gaunt")) b.block += 3;
  b.free = 1 + (has(h, "lamp") ? 1 : 0) + (b.nextFree || 0); b.nextFree = 0;
  b.sealed = []; b.noReroll = false;
  for (const e of b.enemies) { e.weak = false; e.capN = 0; }
  // 敵の予告(と、予告に出る妨害)
  b.intents = [];
  for (const e of alive(b)) { const a = EN[e.key].plan(b, e); a.e = e.id; b.intents.push(a); }
  b.dice = h.dice.map((_, i) => ({ id: i, di: i, v: 1, f: 0, mark: null, keep: false, used: false, gone: false }));
  for (const d of b.dice) rollDie(b, d);
  if (has(h, "boneD")) for (const d of b.dice) if (d.v === 1) rollDie(b, d);
  for (const d of b.dice) if (d.mark === "lamp") b.free++;
  for (const a of b.intents) {
    const e = b.enemies.find(x => x.id === a.e);
    if (a.k === "seal") b.sealed.push(a.n);
    if (a.k === "noReroll") b.noReroll = true;
    if (a.k === "cap") e.capN = a.n;
    if (a.k === "stealDie") { const ds = b.dice.filter(d => !d.gone); if (ds.length > 1) { const d = ds.sort((x, y) => y.v - x.v)[0]; d.gone = true; d.stolen = true; } }
  }
  if (b.noReroll) b.free = 0;
  say(b, `${b.turn}ターン目`, "turn");
}
const live = b => b.dice.filter(d => !d.gone);
const handVals = b => live(b).map(d => d.v);
// 倍率: 役の倍率 + レリックの足し算。役は最初に置いたときに決まる
function multOf(b) {
  const h = b.hero, vals = handVals(b), y = b.yaku || yakuOf(vals);
  let m = y.m;
  if (has(h, "eyeP") && y.id === "pair") m += 0.3;
  if (has(h, "tri") && (y.id === "three" || y.id === "full")) m += 0.4;
  if (has(h, "stairS") && (y.id === "stair4" || y.id === "stair5")) m += 0.4;
  if (has(h, "twinB") && y.id === "twopair") m += 0.6;
  if (has(h, "even") && vals.length && vals.every(v => v % 2 === 0)) m += 0.6;
  if (has(h, "low") && sum(vals) <= 12) m += 0.5;
  return Math.round(m * 10) / 10;
}
// 振り直し: keep を付けていないダイスを振る。無料が残っていなければ、sacrifice のダイスを捧げる
function canReroll(b) { return b.phase === "roll" && !b.noReroll && b.dice.some(d => !d.gone && !d.keep) && (b.free > 0 || live(b).length > 1); }
function reroll(b, sacrificeId) {
  if (!canReroll(b)) return false;
  if (b.free > 0) b.free--;
  else { const d = b.dice.find(x => x.id === sacrificeId && !x.gone); if (!d || live(b).length <= 1) return false; d.gone = true; d.keep = false; say(b, `ダイスを1個捧げた`, "dim"); }
  for (const d of b.dice) if (!d.gone && !d.keep) { rollDie(b, d); if (d.mark === "lamp") b.free++; }
  return true;
}
function fixYaku(b) { if (b.phase === "roll") { b.phase = "place"; b.yaku = yakuOf(handVals(b)); b.mult = multOf(b); if (b.yaku.id !== "none") say(b, `役: ${b.yaku.name}(×${b.mult})`, "yaku"); } }
// 技に置ける出目の組み合わせ(値が同じものはまとめる)
function combos(b, s) {
  const sk = SK[s.id], nd = NEED[sk.need], lv = s.lv || 0;
  if (!sk.rep && b.usedSk.includes(s.id)) return [];
  const free = b.dice.filter(d => !d.gone && !d.used && !b.sealed.includes(d.v));
  const out = [], seen = new Set();
  const rec = (start, chosen) => {
    if (chosen.length === nd.n) { const vs = chosen.map(d => d.v); if (nd.ok(vs, lv)) { const key = [...vs].sort().join(","); if (!seen.has(key)) { seen.add(key); out.push(chosen.map(d => d.id)); } } return; }
    for (let i = start; i < free.length; i++) rec(i + 1, [...chosen, free[i]]);
  };
  rec(0, []);
  return out.sort((x, y) => sum(y.map(i => b.dice[i].v)) - sum(x.map(i => b.dice[i].v)));
}
function place(b, skillIdx, diceIds, targetId, extra) {
  const h = b.hero, s = h.skills[skillIdx]; if (!s) return false;
  const sk = SK[s.id];
  const ok = combos(b, s).some(c => c.length === diceIds.length && [...c].sort().join() === [...diceIds].sort().join());
  if (!ok) return false;
  fixYaku(b);
  const ds = diceIds.map(i => b.dice[i]); for (const d of ds) d.used = true;
  if (!sk.rep) b.usedSk.push(s.id);
  let t = null;
  if (sk.tgt === "enemy") { t = b.enemies.find(e => e.id === targetId && e.hp > 0) || alive(b)[0]; }
  const vals = ds.map(d => d.v);
  say(b, `${sk.name}(${vals.join("・")})`, "skill");
  b.curMult = b.mult; b.curSk = s.id;
  sk.use(b, vals, t, skC(h, s) + (s.id === "attack" && has(h, "whet") ? 1 : 0), extra);
  b.curSk = null;
  for (const d of ds) if (d.mark === "blood" && t && t.hp > 0) { t.bleed = Math.max(t.bleed || 0, d.v * 2); t.bleedT = 3; say(b, `血の面: ${t.name} が出血した`, "skill"); }
  checkEnd(b);
  return true;
}
// 与ダメ: 倍率 → 印 → 上限 → 敵の守り
function hitE(b, e, base, o = {}) {
  if (!e || e.hp <= 0) return 0;
  let d = o.raw ? base : base * (b.curMult || 1);
  if (e.mark > 0) d *= 1 + e.markV / 100;
  d = Math.floor(d);
  if (e.capN && d > e.capN) { say(b, `${e.name} が受け流した(${d}→${e.capN})`, "dim"); d = e.capN; }
  let absorbed = 0;
  if (!o.pierce && e.block > 0) { absorbed = Math.min(e.block, d); e.block -= absorbed; d -= absorbed; }
  e.hp = Math.max(0, e.hp - d);
  say(b, `${e.name} に ${d}${absorbed ? `(守り-${absorbed})` : ""}`, "hit");
  if (e.hp <= 0) say(b, `${e.name} を倒した`, "down");
  return d;
}
function healH(b, n) { const h = b.hero; n = Math.floor(n * (b.curMult || 1)); const x = Math.min(n, h.max - h.hp); h.hp += x; say(b, `HP+${x}`, "heal"); return x; }
function addBlock(b, n) { n = Math.floor(n * (b.curMult || 1)); b.block += n; say(b, `守り+${n}`, "heal"); }
function hurtH(b, n, who) {
  const h = b.hero; let d = n, ab = Math.min(b.block, d); b.block -= ab; d -= ab;
  h.hp = Math.max(0, h.hp - d);
  say(b, `${who} → あなたに ${d}${ab ? `(守り-${ab})` : ""}`, "hurt");
  return d;
}
function useItem(b, i) { const h = b.hero, k = h.items[i]; if (!k) return false; h.items.splice(i, 1); say(b, `${ITEMS[k].name}を使った`, "skill"); b.curMult = 1; ITEMS[k].use(b); checkEnd(b); return true; }
// ターンを終える: 残りの出目が守りになり、敵が動く
function endTurn(b) {
  if (b.result) return;
  fixYaku(b);
  const rest = b.dice.filter(d => !d.gone && !d.used);
  if (rest.length) { let s = 0; for (const d of rest) s += d.v * (d.mark === "shield" ? 2 : 1); const n = Math.floor(s * b.mult); b.block += n; say(b, `残りの出目で守る(+${n})`, "heal"); }
  for (const a of b.intents) {
    const e = b.enemies.find(x => x.id === a.e); if (!e || e.hp <= 0 || b.result) continue;
    doIntent(b, e, a);
    if (b.hero.hp <= 0) { b.result = "lose"; say(b, "あなたは倒れた", "down"); return; }
  }
  // 出血と印
  for (const e of alive(b)) {
    if (e.bleedT > 0) { e.bleedT--; const d = e.bleed + (has(b.hero, "bloodC") ? 3 : 0); e.hp = Math.max(0, e.hp - d); say(b, `${e.name} の出血 ${d}`, "hit"); if (e.hp <= 0) say(b, `${e.name} を倒した`, "down"); }
    if (e.mark > 0) e.mark--;
  }
  checkEnd(b);
  if (!b.result) startTurn(b);
}
function doIntent(b, e, a) {
  const pow = n => Math.floor((n + (e.atkB || 0)) * (e.weak ? 0.5 : 1));
  if (a.k === "atk") { e.block = e.armorKeep ? e.block : 0;
    for (let i = 0; i < a.hits && b.hero.hp > 0; i++) { hurtH(b, pow(a.n), e.name); if (b.riposte) hitE(b, e, b.riposte, { raw: true }); if (e.hp <= 0) break; } return; }
  e.block = 0;
  if (a.k === "guard") { e.block += a.n; say(b, `${e.name} は身構えた(守り${a.n})`, "dim"); }
  else if (a.k === "buffAll") { for (const x of alive(b)) x.atkB = (x.atkB || 0) + a.n; say(b, `${e.name} が祈った(全員の攻撃+${a.n})`, "warn"); }
  else if (a.k === "steal") { const g = Math.min(b.hero.gold, a.n); b.hero.gold -= g; say(b, `${e.name} に銀片を${g}盗まれた`, "warn"); }
  else if (a.k === "flee") { e.hp = 0; e.fled = true; say(b, `${e.name} は逃げた`, "dim"); }
  else if (a.k === "healAlly") { const w = alive(b).filter(x => x !== e).sort((x, y) => x.hp / x.max - y.hp / y.max)[0]; if (w) { const n = Math.min(a.n, w.max - w.hp); w.hp += n; say(b, `${e.name} が ${w.name} を縫った(HP+${n})`, "warn"); } }
  else if (a.k === "aim") say(b, `${e.name} が弓を引き絞っている`, "dim");
  else if (a.k === "windup") say(b, `${e.name} が箒を振りかぶった`, "warn");
  else if (a.k === "roar") say(b, `${e.name} が吼えた(攻撃+5)`, "warn");
  else if (a.k === "seal" || a.k === "noReroll" || a.k === "cap" || a.k === "stealDie") { /* ターンの始めに効いている */ }
}
// 予告の表示(そのターンの事実だけ)
function intentText(b, a) {
  const e = b.enemies.find(x => x.id === a.e), p = n => Math.floor((n + (e.atkB || 0)) * (e.weak ? 0.5 : 1));
  switch (a.k) {
    case "atk": return a.hits > 1 ? `攻撃 ${p(a.n)}×${a.hits}` : `攻撃 ${p(a.n)}`;
    case "guard": return `守り ${a.n}`;
    case "buffAll": return `祈る(全員の攻撃+${a.n})`;
    case "steal": return "懐を狙っている";
    case "flee": return "逃げる";
    case "healAlly": return "仲間を縫う";
    case "aim": return "弓を引き絞る";
    case "windup": return "箒を振りかぶる";
    case "roar": return "吼える";
    case "seal": return `油を撒く(${a.n}は置けない)`;
    case "noReroll": return "鐘を鳴らす(振り直せない)";
    case "cap": return `受け流す(1回${a.n}まで)`;
    case "stealDie": return "ダイスを1個奪った";
  }
  return a.k;
}
function checkEnd(b) {
  if (b.result) return;
  if (!alive(b).length) { b.result = "win"; say(b, "勝った", "head2"); }
}

// ---------- ラン(第一層) ----------
const STEPS = 9; // 1〜8: 地点、9: ボス
function newRun(seed) {
  const run = { v: 1, seed: seed >>> 0 || 1, step: 0, phase: "map", hero: null, nodes: [], battle: null, reward: null, boss: null, shop: null, stats: { battles: 0, elites: 0 } };
  const dice = Array.from({ length: 5 }, () => [1, 2, 3, 4, 5, 6].map(v => ({ v })));
  run.hero = { hp: 70, max: 70, dice, skills: START_SKILLS.map(id => ({ id, lv: 0 })), relics: [], items: ["herb"], gold: 60 };
  run.boss = pick(run, ENC.boss);
  run.nodes = genNodes(run);
  return run;
}
const NODE_NAME = { battle: "戦闘", elite: "強敵", rest: "焚き火", trader: "行商人", boss: "ボス" };
function genNodes(run) {
  const s = run.step + 1;
  if (s >= STEPS) return [{ t: "boss" }];
  if (s === STEPS - 1) return [{ t: "rest" }, { t: "trader" }];
  if (s === 1) return [{ t: "battle" }, { t: "battle" }];
  const w = s <= 2 ? { battle: 6, trader: 1 } : { battle: 5, elite: 2, rest: 2, trader: 2 };
  const out = [];
  for (let k = 0; k < 3 && out.length < 3; k++) {
    let x = rnd(run) * Object.values(w).reduce((a, c) => a + c, 0), t = "battle";
    for (const [kk, vv] of Object.entries(w)) { x -= vv; if (x < 0) { t = kk; break; } }
    if (out.some(n => n.t === t) && t !== "battle") continue;
    out.push({ t });
  }
  if (out.length < 2) out.push({ t: "battle" });
  return out.slice(0, 3);
}
function choose(run, i) {
  const n = run.nodes[i]; if (!n || run.phase !== "map") return;
  run.step++;
  if (n.t === "battle") return startBattle(run, pick(run, run.step <= 3 ? ENC.early : ENC.late), "battle");
  if (n.t === "elite") return startBattle(run, pick(run, ENC.elite), "elite");
  if (n.t === "boss") return startBattle(run, run.boss.ids, "boss");
  if (n.t === "rest") { run.phase = "rest"; return; }
  if (n.t === "trader") { run.phase = "trader"; run.shop = mkShop(run); return; }
}
function startBattle(run, ids, kind) { run.phase = "battle"; run.battle = newBattle(run, ids, kind); }
function endBattle(run) {
  const b = run.battle; if (!b || !b.result) return;
  run.battle = null;
  if (b.result === "lose") { run.phase = "over"; return; }
  run.stats.battles++;
  if (b.kind === "boss") { run.phase = "clear"; return; }
  const h = run.hero;
  if (has(h, "herb")) h.hp = Math.min(h.max, h.hp + 6);
  let g = b.kind === "elite" ? 30 + Math.floor(rnd(run) * 10) : 12 + Math.floor(rnd(run) * 8);
  if (has(h, "purse")) g = Math.floor(g * 1.5);
  h.gold += g;
  const rw = { gold: g, picks: rewardPicks(run, b.kind === "elite" ? 1 : 0), relics: null };
  if (b.kind === "elite") { run.stats.elites++; rw.relics = relicOffer(run, 2); }
  if (rnd(run) < 0.3 && h.items.length < ITEM_CAP) { const it = pick(run, Object.keys(ITEMS)); h.items.push(it); rw.item = it; }
  run.reward = rw; run.phase = "reward";
}
// 報酬: 技2つ+彫り直し2つ(強敵ならもう少し良い)
function rewardPicks(run, better) {
  const h = run.hero, out = [];
  const own = h.skills.map(s => s.id);
  for (const id of shuffle(run, SKILL_POOL.filter(k => !own.includes(k))).slice(0, 2)) out.push({ k: "skill", id });
  for (let i = 0; i < 2; i++) { const c = carveOffer(run, better); if (c) out.push(c); }
  return out;
}
// 彫り直しの候補: 同じ数字の面は1個のダイスに3つまで、刻印は2つまで
function carveOffer(run, better) {
  const h = run.hero;
  for (let tries = 0; tries < 30; tries++) {
    const di = Math.floor(rnd(run) * 5), fi = Math.floor(rnd(run) * 6), die = h.dice[di], face = die[fi];
    if (rnd(run) < (better ? 0.5 : 0.3)) {
      const m = pick(run, Object.keys(MARKS)); if (face.mark || die.filter(f => f.mark).length >= 2) continue;
      return { k: "mark", di, fi, mark: m };
    }
    const to = face.v <= 3 ? face.v + 2 + Math.floor(rnd(run) * 2) : Math.max(1, 7 - face.v); // 小さい目は大きく、大きい目は反対側へ(役を作るため)
    const v = Math.min(6, to); if (v === face.v || die.filter(f => f.v === v).length >= 3) continue;
    return { k: "face", di, fi, from: face.v, to: v };
  }
  return null;
}
const dieText = die => die.map(f => f.v + (f.mark ? MARKS[f.mark].name : "")).join(" ");
function pickText(run, p) {
  const h = run.hero;
  if (p.k === "skill") return { label: `技: ${SK[p.id].name}`, sub: skDesc(h, { id: p.id, lv: 0 }) };
  if (p.k === "face") return { label: `彫る: ダイス${p.di + 1}の${p.from}を${p.to}に`, sub: `今: ${dieText(h.dice[p.di])}` };
  if (p.k === "mark") return { label: `刻む: ダイス${p.di + 1}の${h.dice[p.di][p.fi].v}に${MARKS[p.mark].name}`, sub: MARKS[p.mark].t };
}
function takePick(run, p, replaceIdx) {
  const h = run.hero;
  if (p.k === "skill") {
    if (h.skills.length >= SKILL_CAP) { if (replaceIdx == null || !h.skills[replaceIdx] || h.skills[replaceIdx].id === "attack") return false; h.skills.splice(replaceIdx, 1); }
    h.skills.push({ id: p.id, lv: 0 }); return true;
  }
  if (p.k === "face") { h.dice[p.di][p.fi].v = p.to; return true; }
  if (p.k === "mark") { h.dice[p.di][p.fi].mark = p.mark; return true; }
  return false;
}
function relicOffer(run, n) {
  const h = run.hero, pool = Object.keys(RELICS).filter(r => !h.relics.includes(r));
  const w = { c: 50, u: 35, r: 15 }, out = [];
  for (let k = 0; k < 20 && out.length < n; k++) {
    let x = rnd(run) * 100, t = "c"; for (const [kk, vv] of Object.entries(w)) { x -= vv; if (x < 0) { t = kk; break; } }
    const c = pool.filter(r => RELICS[r].tier === t && !out.includes(r)); if (c.length) out.push(pick(run, c));
  }
  return out;
}
function finishReward(run) { run.reward = null; run.phase = "map"; run.nodes = genNodes(run); }
// 焚き火: HP+30% か、技を1つ強化
function restHeal(run) { const h = run.hero, n = Math.ceil(h.max * 0.3); h.hp = Math.min(h.max, h.hp + n); finishReward(run); return n; }
function upgrade(run, i) { const s = run.hero.skills[i]; if (!s || (s.lv || 0) >= 1) return false; s.lv = 1; return true; }
// 行商人
function mkShop(run) {
  const h = run.hero, own = h.skills.map(s => s.id), g = [];
  for (const id of shuffle(run, SKILL_POOL.filter(k => !own.includes(k))).slice(0, 2)) g.push({ k: "skill", id, price: 45 });
  for (let i = 0; i < 2; i++) { const c = carveOffer(run, 1); if (c) g.push({ ...c, price: 35 }); }
  const r = relicOffer(run, 1)[0]; if (r) g.push({ k: "relic", id: r, price: RELICS[r].tier === "r" ? 140 : RELICS[r].tier === "u" ? 110 : 90 });
  for (const it of shuffle(run, Object.keys(ITEMS)).slice(0, 2)) g.push({ k: "item", id: it, price: ITEMS[it].price });
  g.push({ k: "heal", price: 40 });
  return { goods: g };
}
function buy(run, i, replaceIdx) {
  const h = run.hero, g = run.shop.goods[i]; if (!g || g.sold || h.gold < g.price) return false;
  if (g.k === "item" && h.items.length >= ITEM_CAP) return false;
  if (g.k === "skill" || g.k === "face" || g.k === "mark") { if (!takePick(run, g, replaceIdx)) return false; }
  else if (g.k === "relic") h.relics.push(g.id);
  else if (g.k === "item") h.items.push(g.id);
  else if (g.k === "heal") h.hp = Math.min(h.max, h.hp + 20);
  h.gold -= g.price; g.sold = true; return true;
}

G.DICE = { YAKU, yakuOf, NEED, SK, START_SKILLS, SKILL_POOL, SKILL_CAP, skC, skDesc, MARKS, RELICS, ITEMS, ITEM_CAP, EN, ENC, STEPS, NODE_NAME,
  newRun, genNodes, choose, endBattle, rewardPicks, pickText, takePick, finishReward, restHeal, upgrade, mkShop, buy, relicOffer,
  newBattle, startTurn, reroll, canReroll, combos, place, endTurn, useItem, intentText, multOf, handVals, alive, live, fixYaku, dieText, sum, rnd };
})(typeof module !== "undefined" ? module.exports : (globalThis));
