// THRONELESS カード版 試作(第一層のみ・首狩り)
// 戦闘: 毎ターンAP3、山札から5枚引く。APが続く限りカードを使う。使わなかった手札は捨て札へ
// 言葉: 廃棄(使うとその戦闘から消える)/保持(ターンを終えても手札に残る)/先制(そのターン最初に使うと追加の効果)/溜め(手札にある間、ターンごとに強くなる。保持する)
(function (G) {
"use strict";
function rnd(st) { let s = st.seed >>> 0 || 1; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; st.seed = s; return s / 4294967296; }
const pick = (st, a) => a[Math.floor(rnd(st) * a.length)];
const shuffle = (st, a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(st) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- カード ----------
// v: 数値(強化前, 強化後)。cost: AP(強化で下がるものは costU)。r: c=コモン u=アンコモン r=レア s=初期 x=呪い
// kw: exhaust/retain/first/charge。play(b, card, t, v) で効果
const V = (c, i) => CARDS[c.id].v[i][c.up ? 1 : 0];
const CARDS = {
  // 初期
  slash:   { name: "斬りつけ", r: "s", type: "atk", cost: 1, v: [[6, 9]], tgt: "enemy", d: c => `敵単体に${V(c, 0)}`, play: (b, c, t) => hit(b, t, V(c, 0)) },
  guard:   { name: "身構える", r: "s", type: "def", cost: 1, v: [[5, 8]], tgt: "self", d: c => `守り+${V(c, 0)}`, play: (b, c) => block(b, V(c, 0)) },
  behead:  { name: "首を刈る", r: "s", type: "atk", cost: 2, v: [[10, 14]], tgt: "enemy", d: c => `敵単体に${V(c, 0)}。HPが半分以下の敵には2倍`, play: (b, c, t) => hit(b, t, V(c, 0) * (t.hp <= t.max / 2 ? 2 : 1)) },
  // 出血
  bleedEdge: { name: "血の刃", r: "c", type: "atk", cost: 1, v: [[4, 6], [3, 5]], tgt: "enemy", d: c => `敵単体に${V(c, 0)}。出血+${V(c, 1)}`, play: (b, c, t) => { hit(b, t, V(c, 0)); bleed(b, t, V(c, 1)); } },
  sawEdge:   { name: "鋸刃", r: "c", type: "atk", cost: 1, v: [[3, 4]], tgt: "enemy", d: c => `敵単体に${V(c, 0)}を2回。当たるたび出血+1`, play: (b, c, t) => { for (let i = 0; i < 2; i++) { hit(b, t, V(c, 0)); bleed(b, t, 1); } } },
  openWound: { name: "傷を開く", r: "u", type: "atk", cost: 1, v: [[2, 3]], tgt: "enemy", d: c => `敵単体に、出血の${V(c, 0)}倍のダメージ`, play: (b, c, t) => hit(b, t, (t.bleed || 0) * V(c, 0)) },
  bloodlet:  { name: "瀉血", r: "u", type: "skill", cost: 2, v: [[1, 1]], cu: 1, tgt: "all", d: () => "出血している敵全員に、その出血と同じダメージ", play: b => { for (const e of alive(b)) if (e.bleed > 0) hit(b, e, e.bleed, { raw: true }); } },
  // 印
  sentence:  { name: "宣告", r: "c", type: "skill", cost: 1, v: [[2, 3]], tgt: "enemy", d: c => `印(被ダメ+50%)を${V(c, 0)}ターン`, play: (b, c, t) => mark(b, t, V(c, 0)) },
  huntEye:   { name: "狩人の目", r: "c", type: "skill", cost: 0, v: [[1, 2]], tgt: "enemy", kw: ["exhaust"], d: c => `印を${V(c, 0)}ターン。1枚引く。廃棄`, play: (b, c, t) => { mark(b, t, V(c, 0)); draw(b, 1); } },
  execute:   { name: "処断", r: "u", type: "atk", cost: 2, v: [[14, 18]], tgt: "enemy", d: c => `敵単体に${V(c, 0)}。印の敵なら守りを無視`, play: (b, c, t) => hit(b, t, V(c, 0), { pierce: t.mark > 0 }) },
  // 守りと反撃
  ironWall:  { name: "鉄壁", r: "c", type: "def", cost: 2, v: [[12, 16]], tgt: "self", d: c => `守り+${V(c, 0)}`, play: (b, c) => block(b, V(c, 0)) },
  riposte:   { name: "返し刃", r: "c", type: "def", cost: 1, v: [[4, 6], [3, 5]], tgt: "self", d: c => `守り+${V(c, 0)}。このターン、攻撃を受けるたび${V(c, 1)}を返す`, play: (b, c) => { block(b, V(c, 0)); b.thorns += V(c, 1); } },
  shieldBash:{ name: "盾打ち", r: "u", type: "atk", cost: 1, v: [[0, 0]], tgt: "enemy", d: c => `今の守りと同じだけのダメージ`, play: (b, c, t) => hit(b, t, b.block) },
  stand:     { name: "踏みとどまる", r: "c", type: "def", cost: 1, v: [[6, 8], [4, 6]], tgt: "self", d: c => `守り+${V(c, 0)}。次のターン、守り+${V(c, 1)}`, play: (b, c) => { block(b, V(c, 0)); b.nextBlock += V(c, 1); } },
  // 溜め
  bigSwing:  { name: "大振り", r: "c", type: "atk", cost: 2, v: [[12, 16], [5, 7]], tgt: "enemy", kw: ["charge"], d: c => `敵単体に${V(c, 0) + (c.charge || 0)}。溜め(手札にあるとターンごとに+${V(c, 1)})`, play: (b, c, t) => hit(b, t, V(c, 0) + (c.charge || 0)) },
  hone:      { name: "研ぐ", r: "u", type: "skill", cost: 1, v: [[3, 4]], tgt: "self", d: c => `この戦闘中、攻撃のダメージ+${V(c, 0)}。廃棄`, kw: ["exhaust"], play: (b, c) => { b.power += V(c, 0); say(b, `攻撃+${V(c, 0)}`, "skill"); } },
  patience:  { name: "機を待つ", r: "u", type: "def", cost: 1, v: [[6, 9]], tgt: "self", kw: ["retain"], d: c => `守り+${V(c, 0)}。保持`, play: (b, c) => block(b, V(c, 0)) },
  // 先手(引く・AP)
  quick:     { name: "素早い一撃", r: "c", type: "atk", cost: 0, v: [[3, 5]], tgt: "enemy", d: c => `敵単体に${V(c, 0)}。1枚引く`, play: (b, c, t) => { hit(b, t, V(c, 0)); draw(b, 1); } },
  gale:      { name: "疾風", r: "c", type: "skill", cost: 1, v: [[2, 3]], tgt: "self", d: c => `${V(c, 0)}枚引く`, play: (b, c) => draw(b, V(c, 0)) },
  breath:    { name: "息を整える", r: "u", type: "skill", cost: 1, v: [[2, 2]], cu: 0, tgt: "self", d: () => "次のターン、AP+2", play: b => { b.nextAp += 2; say(b, "息を整えた", "skill"); } },
  lastResort:{ name: "最後の手段", r: "u", type: "skill", cost: 0, v: [[2, 3]], tgt: "self", kw: ["exhaust"], d: c => `AP+${V(c, 0)}。廃棄`, play: (b, c) => { b.ap += V(c, 0); say(b, `AP+${V(c, 0)}`, "skill"); } },
  firstCut:  { name: "先の一太刀", r: "c", type: "atk", cost: 1, v: [[7, 9], [7, 9]], tgt: "enemy", kw: ["first"], d: c => `敵単体に${V(c, 0)}。先制: さらに${V(c, 1)}`, play: (b, c, t) => hit(b, t, V(c, 0) + (b.played === 0 ? V(c, 1) : 0)) },
  // 廃棄
  reckless:  { name: "捨て身", r: "u", type: "atk", cost: 1, v: [[20, 26]], tgt: "enemy", kw: ["exhaust"], d: c => `敵単体に${V(c, 0)}。自分に5。廃棄`, play: (b, c, t) => { hit(b, t, V(c, 0)); hurt(b, 5, "捨て身"); } },
  prayer:    { name: "祈り", r: "c", type: "skill", cost: 1, v: [[8, 12]], tgt: "self", kw: ["exhaust"], d: c => `HP+${V(c, 0)}。廃棄`, play: (b, c) => heal(b, V(c, 0)) },
  ashFire:   { name: "灰を焚く", r: "r", type: "skill", cost: 1, v: [[4, 6]], cu: 0, tgt: "self", kw: ["exhaust"], d: c => `この戦闘中、カードを廃棄するたび守り+${V(c, 0)}。廃棄`, play: (b, c) => { b.ashFire += V(c, 0); say(b, "灰が燻りはじめた", "skill"); } },
  // 全体
  sweep:     { name: "薙ぎ払い", r: "c", type: "atk", cost: 1, v: [[5, 7]], tgt: "all", d: c => `敵全体に${V(c, 0)}`, play: (b, c) => { for (const e of alive(b)) hit(b, e, V(c, 0)); } },
  whirl:     { name: "回転斬り", r: "u", type: "atk", cost: 2, v: [[10, 13]], tgt: "all", d: c => `敵全体に${V(c, 0)}`, play: (b, c) => { for (const e of alive(b)) hit(b, e, V(c, 0)); } },
  // レア
  frenzy:    { name: "乱れ斬り", r: "r", type: "atk", cost: 2, v: [[3, 4], [5, 6]], tgt: "enemy", d: c => `敵単体に${V(c, 0)}を${V(c, 1)}回`, play: (b, c, t) => { for (let i = 0; i < V(c, 1) && t.hp > 0; i++) hit(b, t, V(c, 0)); } },
  headhunt:  { name: "首狩りの業", r: "r", type: "skill", cost: 1, v: [[1, 1]], cu: 0, tgt: "self", kw: ["exhaust"], d: () => "この戦闘中、敵を倒すたびAP+1と1枚引く。廃棄", play: b => { b.onKill += 1; say(b, "首狩りの業を構えた", "skill"); } },
  bloodRite: { name: "血の儀", r: "r", type: "skill", cost: 1, v: [[2, 3]], tgt: "self", kw: ["exhaust"], d: c => `この戦闘中、出血のダメージ+${V(c, 0)}。廃棄`, play: (b, c) => { b.bleedUp += V(c, 0); say(b, `出血+${V(c, 0)}`, "skill"); } },
  // 呪い(敵が混ぜる)
  ash:       { name: "灰", r: "x", type: "curse", cost: -1, v: [[0, 0]], d: () => "使えない。ターンの終わりに手札にあれば消える" },
};
// 手札(2列)に出す短い説明。全文は「状態」と報酬の画面で見せる
const SHORT = {
  slash: c => `敵に${V(c, 0)}`, guard: c => `守り+${V(c, 0)}`, behead: c => `敵に${V(c, 0)}・半分以下で2倍`,
  bleedEdge: c => `敵に${V(c, 0)}・出血+${V(c, 1)}`, sawEdge: c => `敵に${V(c, 0)}×2・出血+1ずつ`, openWound: c => `出血×${V(c, 0)}のダメージ`, bloodlet: () => "出血の敵全員に出血分",
  sentence: c => `印${V(c, 0)}ターン`, huntEye: c => `印${V(c, 0)}ターン・1枚引く・廃棄`, execute: c => `敵に${V(c, 0)}・印なら守り無視`,
  ironWall: c => `守り+${V(c, 0)}`, riposte: c => `守り+${V(c, 0)}・返し${V(c, 1)}`, shieldBash: () => "守りと同じダメージ", stand: c => `守り+${V(c, 0)}・次ターン+${V(c, 1)}`,
  bigSwing: c => `敵に${V(c, 0) + (c.charge || 0)}・溜め+${V(c, 1)}`, hone: c => `攻撃+${V(c, 0)}・廃棄`, patience: c => `守り+${V(c, 0)}・保持`,
  quick: c => `敵に${V(c, 0)}・1枚引く`, gale: c => `${V(c, 0)}枚引く`, breath: () => "次ターンAP+2", lastResort: c => `AP+${V(c, 0)}・廃棄`, firstCut: c => `敵に${V(c, 0)}・先制+${V(c, 1)}`,
  reckless: c => `敵に${V(c, 0)}・自分に5・廃棄`, prayer: c => `HP+${V(c, 0)}・廃棄`, ashFire: c => `廃棄ごとに守り+${V(c, 0)}・廃棄`,
  sweep: c => `敵全体に${V(c, 0)}`, whirl: c => `敵全体に${V(c, 0)}`, frenzy: c => `敵に${V(c, 0)}×${V(c, 1)}`,
  headhunt: () => "倒すたびAP+1・1枚引く・廃棄", bloodRite: c => `出血+${V(c, 0)}・廃棄`, ash: () => "使えない",
};
const cardCost = c => { const d = CARDS[c.id]; return d.cu != null && c.up ? d.cu : d.cost; };
const cardName = c => CARDS[c.id].name + (c.up ? "+" : "");
const POOL = r => Object.keys(CARDS).filter(k => CARDS[k].r === r);
const START_DECK = ["slash", "slash", "slash", "slash", "slash", "guard", "guard", "guard", "guard", "behead"];

// ---------- レリック ----------
const RELICS = {
  whet:   { name: "研ぎ石", tier: "c", t: "攻撃のダメージ+1" },
  gaunt:  { name: "古い籠手", tier: "c", t: "毎ターン、守り+3から始まる" },
  herb:   { name: "薬草袋", tier: "c", t: "戦闘に勝つとHP+6" },
  eye:    { name: "狩人の目印", tier: "c", t: "戦闘開始時、敵全員に印を1ターン" },
  purse:  { name: "擦り切れた財布", tier: "c", t: "戦闘で得る銀片+50%" },
  rust:   { name: "錆びた刃", tier: "c", t: "各ターン、最初に攻撃した敵に出血+2" },
  wedge:  { name: "鉄の楔", tier: "u", t: "使わなかった守りの半分が、次のターンに残る" },
  lamp:   { name: "灯明", tier: "u", t: "1ターン目に2枚多く引く" },
  cloth:  { name: "血染めの布", tier: "u", t: "敵の出血ダメージ+2" },
  lead:   { name: "鉛の重り", tier: "u", t: "2AP以上のカードのダメージ+30%" },
  shoes:  { name: "早足の靴", tier: "u", t: "1ターン目のAP+1" },
  cock:   { name: "一番鶏", tier: "r", t: "各ターン、最初に使った攻撃のダメージ×1.5" },
  bells:  { name: "双子の鈴", tier: "r", t: "0APのカードを使うと1枚引く(1ターン2回まで)" },
  altar:  { name: "祭壇の灰", tier: "r", t: "カードを廃棄するたび、敵全員に3" },
};
const has = (h, r) => h.relics.includes(r);
const ITEMS = {
  herb: { name: "薬草", price: 20, t: "HP+15", use: b => heal(b, 15) },
  bomb: { name: "火壺", price: 25, t: "敵全体に12", use: b => { for (const e of alive(b)) hit(b, e, 12, { raw: true }); } },
  ink:  { name: "墨壺", price: 20, t: "2枚引く", use: b => draw(b, 2) },
};
const ITEM_CAP = 3;

// ---------- 敵 ----------
// plan(b, e) が予告を返す。妨害: curse(山札に灰)・burn(手札を1枚捨てさせる)・pierce(守り無視)・cap(1回の被ダメ上限)・apDown(次のターンAP-1)
// 戦闘を短くするための倍率: 敵のHPと守りを下げ、そのぶん攻撃を上げて難しさを保つ
const HP_M = +(typeof process !== "undefined" && process.env.HPM || 0.7), ATK_M = +(typeof process !== "undefined" && process.env.ATKM || 1.32);
const atk = (n, hits = 1, o = {}) => ({ k: "atk", n: Math.round(n * ATK_M), hits, ...o });
const guardI = n => ({ k: "guard", n: Math.round(n * HP_M) });
function cyc(e, list) { const a = list[e.cyc % list.length]; e.cyc++; return a; }
const EN = {
  strayW: { name: "巡礼者", look: "擦り切れた巡礼服。杖の先が錆びている。", hp: 40, plan: (b, e) => cyc(e, [atk(7), atk(4, 2), guardI(7)]) },
  strayS: { name: "巡礼者", look: "擦り切れた巡礼服。杖の先が錆びている。", hp: 46, plan: (b, e) => cyc(e, [atk(10), guardI(8), atk(5, 2)]) },
  dog:    { name: "痩せ犬", look: "骨の浮いた犬。片耳がない。", hp: 20, plan: (b, e) => cyc(e, [atk(3, 2), atk(3, 2), atk(7)]) },
  looter: { name: "盗人", look: "指という指に、指輪をはめている。", hp: 44, plan: (b, e) => b.turn >= 4 ? { k: "flee" } : cyc(e, [atk(8), { k: "steal", n: 15 }, atk(8)]) },
  vet:    { name: "老巡礼", look: "背が曲がっている。数珠の玉が足りない。", hp: 46, plan: (b, e) => cyc(e, [{ k: "buffAll", n: 2 }, atk(10), { k: "curse", n: 1 }]) },
  sniper: { name: "弓持ち", look: "粗い木の弓。矢羽根が黒い。", hp: 34, plan: (b, e) => cyc(e, [{ k: "aim" }, atk(20)]) },
  thrower:{ name: "油売り", look: "背負った樽から、油が滴っている。", hp: 38, plan: (b, e) => cyc(e, [{ k: "burn" }, atk(6, 2), atk(11)]) },
  brute:  { name: "荷運び", look: "大きな背負子を背負っている。", hp: 74, plan: (b, e) => cyc(e, [guardI(12), atk(17), atk(9, 1, { pierce: true })]) },
  smedic: { name: "縫い師", look: "指先が、黒い糸で汚れている。", hp: 36, plan: (b, e) => { const w = alive(b).filter(x => x !== e && x.hp < x.max); e.cyc++; return w.length && e.cyc % 2 === 0 ? { k: "healAlly", n: 14 } : atk(7); } },
  lookout:{ name: "鐘鳴らし", look: "首から、小さな鐘を提げている。", hp: 30, plan: (b, e) => cyc(e, [{ k: "apDown" }, atk(7), atk(7)]) },
  argus:  { name: "白鴉", look: "白い羽根を兜に挿した傭兵。", hp: 110, elite: true, plan: (b, e) => cyc(e, [atk(11), { k: "cap", n: 15 }, atk(6, 2), atk(16)]) },
  argusH: { name: "鉄の白鴉", look: "全身を鉄で覆っている。羽根は折れている。", hp: 120, elite: true, armor: 10, plan: (b, e) => cyc(e, [guardI(12), atk(18), { k: "curse", n: 2 }, atk(9, 2)]) },
  strak:  { name: "シオン", look: "柄の黒ずんだ箒を持っている。", hp: 185, boss: true, plan: (b, e) => cyc(e, [atk(8, 2), { k: "curse", n: 2 }, { k: "windup" }, atk(34), guardI(18), { k: "burn" }]) },
  zarev:  { name: "巡礼者の長", look: "誰よりも古い巡礼服を着ている。", hp: 180, boss: true, plan: (b, e) => {
    if (!e.rage && alive(b).length === 1 && b.enemies.length > 1) { e.rage = true; e.atkB += 5; return { k: "roar" }; }
    return cyc(e, [{ k: "buffAll", n: 2 }, atk(13), { k: "cap", n: 18 }, atk(8, 2)]); } },
  escort: { name: "付き人", look: "顔を布で覆っている。", hp: 30, plan: (b, e) => cyc(e, [atk(7), guardI(7), atk(9)]) },
};
const ENC = {
  early: [["strayW"], ["dog", "dog"], ["looter"], ["strayW", "dog"]],
  late:  [["strayS", "strayW"], ["vet", "strayW"], ["sniper", "strayW"], ["thrower", "dog"], ["brute"], ["smedic", "strayS"], ["lookout", "strayW", "dog"], ["dog", "dog", "dog"]],
  elite: [["argus"], ["argusH"], ["argus", "dog"]],
  boss:  [{ ids: ["strak", "escort"], name: "眠らぬシオン", map: "墓標の石段" }, { ids: ["zarev", "escort"], name: "最初の巡礼者", map: "巡礼者の野営地" }],
};

// ---------- 戦闘 ----------
const alive = b => b.enemies.filter(e => e.hp > 0);
const say = (b, t, cls = "") => b.log.push({ t, cls });
let UID = 1;
const mkCard = (id, up) => ({ uid: UID++, id, up: up ? 1 : 0 });
const defOf = c => (c.def = CARDS[c.id], c);
function newBattle(run, ids, kind) {
  const h = run.hero, cnt = {}, seen = {};
  for (const id of ids) cnt[EN[id].name] = (cnt[EN[id].name] || 0) + 1;
  const enemies = ids.map((id, i) => { const d = EN[id], n = d.name; seen[n] = (seen[n] || 0) + 1;
    return { id: "e" + i, key: id, name: n + (cnt[n] > 1 ? "ABCD"[seen[n] - 1] : ""), look: d.look, hp: Math.round(d.hp * HP_M), max: Math.round(d.hp * HP_M), cyc: 0, block: Math.round((d.armor || 0) * HP_M), atkB: 0, bleed: 0, mark: 0, boss: !!d.boss, elite: !!d.elite }; });
  const b = { kind, seed: (rnd(run) * 1e9) | 0, turn: 0, enemies, log: [], intents: [], block: 0, ap: 0, hero: h,
    draw: [], hand: [], discard: [], exhausted: [], result: null, nextAp: 0, nextBlock: 0, thorns: 0, power: 0, played: 0, attacked: 0, bellsN: 0, onKill: 0, bleedUp: 0, ashFire: 0, gold: 0 };
  b.draw = shuffle(b, h.deck.map(c => ({ uid: UID++, id: c.id, up: c.up })));
  for (const e of enemies) { say(b, `${e.name} が現れた。`, "head2"); say(b, `  ${e.look}`, "dim"); }
  if (has(h, "eye")) for (const e of enemies) e.mark = Math.max(e.mark, 1);
  startTurn(b);
  return b;
}
function draw(b, n) {
  for (let i = 0; i < n; i++) {
    if (!b.draw.length) { if (!b.discard.length) return; b.draw = shuffle(b, b.discard); b.discard = []; say(b, "捨て札を混ぜて山札に戻した", "dim"); }
    if (b.hand.length >= 10) return;
    b.hand.push(b.draw.pop());
  }
}
function startTurn(b) {
  const h = b.hero;
  b.turn++; b.played = 0; b.attacked = 0; b.thorns = 0; b.bellsN = 0;
  b.block = (has(h, "wedge") ? Math.floor(b.block / 2) : 0) + b.nextBlock + (has(h, "gaunt") ? 3 : 0); b.nextBlock = 0;
  b.ap = 3 + b.nextAp + (b.turn === 1 && has(h, "shoes") ? 1 : 0); b.nextAp = 0;
  for (const e of b.enemies) { e.capN = 0; }
  b.intents = [];
  for (const e of alive(b)) { const a = EN[e.key].plan(b, e); a.e = e.id; b.intents.push(a); if (a.k === "cap") e.capN = a.n; }
  draw(b, 5 + (b.turn === 1 && has(h, "lamp") ? 2 : 0));
  say(b, `${b.turn}ターン目`, "turn");
}
const canPlay = (b, i) => { const c = defOf(b.hand[i]); return c && c.def.type !== "curse" && cardCost(c) <= b.ap && !b.result; };
function play(b, i, targetId) {
  if (!canPlay(b, i)) return false;
  const c = b.hand[i], d = c.def, h = b.hero;
  let t = null;
  if (d.tgt === "enemy") t = b.enemies.find(e => e.id === targetId && e.hp > 0) || alive(b)[0];
  b.ap -= cardCost(c); b.hand.splice(i, 1);
  say(b, `${cardName(c)}`, "skill");
  b.cur = c;
  d.play(b, c, t, null);
  b.cur = null; b.played++;
  if (d.type === "atk") b.attacked++;
  const kw = d.kw || [];
  if (kw.includes("exhaust")) exhaust(b, c); else b.discard.push(stripCard(c));
  if (cardCost(c) === 0 && has(h, "bells") && b.bellsN < 2) { b.bellsN++; draw(b, 1); }
  checkEnd(b);
  return true;
}
const stripCard = c => ({ uid: c.uid, id: c.id, up: c.up });
function exhaust(b, c) {
  b.exhausted.push(stripCard(c)); say(b, `${cardName(c)}は廃棄された`, "dim");
  if (b.ashFire) block(b, b.ashFire);
  if (has(b.hero, "altar")) for (const e of alive(b)) hit(b, e, 3, { raw: true });
}
// 与ダメ: (基本+研ぐ+研ぎ石) → 一番鶏・鉛の重り → 印(+50%) → 上限 → 敵の守り
function hit(b, e, base, o = {}) {
  if (!e || e.hp <= 0) return 0;
  const h = b.hero, c = b.cur;
  let d = base;
  if (!o.raw && c && c.def.type === "atk") {
    d += b.power + (has(h, "whet") ? 1 : 0);
    let m = 1;
    if (has(h, "cock") && b.attacked === 0) m += 0.5;
    if (has(h, "lead") && cardCost(c) >= 2) m += 0.3;
    d *= m;
    if (has(h, "rust") && b.rustDone !== b.turn) { b.rustDone = b.turn; bleed(b, e, 2); }
  }
  if (e.mark > 0) d *= 1.5;
  d = Math.max(0, Math.floor(d));
  if (e.capN && d > e.capN) { say(b, `${e.name} が受け流した(${d}→${e.capN})`, "dim"); d = e.capN; }
  let ab = 0; if (!o.pierce && e.block > 0) { ab = Math.min(e.block, d); e.block -= ab; d -= ab; }
  e.hp = Math.max(0, e.hp - d);
  say(b, `${e.name} に ${d}${ab ? `(守り-${ab})` : ""}`, "hit");
  if (e.hp <= 0) { say(b, `${e.name} を倒した`, "down"); if (b.onKill) { b.ap += b.onKill; draw(b, b.onKill); say(b, `首狩りの業: AP+${b.onKill}・${b.onKill}枚引く`, "skill"); } }
  return d;
}
function bleed(b, e, n) { if (!e || e.hp <= 0) return; e.bleed = (e.bleed || 0) + n; say(b, `${e.name} の出血+${n}(${e.bleed})`, "skill"); }
function mark(b, e, n) { if (!e || e.hp <= 0) return; e.mark = Math.max(e.mark, n); say(b, `${e.name} に印(${n}ターン)`, "skill"); }
function block(b, n) { b.block += n; say(b, `守り+${n}`, "heal"); }
function heal(b, n) { const h = b.hero, x = Math.min(n, h.max - h.hp); h.hp += x; say(b, `HP+${x}`, "heal"); }
function hurt(b, n, who, pierce) {
  const h = b.hero; let d = n, ab = 0;
  if (!pierce) { ab = Math.min(b.block, d); b.block -= ab; d -= ab; }
  h.hp = Math.max(0, h.hp - d);
  say(b, `${who} → あなたに ${d}${ab ? `(守り-${ab})` : pierce ? "(守り無視)" : ""}`, "hurt");
}
function useItem(b, i) { const h = b.hero, k = h.items[i]; if (!k || b.result) return false; h.items.splice(i, 1); say(b, `${ITEMS[k].name}を使った`, "skill"); b.cur = null; ITEMS[k].use(b); checkEnd(b); return true; }
function endTurn(b) {
  if (b.result) return;
  // 手札: 保持・溜めは残る(溜めは強くなる)。灰は消える。ほかは捨て札へ
  const keep = [];
  for (const c of b.hand) { defOf(c); const kw = c.def.kw || [];
    if (c.id === "ash") { b.exhausted.push(stripCard(c)); continue; }
    if (kw.includes("charge")) { c.charge = (c.charge || 0) + V(c, 1); keep.push(c); continue; }
    if (kw.includes("retain")) { keep.push(c); continue; }
    b.discard.push(stripCard(c)); }
  b.hand = keep;
  for (const a of b.intents) {
    const e = b.enemies.find(x => x.id === a.e); if (!e || e.hp <= 0 || b.result) continue;
    doIntent(b, e, a);
    if (b.hero.hp <= 0) { b.result = "lose"; say(b, "あなたは倒れた", "down"); return; }
  }
  for (const e of alive(b)) {
    if (e.bleed > 0) { const d = e.bleed + b.bleedUp + (has(b.hero, "cloth") ? 2 : 0); e.hp = Math.max(0, e.hp - d); say(b, `${e.name} の出血 ${d}`, "hit"); e.bleed--; if (e.hp <= 0) say(b, `${e.name} を倒した`, "down"); }
    if (e.mark > 0) e.mark--;
  }
  checkEnd(b);
  if (!b.result) startTurn(b);
}
function doIntent(b, e, a) {
  e.block = 0;
  if (a.k === "atk") { for (let i = 0; i < a.hits && b.hero.hp > 0; i++) { hurt(b, a.n + e.atkB, e.name, a.pierce); if (b.thorns) hit(b, e, b.thorns, { raw: true }); if (e.hp <= 0) break; } return; }
  if (a.k === "guard") { e.block += a.n; say(b, `${e.name} は身構えた(守り${a.n})`, "dim"); }
  else if (a.k === "buffAll") { for (const x of alive(b)) x.atkB += a.n; say(b, `${e.name} が祈った(全員の攻撃+${a.n})`, "warn"); }
  else if (a.k === "steal") { const g = Math.min(b.hero.gold, a.n); b.hero.gold -= g; say(b, `${e.name} に銀片を${g}盗まれた`, "warn"); }
  else if (a.k === "flee") { e.hp = 0; e.fled = true; say(b, `${e.name} は逃げた`, "dim"); }
  else if (a.k === "healAlly") { const w = alive(b).filter(x => x !== e).sort((x, y) => x.hp / x.max - y.hp / y.max)[0]; if (w) { const n = Math.min(a.n, w.max - w.hp); w.hp += n; say(b, `${e.name} が ${w.name} を縫った(HP+${n})`, "warn"); } }
  else if (a.k === "curse") { for (let i = 0; i < (a.n || 1); i++) b.draw.splice(Math.floor(rnd(b) * (b.draw.length + 1)), 0, { uid: UID++, id: "ash", up: 0 }); say(b, `${e.name} が灰を撒いた(山札に灰${a.n || 1}枚)`, "warn"); }
  else if (a.k === "burn") { if (b.discard.length || b.draw.length) { const pile = b.draw.length ? b.draw : b.discard; const x = pile.splice(Math.floor(rnd(b) * pile.length), 1)[0]; b.exhausted.push(x); say(b, `${e.name} が${CARDS[x.id].name}を焼いた(この戦闘から消えた)`, "warn"); } }
  else if (a.k === "apDown") { b.nextAp -= 1; say(b, `${e.name} が鐘を鳴らした(次のターンAP-1)`, "warn"); }
  else if (a.k === "aim") say(b, `${e.name} が弓を引き絞っている`, "dim");
  else if (a.k === "windup") say(b, `${e.name} が箒を振りかぶった`, "warn");
  else if (a.k === "roar") say(b, `${e.name} が吼えた(攻撃+5)`, "warn");
}
function intentText(b, a) {
  const e = b.enemies.find(x => x.id === a.e);
  switch (a.k) {
    case "atk": return (a.hits > 1 ? `攻撃 ${a.n + e.atkB}×${a.hits}` : `攻撃 ${a.n + e.atkB}`) + (a.pierce ? "(守り無視)" : "");
    case "guard": return `守り ${a.n}`;
    case "buffAll": return `祈る(全員の攻撃+${a.n})`;
    case "steal": return "懐を狙っている";
    case "flee": return "逃げる";
    case "healAlly": return "仲間を縫う";
    case "curse": return `灰を撒く(山札に灰${a.n || 1}枚)`;
    case "burn": return "カードを1枚焼く";
    case "apDown": return "鐘を鳴らす(次のターンAP-1)";
    case "cap": return `受け流す(1回${a.n}まで)`;
    case "aim": return "弓を引き絞る";
    case "windup": return "箒を振りかぶる";
    case "roar": return "吼える";
  }
  return a.k;
}
function checkEnd(b) { if (!b.result && !alive(b).length) { b.result = "win"; say(b, "勝った", "head2"); } }

// ---------- ラン ----------
const STEPS = 9;
const NODE_NAME = { battle: "戦闘", elite: "強敵", rest: "焚き火", trader: "行商人", boss: "ボス" };
function newRun(seed) {
  const run = { v: 1, seed: seed >>> 0 || 1, step: 0, phase: "map", hero: null, nodes: [], battle: null, reward: null, boss: null, shop: null, stats: { battles: 0, elites: 0 }, removeN: 0 };
  run.hero = { hp: 80, max: 80, deck: START_DECK.map(id => ({ id, up: 0 })), relics: [], items: ["herb"], gold: 70 };
  run.boss = pick(run, ENC.boss);
  run.nodes = genNodes(run);
  return run;
}
function genNodes(run) {
  const s = run.step + 1;
  if (s >= STEPS) return [{ t: "boss" }];
  if (s === STEPS - 1) return [{ t: "rest" }, { t: "trader" }];
  if (s === 1) return [{ t: "battle" }, { t: "battle" }];
  const w = s <= 2 ? { battle: 6, trader: 1 } : { battle: 5, elite: 2, rest: 2, trader: 2 }, out = [];
  for (let k = 0; k < 3; k++) {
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
  if (n.t === "trader") { run.phase = "trader"; run.shop = mkShop(run); }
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
  const rw = { gold: g, cards: cardOffer(run, b.kind === "elite"), relics: null };
  if (b.kind === "elite") { run.stats.elites++; rw.relics = relicOffer(run, 2); }
  if (rnd(run) < 0.3 && h.items.length < ITEM_CAP) { const it = pick(run, Object.keys(ITEMS)); h.items.push(it); rw.item = it; }
  run.reward = rw; run.phase = "reward";
}
function cardOffer(run, better) {
  const out = [], w = better ? { c: 45, u: 40, r: 15 } : { c: 63, u: 32, r: 5 };
  for (let k = 0; k < 20 && out.length < 3; k++) {
    let x = rnd(run) * 100, t = "c"; for (const [kk, vv] of Object.entries(w)) { x -= vv; if (x < 0) { t = kk; break; } }
    const c = POOL(t).filter(id => !out.includes(id)); if (c.length) out.push(pick(run, c));
  }
  return out;
}
function relicOffer(run, n) {
  const h = run.hero, pool = Object.keys(RELICS).filter(r => !h.relics.includes(r)), w = { c: 50, u: 35, r: 15 }, out = [];
  for (let k = 0; k < 20 && out.length < n; k++) {
    let x = rnd(run) * 100, t = "c"; for (const [kk, vv] of Object.entries(w)) { x -= vv; if (x < 0) { t = kk; break; } }
    const c = pool.filter(r => RELICS[r].tier === t && !out.includes(r)); if (c.length) out.push(pick(run, c));
  }
  return out;
}
function addCard(run, id) { run.hero.deck.push({ id, up: 0 }); }
function finishReward(run) { run.reward = null; run.phase = "map"; run.nodes = genNodes(run); }
function restHeal(run) { const h = run.hero, n = Math.ceil(h.max * 0.3); h.hp = Math.min(h.max, h.hp + n); finishReward(run); return n; }
function upgrade(run, i) { const c = run.hero.deck[i]; if (!c || c.up) return false; c.up = 1; return true; }
const removePrice = run => 60 + 25 * run.removeN;
function mkShop(run) {
  const g = [];
  for (const id of cardOffer(run, false)) g.push({ k: "card", id, price: CARDS[id].r === "r" ? 120 : CARDS[id].r === "u" ? 75 : 50 });
  const r = relicOffer(run, 1)[0]; if (r) g.push({ k: "relic", id: r, price: RELICS[r].tier === "r" ? 150 : RELICS[r].tier === "u" ? 120 : 95 });
  for (const it of shuffle(run, Object.keys(ITEMS)).slice(0, 2)) g.push({ k: "item", id: it, price: ITEMS[it].price });
  g.push({ k: "remove" });
  return { goods: g };
}
function buy(run, i, removeIdx) {
  const h = run.hero, g = run.shop.goods[i]; if (!g || g.sold) return false;
  const price = g.k === "remove" ? removePrice(run) : g.price;
  if (h.gold < price) return false;
  if (g.k === "item" && h.items.length >= ITEM_CAP) return false;
  if (g.k === "remove") { if (removeIdx == null || !h.deck[removeIdx] || h.deck.length <= 5) return false; h.deck.splice(removeIdx, 1); run.removeN++; }
  else if (g.k === "card") addCard(run, g.id);
  else if (g.k === "relic") h.relics.push(g.id);
  else if (g.k === "item") h.items.push(g.id);
  h.gold -= price; g.sold = true; return true;
}
// 画面用: 山札の中身(保存データのカードにも説明を付ける)
const cardInfo = c => { const x = defOf({ ...c }); return { name: cardName(x), cost: cardCost(x), desc: x.def.d(x), short: SHORT[x.id](x), type: x.def.type, r: x.def.r }; };

G.CARD = { CARDS, RELICS, ITEMS, ITEM_CAP, EN, ENC, STEPS, NODE_NAME, START_DECK, POOL,
  newRun, genNodes, choose, endBattle, cardOffer, relicOffer, addCard, finishReward, restHeal, upgrade, mkShop, buy, removePrice,
  newBattle, startTurn, canPlay, play, endTurn, useItem, intentText, alive, cardInfo, cardCost, defOf, rnd, V };
})(typeof module !== "undefined" ? module.exports : (globalThis));
