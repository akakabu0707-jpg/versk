// THRONELESS 改修版 試作(第一層のみ)
// 本編からの変更点(たたき台「THRONELESS 戦闘改修 たたき台」):
//   ・3人はロール固定(アタッカー・サポーター・タンク)。キャラ選びはなく、道中で技を拾って育てる
//   ・守りは量で受ける。守りを超えた分だけHPが減る。守りはターンの始めに消える
//   ・回復は戦闘の合間が中心。倒れた味方は戦闘が終わるとHP1で起きる
//   ・返しは受け止めた量に比例。印は溜めて割る。出血は重ねるほど1回の量が増える
// 流れは本編と同じ: 毎ターンAP+3(上限9・持ち越し)。全員の行動を決めてから、先制→速度の順に解決。敵の行動は予告される
(function (G) {
"use strict";
// ---------- 乱数 ----------
function rnd(o) { let s = (o.seed >>> 0) || 1; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; o.seed = s; return s / 4294967296; }
const pick = (o, a) => a[Math.floor(rnd(o) * a.length)];
const shuffle = (o, a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(o) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const R5 = x => Math.max(0, Math.round(x));

// ---------- 3人 ----------
const ROLES = {
  A: { name: "アタッカー", short: "攻", hp: 100, atk: 22, spd: 10, guard: 20, start: ["smash"] },
  S: { name: "サポーター", short: "支", hp: 85, atk: 18, spd: 13, guard: 20, start: ["lend"] },
  T: { name: "タンク", short: "盾", hp: 135, atk: 20, spd: 6, guard: 28, start: ["cover"] },
};
const ROLE_KEYS = ["A", "S", "T"];
const SKILL_CAP = 4; // 1人が覚えていられる技の数

// ---------- 技 ----------
// role: 覚えられるロール / cost: AP / tgt: enemy|ally|other|self|all|down / pri: 1=先制 / r: c=コモン u=アンコモン r=レア
// v(up) で数値。d(s, u) は説明文(全文)、s(s, u) は短い説明(手札・メニュー用)
const UP = (s, a, b) => s.up ? b : a;
const SK = {
  // ---- アタッカー ----
  smash:    { role: "A", name: "強打", r: "s", cost: 1, tgt: "enemy", v: s => UP(s, 1.7, 2.1), d: (s, u) => `敵単体に${dmgOf(u, s, 0)}` , use: (b, u, t, s) => hitSkill(b, u, t, s, 0) },
  behead:   { role: "A", name: "首を刈る", r: "u", cost: 2, tgt: "enemy", v: s => UP(s, 1.5, 1.9), d: (s, u) => `敵単体に${dmgOf(u, s, 0)}。HPが半分以下なら3倍`,
    use: (b, u, t, s) => hitSkill(b, u, t, s, 0, t.hp <= t.max / 2 ? 3 : 1) },
  sweep:    { role: "A", name: "薙ぎ払い", r: "c", cost: 2, tgt: "all", v: s => UP(s, 0.9, 1.2), d: (s, u) => `敵全体に${dmgOf(u, s, 0)}`, use: (b, u, t, s) => { for (const e of alive(b.enemies)) hitSkill(b, u, e, s, 0); } },
  flurry:   { role: "A", name: "連撃", r: "c", cost: 2, tgt: "enemy", v: s => 0.6, n: s => UP(s, 3, 4), d: (s, u) => `敵単体に${dmgOf(u, s, 0)}を${SK.flurry.n(s)}回`,
    use: (b, u, t, s) => { for (let i = 0; i < SK.flurry.n(s) && t.hp > 0; i++) hitSkill(b, u, t, s, 0); } },
  saw:      { role: "A", name: "鋸刃", r: "c", cost: 1, tgt: "enemy", v: s => 0.7, bl: s => UP(s, 8, 11), d: (s, u) => `敵単体に${dmgOf(u, s, 0)}、出血+${SK.saw.bl(s)}`,
    use: (b, u, t, s) => { hitSkill(b, u, t, s, 0); bleed(b, t, SK.saw.bl(s)); } },
  gouge:    { role: "A", name: "傷えぐり", r: "u", cost: 2, tgt: "enemy", v: s => UP(s, 0.8, 1.2), d: (s, u) => `敵単体に${dmgOf(u, s, 0)}。続けて、残りの出血をすべて今与える`,
    use: (b, u, t, s) => { hitSkill(b, u, t, s, 0); if (t.hp > 0 && t.bleed > 0) { const n = t.bleed, x = bleedTotal(b, n); t.bleed = 0; say(b, `${t.name} の傷をえぐった`, "skill"); dmgRaw(b, t, x, "出血"); } } },
  brace:    { role: "A", name: "力を溜める", r: "c", cost: 1, costU: 0, tgt: "self", pri: 1, d: () => "次のターン、このキャラの与ダメージ2倍",
    use: (b, u) => { u.braceNext = true; say(b, `${u.name} は力を溜めた`, "skill"); } },
  reckless: { role: "A", name: "捨て身", r: "u", cost: 1, tgt: "enemy", v: s => UP(s, 3.0, 3.8), d: (s, u) => `敵単体に${dmgOf(u, s, 0)}。自分のHP-15`,
    use: (b, u, t, s) => { hitSkill(b, u, t, s, 0); selfHurt(b, u, 15); } },
  oath:     { role: "A", name: "血の誓い", r: "u", cost: 0, tgt: "self", pri: 1, ap: s => UP(s, 3, 4), d: s => `自分のHP-12。次のターンAP+${SK.oath.ap(s)}`,
    use: (b, u, t, s) => { selfHurt(b, u, 12); b.apNext += SK.oath.ap(s); say(b, `次のターンAP+${SK.oath.ap(s)}`, "skill"); } },
  vanguard: { role: "A", name: "先駆け", r: "c", cost: 1, tgt: "enemy", pri: 1, v: s => UP(s, 1.3, 1.7), d: (s, u) => `先制。敵単体に${dmgOf(u, s, 0)}`, use: (b, u, t, s) => hitSkill(b, u, t, s, 0) },
  huntMark: { role: "A", name: "狩りの印", r: "c", cost: 1, tgt: "enemy", v: s => UP(s, 0.6, 0.9), d: (s, u) => `敵単体に${dmgOf(u, s, 0)}。続けて印を付ける`,
    use: (b, u, t, s) => { hitSkill(b, u, t, s, 0); if (t.hp > 0) mark(b, t, 1); } },
  executioner: { role: "A", name: "処刑", r: "r", cost: 3, costU: 2, tgt: "enemy", v: s => 2.4, d: (s, u) => `敵単体に${dmgOf(u, s, 0)}。印のある敵なら、印をその場で割る`,
    use: (b, u, t, s) => { hitSkill(b, u, t, s, 0); if (t.hp > 0 && t.mark) burst(b, t); } },
  // ---- サポーター ----
  lend:     { role: "S", name: "盾を貸す", r: "s", cost: 1, tgt: "ally", pri: 1, g: s => UP(s, 22, 32), d: s => `先制。味方単体に守り+${SK.lend.g(s)}`, use: (b, u, t, s) => addBlock(b, t, SK.lend.g(s)) },
  order:    { role: "S", name: "号令", r: "c", cost: 2, costU: 1, tgt: "self", d: () => "次のターンAP+3", use: b => { b.apNext += 3; say(b, "次のターンAP+3", "skill"); } },
  inspire:  { role: "S", name: "鼓舞", r: "c", cost: 1, tgt: "other", pri: 1, m: s => UP(s, 60, 100), d: s => `先制。このターン、味方単体の与ダメージ+${SK.inspire.m(s)}%`,
    use: (b, u, t, s) => { t.mult = (t.mult || 1) * (1 + SK.inspire.m(s) / 100); say(b, `${t.name} の与ダメージ+${SK.inspire.m(s)}%`, "skill"); } },
  wardAll:  { role: "S", name: "守りの祈り", r: "c", cost: 2, tgt: "self", pri: 1, g: s => UP(s, 12, 18), d: s => `先制。味方全員に守り+${SK.wardAll.g(s)}`, use: (b, u, t, s) => { for (const a of alive(b.party)) addBlock(b, a, SK.wardAll.g(s)); } },
  suture:   { role: "S", name: "縫合", r: "u", cost: 2, tgt: "ally", h: s => UP(s, 25, 40), lim: 2, d: s => `味方単体のHP+${SK.suture.h(s)}、出血を止める。1戦闘に2回まで`,
    use: (b, u, t, s) => { t.bleed = 0; heal(b, t, SK.suture.h(s)); } },
  markS:    { role: "S", name: "印付け", r: "c", cost: 1, tgt: "enemy", d: s => `敵単体に印を付ける${s.up ? "。割れたときの量2倍" : ""}`, use: (b, u, t, s) => mark(b, t, s.up ? 2 : 1) },
  blind:    { role: "S", name: "目潰し", r: "c", cost: 1, tgt: "enemy", pri: 1, d: s => `先制。このターン${s.up ? "と次のターン" : ""}、敵単体の与ダメージ半分`,
    use: (b, u, t, s) => { t.blind = s.up ? 2 : 1; say(b, `${t.name} の目を潰した`, "skill"); } },
  poison:   { role: "S", name: "毒塗り", r: "c", cost: 1, tgt: "self", pri: 1, bl: s => UP(s, 4, 6), d: s => `先制。このターン、味方の攻撃が当たるたびに出血+${SK.poison.bl(s)}`,
    use: (b, u, t, s) => { b.poison = (b.poison || 0) + SK.poison.bl(s); say(b, "刃に毒を塗った", "skill"); } },
  trip:     { role: "S", name: "足払い", r: "c", cost: 1, tgt: "enemy", pri: 1, n: s => UP(s, 2, 3), d: s => `先制。敵単体を骨折させる(${SK.trip.n(s)}ターン、最後に動く)`,
    use: (b, u, t, s) => { t.fract = Math.max(t.fract || 0, SK.trip.n(s)); say(b, `${t.name} は骨折した(${t.fract}ターン)`, "skill"); } },
  rally:    { role: "S", name: "気付け", r: "u", cost: 1, tgt: "down", h: s => UP(s, 30, 50), lim: 1, d: s => `倒れた味方をHP${SK.rally.h(s)}で起こす。1戦闘に1回`,
    use: (b, u, t, s) => { t.hp = Math.min(t.max, SK.rally.h(s)); say(b, `${t.name} が起き上がった(HP${t.hp})`, "heal"); } },
  deepMark: { role: "S", name: "深い印", r: "r", cost: 2, costU: 1, tgt: "all", d: () => "敵全員に印を付ける", use: b => { for (const e of alive(b.enemies)) mark(b, e, 1); } },
  // ---- タンク ----
  cover:    { role: "T", name: "庇う", r: "s", cost: 1, costU: 0, tgt: "other", pri: 1, g: s => UP(s, 28, 36), d: s => `先制。指定した味方への単体攻撃を肩代わりし、守り+${SK.cover.g(s)}`,
    use: (b, u, t, s) => { t.coverBy = u.id; addBlock(b, u, SK.cover.g(s)); say(b, `${u.name} は${t.name}の前に立った`, "skill"); } },
  taunt:    { role: "T", name: "名乗り", r: "c", cost: 1, tgt: "self", pri: 1, g: s => UP(s, 10, 16), d: s => `先制。敵の単体攻撃をすべて自分に向けさせ、守り+${SK.taunt.g(s)}`,
    use: (b, u, t, s) => { b.tauntBy = u.id; addBlock(b, u, SK.taunt.g(s)); say(b, `${u.name} が名乗りを上げた`, "skill"); } },
  bigShield:{ role: "T", name: "大盾", r: "u", cost: 3, costU: 2, tgt: "self", pri: 1, d: () => "先制。このターン、味方全員への攻撃を肩代わりし、守り+30",
    use: (b, u) => { b.shieldBy = u.id; addBlock(b, u, 30); say(b, `${u.name} は大盾を構えた`, "skill"); } },
  riposte:  { role: "T", name: "返し刃", r: "c", cost: 2, costU: 1, tgt: "self", pri: 1, g: s => UP(s, 20, 26), d: s => `先制。守り+${SK.riposte.g(s)}。このターン、敵の単体攻撃をすべて自分に向けさせ、守りで受け止めた量を攻撃者に返す`,
    use: (b, u, t, s) => { u.riposte = true; b.tauntBy = u.id; addBlock(b, u, SK.riposte.g(s)); } },
  ironWall: { role: "T", name: "鉄壁", r: "c", cost: 2, tgt: "self", pri: 1, g: s => UP(s, 40, 55), d: s => `先制。守り+${SK.ironWall.g(s)}`, use: (b, u, t, s) => addBlock(b, u, SK.ironWall.g(s)) },
  bash:     { role: "T", name: "盾打ち", r: "c", cost: 1, tgt: "enemy", m: s => UP(s, 1, 1.5), d: s => `敵単体に、このターン張った守りの合計${s.up ? "の1.5倍" : ""}と同じだけのダメージ`,
    use: (b, u, t, s) => { dealDmg(b, u, t, R5((u.gained || 0) * SK.bash.m(s)), { skill: true }); } },
  grudge:   { role: "T", name: "意趣返し", r: "u", cost: 1, tgt: "self", pri: 1, g: s => 12, m: s => UP(s, 1, 1.5), d: s => `先制。守り+12。このターン受けた攻撃の合計${s.up ? "の1.5倍" : ""}を、次のターン最初の攻撃に上乗せ`,
    use: (b, u, t, s) => { u.grudgeOn = SK.grudge.m(s); addBlock(b, u, 12); } },
  stand:    { role: "T", name: "踏みとどまる", r: "c", cost: 1, tgt: "self", pri: 1, g: s => UP(s, 20, 28), d: s => `先制。守り+${SK.stand.g(s)}。次のターンも守り+${SK.stand.g(s)}から始まる`,
    use: (b, u, t, s) => { addBlock(b, u, SK.stand.g(s)); u.blockNext += SK.stand.g(s); } },
  bulwark:  { role: "T", name: "不動", r: "r", cost: 2, tgt: "self", pri: 1, d: s => `先制。守り+25。このターン、守りで受け止めるたびに、その量の${s.up ? "全部" : "半分"}を次のターンに持ち越す`,
    use: (b, u, t, s) => { addBlock(b, u, 25); u.keep = s.up ? 1 : 0.5; } },
};
for (const k in SK) SK[k].id = k;
const skCost = s => SK[s.id].costU != null && s.up ? SK[s.id].costU : SK[s.id].cost;
const skName = s => SK[s.id].name + (s.up ? "+" : "");
const skDesc = (s, u) => SK[s.id].d(s, u);
const ROLE_POOL = r => Object.keys(SK).filter(k => SK[k].role === r && SK[k].r !== "s");

// ---------- 印・出血 ----------
const MARK_CAP = 0.25, MARK_BURST = 1.5, MARK_T = 3; // 印: 最大HPの2割溜まると割れ、その1.5倍
function mark(b, e, mult) {
  if (!e || e.hp <= 0) return;
  const cap = R5(e.max * MARK_CAP * (rel(b, "mirror") ? 0.8 : 1));
  e.mark = { acc: e.mark ? e.mark.acc : 0, cap, t: MARK_T, m: Math.max(mult || 1, e.mark ? e.mark.m : 1) };
  say(b, `${e.name} に印(0/${cap})`, "skill");
}
function burst(b, e) {
  const mk = e.mark; if (!mk) return;
  e.mark = null;
  const x = R5(mk.cap * MARK_BURST * mk.m * (rel(b, "mirror") ? 1.5 : 1));
  say(b, `${e.name} の印が割れた`, "big");
  dmgRaw(b, e, x, "印");
}
const bleedTotal = (b, n) => { let s = 0; for (let i = n; i > 0; i--) s += tickOf(b, i); return s; };
const tickOf = (b, n) => R5(n * (rel(b, "cloth") ? 1.5 : 1));
function bleed(b, e, n) { if (!e || e.hp <= 0) return; e.bleed = (e.bleed || 0) + n; say(b, `${e.name} の出血+${n}(${e.bleed})`, "skill"); }

// ---------- 敵 ----------
// plan(b, e, t) は予告を返す。t は狙いの候補(aim で決まる)。予告は {k, t?, n?, hits?} で、表示も解決もこの形を使う
// k: atk(単体) / all(全体) / prep(溜め: 次のターンの大技の予告) / guard(守り) / heal / buff / call / steal / flee / guardOf
const EN = {
  strayW: { name: "巡礼者", look: "擦り切れた巡礼服。杖の先が錆びている。", hp: 80, spd: 10, atk: 14, plan: (b, e, t) => ({ k: "atk", t, n: e.atk }) },
  strayS: { name: "巡礼者", look: "擦り切れた巡礼服。杖の先が錆びている。", hp: 120, spd: 10, atk: 18, plan: (b, e, t) => ({ k: "atk", t, n: e.atk }) },
  dog:    { name: "痩せ犬", look: "骨の浮いた犬。片耳がない。", hp: 45, spd: 16, atk: 8, aim: "lowhp", plan: (b, e, t) => ({ k: "atk", t, n: e.atk, hits: 2, bleed: 2 }) },
  looter: { name: "盗人", look: "指という指に、指輪をはめている。", hp: 70, spd: 13, atk: 10, plan: (b, e, t) => e.stole ? { k: "flee" } : rnd(b) < 0.6 ? { k: "steal" } : { k: "atk", t, n: e.atk } },
  sniper: { name: "弓持ち", look: "粗い木の弓。矢羽根が黒い。", hp: 70, spd: 7, atk: 14, plan: (b, e, t) => {
    if (e.aimT && unit(b, e.aimT) && unit(b, e.aimT).hp > 0) { const x = unit(b, e.aimT); e.aimT = null; return { k: "atk", t: x, n: 46, big: true }; }
    e.aimT = t.id; return { k: "aim", t }; } },
  thrower:{ name: "油売り", look: "背負った樽から、油が滴っている。", hp: 70, spd: 8, atk: 12, plan: (b, e, t) => {
    if (e.prep) { e.prep = false; return { k: "all", n: 18, big: true, what: "火炎瓶" }; }
    if (rnd(b) < 0.45) { e.prep = true; return { k: "prep", what: "火炎瓶に火を点ける" }; }
    return { k: "atk", t, n: e.atk }; } },
  brute:  { name: "荷運び", look: "大きな背負子を背負っている。", hp: 150, spd: 6, atk: 13, plan: (b, e, t) => alive(b.enemies).length > 1 && rnd(b) < 0.5 ? { k: "guardOf" } : { k: "atk", t, n: e.atk } },
  smedic: { name: "縫い師", look: "指先が、黒い糸で汚れている。", hp: 75, spd: 10, atk: 11, plan: (b, e, t) => {
    const w = alive(b.enemies).filter(x => x !== e && x.hp < x.max * 0.6).sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
    return w && rnd(b) < 0.75 ? { k: "heal", t: w, n: 30 } : { k: "atk", t, n: e.atk }; } },
  lookout:{ name: "鐘鳴らし", look: "首から、小さな鐘を提げている。", hp: 60, spd: 12, atk: 10, plan: (b, e, t) => { e.cyc = (e.cyc || 0) + 1; return e.cyc === 2 ? { k: "call", what: "strayW" } : { k: "atk", t, n: e.atk }; } },
  vet:    { name: "老巡礼", look: "背が曲がっている。数珠の玉が足りない。", hp: 120, spd: 11, atk: 16, plan: (b, e, t) => alive(b.enemies).length > 1 && rnd(b) < 0.4 ? { k: "buff", n: 4 } : { k: "atk", t, n: e.atk } },
  argus:  { name: "白鴉", look: "白い羽根を兜に挿した傭兵。", hp: 105, spd: 12, atk: 17, aim: "lowhp", plan: (b, e, t) => {
    if (e.prep) { e.prep = false; return { k: "all", n: 22, big: true, what: "炸裂壺" }; }
    const r = rnd(b);
    if (r < 0.2) { e.prep = true; return { k: "prep", what: "炸裂壺の封を切る" }; }
    if (r < 0.35) return { k: "guard", n: 30 };
    return { k: "atk", t, n: e.atk }; } },
  argusH: { name: "鉄の白鴉", look: "全身を鉄で覆っている。羽根は折れている。", hp: 200, armor: 90, spd: 9, atk: 23, aim: "lowhp", plan: (b, e, t) => {
    if (e.prep) { e.prep = false; return { k: "all", n: 26, big: true, what: "炸裂壺" }; }
    if (rnd(b) < 0.25) { e.prep = true; return { k: "prep", what: "炸裂壺の封を切る" }; }
    return { k: "atk", t, n: e.atk }; } },
  escort: { name: "付き人", look: "顔を布で覆っている。", hp: 80, spd: 11, atk: 15, plan: (b, e, t) => ({ k: "atk", t, n: e.atk }) },
  // ---- ボス ----
  zarev:  { name: "巡礼者の長", title: "最初の巡礼者", look: "誰よりも古い巡礼服を着ている。", boss: true, hp: 260, spd: 8, atk: 22, aim: "attacker", plan: (b, e, t) => {
    e.cyc = (e.cyc || 0) + 1; const c = e.cyc % 3;
    if (c === 2) { e.aimT = t.id; return { k: "aim", t }; }
    if (c === 0) { const x = unit(b, e.aimT); return { k: "atk", t: x && x.hp > 0 ? x : t, n: 52, big: true }; }
    if (e.hp < e.max / 2) return { k: "atk2", n: e.atk };
    return { k: "atk", t, n: e.atk }; },
    endTurn: (b, e) => { // 付き人がいなくなると、2ターン後に呼ぶ(2回まで)
      if (alive(b.enemies).some(x => x.key === "escort")) { e.callT = 0; return; }
      if ((e.callN || 0) >= 2) return;
      e.callT = (e.callT || 0) + 1;
      if (e.callT === 1) say(b, `${e.name} が付き人を呼んだ`, "warn");
      if (e.callT >= 3) { e.callT = 0; e.callN = (e.callN || 0) + 1; spawn(b, "escort", `付き人${"一二"[e.callN - 1]}`); say(b, "付き人が駆けつけた", "warn"); }
    } },
  strak:  { name: "シオン", title: "眠らぬシオン", look: "柄の黒ずんだ箒を持っている。", boss: true, hp: 280, spd: 10, atk: 22, aim: "attacker", plan: (b, e, t) => {
    e.cyc = (e.cyc || 0) + 1; const c = e.cyc % 3;
    if (c === 2) { e.aimT = t.id; return { k: "aim", t, what: "箒を振りかぶる" }; }
    if (c === 0) { const x = unit(b, e.aimT); return { k: "atk", t: x && x.hp > 0 ? x : t, n: 60, big: true, stun: true, what: "箒" }; }
    return { k: "atk", t, n: e.atk }; } },
  borov:  { name: "ヘイム", title: "留守居のヘイム", look: "門の上に、大弩を据えて座っている。", boss: true, hp: 300, spd: 6, atk: 20, plan: (b, e, t) => {
    e.cyc = (e.cyc || 0) + 1;
    return e.cyc % 2 === 0 ? { k: "all", n: 15, hits: 2, big: true, what: "大弩の連射" } : { k: "atk", t, n: e.atk }; } },
};
const ENC = {
  early: [["strayW"], ["strayW", "strayW"], ["strayS"], ["dog", "dog"], ["looter", "strayW"], ["strayW", "dog"]],
  late:  [["strayS", "strayW"], ["vet", "strayS"], ["sniper", "strayW"], ["thrower", "strayW"], ["brute", "strayW"], ["smedic", "strayS"], ["lookout", "strayW", "dog"], ["strayW", "strayW", "strayW"]],
  elite: [["argus", "argus"], ["argusH"], ["argus", "sniper"], ["brute", "argus"], ["argus", "smedic"]],
  boss:  [{ ids: ["zarev", "escort", "escort"], name: "最初の巡礼者", map: "巡礼者の野営地" },
          { ids: ["strak", "escort", "escort"], name: "眠らぬシオン", map: "墓標の石段" },
          { ids: ["borov", "escort", "sniper"], name: "留守居のヘイム", map: "崩れ門" }],
};

// ---------- レリック ----------
const RELICS = {
  gaunt:  { name: "古い籠手", tier: "c", t: "毎ターン、全員の守り+5から始まる" },
  wedge:  { name: "鉄の楔", tier: "u", t: "使わなかった守りの半分が、次のターンに残る" },
  whet:   { name: "研ぎ石", tier: "c", t: "通常攻撃のダメージ+6" },
  cloth:  { name: "血染めの布", tier: "u", t: "敵の出血ダメージ1.5倍" },
  eye:    { name: "狩人の目印", tier: "c", t: "戦闘開始時、HPが最も多い敵に印" },
  herb:   { name: "薬草袋", tier: "c", t: "戦闘に勝つと、全員のHPがさらに+8" },
  cock:   { name: "一番鶏", tier: "c", t: "1ターン目のAP+2" },
  lead:   { name: "鉛の重り", tier: "u", t: "2AP以上の技のダメージ+30%" },
  mirror: { name: "割れ鏡", tier: "r", t: "印が2割早く溜まり、割れたときの量1.5倍" },
  studs:  { name: "鋲打ちの盾", tier: "u", t: "ガードの守り1.5倍" },
  cup:    { name: "血の杯", tier: "u", t: "敵を倒した味方のHP+10" },
  form:   { name: "返しの型", tier: "r", t: "返し刃・盾打ちのダメージ1.5倍" },
  bell:   { name: "早鐘", tier: "r", t: "1ターン目は、味方全員が敵より先に動く" },
};
// ---------- 消耗品(行動を使わず、決めている途中に使う) ----------
const ITEMS = {
  herb:   { name: "薬草", price: 25, tgt: "ally", t: "味方単体のHP+30", use: (b, t) => heal(b, t, 30) },
  bomb:   { name: "火壺", price: 30, tgt: "none", t: "敵全体に20", use: b => { for (const e of alive(b.enemies)) dmgRaw(b, e, 20, "火壺"); } },
  salts:  { name: "気付けの塩", price: 30, tgt: "down", t: "倒れた味方をHP25で起こす", use: (b, t) => { t.hp = 25; say(b, `${t.name} が起き上がった`, "heal"); } },
  oil:    { name: "砥ぎ油", price: 25, tgt: "ally", t: "このターン、味方単体の与ダメージ1.5倍", use: (b, t) => { t.mult = (t.mult || 1) * 1.5; say(b, `${t.name} の刃に油を引いた`, "skill"); } },
};
const ITEM_CAP = 3;

// ---------- 戦闘 ----------
const alive = a => a.filter(u => u.hp > 0);
const rel = (b, k) => b.relics.includes(k);
const unit = (b, id) => b.party.find(u => u.id === id) || b.enemies.find(e => e.id === id);
// 画面が1行ずつHPを反映できるように、行ごとに KAI.onSay を呼ぶ(ボットでは未設定)
const say = (b, t, cls = "") => { const l = { t, cls }; b.log.push(l); if (G.KAI && G.KAI.onSay) G.KAI.onSay(b, l); };
function spawn(b, key, name) { const d = EN[key], id = "e" + b.enemies.length; b.enemies.push(mkEnemy(key, id, name || d.name, b.kind)); }
function mkEnemy(key, id, name, boss) { const d = EN[key], hp = R5(d.hp * (boss === "boss" ? DIFF.bhp : boss === "elite" ? DIFF.hp * DIFF.ehp : DIFF.hp)); return { id, key, side: "enemy", name, look: d.look, hp, max: hp, atk: d.atk, spd: d.spd, armor: d.armor || 0, boss: !!d.boss, block: 0, bleed: 0, mark: null, buff: 0 }; }
function newBattle(run, ids, kind) {
  const b = { kind, seed: (rnd(run) * 1e9) >>> 0, turn: 0, log: [], intents: [], ap: 0, apNext: 0, party: run.party, enemies: [], items: run.items, relics: run.relics, result: null, used: {} };
  const cnt = {}, seen = {};
  for (const k of ids) cnt[EN[k].name] = (cnt[EN[k].name] || 0) + 1;
  ids.forEach((k, i) => { const n = EN[k].name; seen[n] = (seen[n] || 0) + 1; b.enemies.push(mkEnemy(k, "e" + i, n + (cnt[n] > 1 ? "ABCD"[seen[n] - 1] : ""), kind)); });
  for (const u of b.party) Object.assign(u, { block: 0, blockNext: 0, keepNext: 0, bleed: 0, braceNext: false, brace: false, grudge: 0, grudgeNext: 0, stunNext: false, stun: false });
  const g = new Map();
  for (const k of ids) { const d = EN[k], t = d.title || d.name; g.set(t, (g.get(t) || { d, n: 0 })); g.get(t).n++; }
  for (const [t, x] of g) { say(b, x.n > 1 && !x.d.title ? `${t} が${x.n}体現れた。` : `${t} が現れた。`, "appear"); say(b, "　" + x.d.look, "look"); }
  if (rel(b, "eye")) { const e = b.enemies.slice().sort((x, y) => y.hp - x.hp)[0]; mark(b, e, 1); }
  startTurn(b);
  return b;
}
function chooseTarget(b, e) {
  const al = alive(b.party), aim = EN[e.key].aim;
  if (aim === "lowhp") { const m = Math.min(...al.map(u => u.hp)); return pick(b, al.filter(u => u.hp === m)); }
  if (aim === "attacker" && rnd(b) < 0.7) { const a = al.find(u => u.role === "A"); if (a) return a; }
  return pick(b, al);
}
function startTurn(b) {
  b.turn++;
  b.ap = Math.min(9, b.ap + 3 + b.apNext + (b.turn === 1 && rel(b, "cock") ? 2 : 0)); b.apNext = 0;
  b.tauntBy = null; b.shieldBy = null; b.poison = 0;
  for (const u of b.party) {
    const keep = rel(b, "wedge") ? Math.floor(u.block / 2) : 0;
    u.block = keep + u.blockNext + (u.keepNext || 0) + (rel(b, "gaunt") && u.hp > 0 ? 5 : 0); u.blockNext = 0; u.keepNext = 0;
    u.gained = u.block; u.coverBy = null; u.riposte = false; u.keep = 0; u.mult = 1; u.guarding = false;
    u.brace = u.braceNext; u.braceNext = false;
    u.grudge = u.grudgeNext; u.grudgeNext = 0; u.grudgeOn = 0; u.took = 0;
    u.stun = u.stunNext; u.stunNext = false; u.gotAp = false;
  }
  for (const e of b.enemies) { e.block = 0; e.guarding = false; }
  b.intents = [];
  for (const e of alive(b.enemies)) { const a = EN[e.key].plan(b, e, chooseTarget(b, e)); a.e = e.id; if (a.t) a.t = a.t.id; b.intents.push(a); }
}
// 予告の表示(事実だけ。数字は削らない)
function intentText(b, a) {
  const e = unit(b, a.e), t = a.t && unit(b, a.t), n = a.n != null ? enemyDmg(b, e, a.n, a.big) : 0;
  const hits = a.hits > 1 ? `×${a.hits}` : "";
  switch (a.k) {
    case "atk": return `${a.what ? a.what + " " : ""}${t ? t.name : "?"}に${n}${hits}`;
    case "atk2": return `二人に${n}`;
    case "all": return `${a.what ? a.what + " " : ""}全員に${n}${hits}`;
    case "aim": return `${a.what || "狙う"} → ${t ? t.name : "?"}`;
    case "prep": return a.what;
    case "guard": return `身構える(守り${a.n})`;
    case "guardOf": return "仲間を庇う";
    case "heal": return `${t ? t.name : "仲間"}を縫う(HP+${a.n})`;
    case "buff": return `祈る(仲間の攻撃+${a.n})`;
    case "call": return "鐘を鳴らす";
    case "steal": return "懐を狙う(AP-1)";
    case "flee": return "逃げる";
  }
  return a.k;
}
// 難しさの倍率(試作の調整用。環境変数 HPM・ATKM・BHPM・BATKM で試せる)
const ENV = typeof process !== "undefined" && process.env ? process.env : {};
// 敵の表の数字(本編の値)に掛ける倍率。ボット測定で決めた(2026-12-22): 通常 HP×1.6・攻撃×1.4、強敵 攻撃×1.35、ボス戦 HP×1.25・攻撃×2.4、大技×1.55
const DIFF = { hp: +(ENV.HPM || 1.6), atk: +(ENV.ATKM || 1.4), bhp: +(ENV.BHPM || 1.25), batk: +(ENV.BATKM || 2.4), ehp: +(ENV.EHPM || 1), eatk: +(ENV.EATKM || 1.35), big: +(ENV.BIGM || 1.55) };
// 大技(big)の数字は倍率を掛けない: 「守りを組めば受けきれる」量に直接合わせる
const enemyDmg = (b, e, n, big) => R5((n * (big ? DIFF.big : e.boss ? DIFF.batk : DIFF.atk * (b.kind === "elite" ? DIFF.eatk : 1)) + (e.buff || 0)) * (e.blind > 0 ? 0.5 : 1));
// プレイヤーの行動: {u, k:"attack"|"guard"|"skill"|"wait", t?, s? (技の index)}
function actCost(b, a) { if (a.k !== "skill") return 0; const u = unit(b, a.u); return skCost(u.skills[a.s]); }
function canAfford(b, acts) { return acts.reduce((s, a) => s + actCost(b, a), 0) <= b.ap; }
function skillUsable(b, u, i) {
  const s = u.skills[i], d = SK[s.id];
  if (d.lim && (b.used[u.id + s.id] || 0) >= d.lim) return false;
  if (d.tgt === "down" && !b.party.some(x => x.hp <= 0)) return false;
  return true;
}
function priOf(b, a) {
  if (a.side === "enemy") return ["guard", "guardOf"].includes(a.k) ? 2 : 0;
  if (a.k === "guard") return 2;
  if (a.k === "skill") { const u = unit(b, a.u); return SK[u.skills[a.s].id].pri || 0; }
  return 0;
}
function spdOf(b, a) {
  const x = unit(b, a.side === "enemy" ? a.e : a.u);
  if (a.side === "enemy" && x.fract > 0) return -99;
  return x.spd;
}
function resolve(b, acts) {
  if (b.result) return;
  say(b, `${b.turn}ターン目`, "turn");
  if (!canAfford(b, acts)) throw new Error("AP不足");
  const bell = b.turn === 1 && rel(b, "bell");
  // 次に動く者を毎回選び直す(足払いの骨折は、そのターンのうちに効く)
  const q = [...acts.map(a => ({ ...a, side: "ally" })), ...b.intents.map(a => ({ ...a, side: "enemy" }))].map(a => ({ a, r: rnd(b) }));
  const cmp = (x, y) => (bell ? (y.a.side === "ally") - (x.a.side === "ally") : 0) || priOf(b, y.a) - priOf(b, x.a) || spdOf(b, y.a) - spdOf(b, x.a) || x.r - y.r;
  while (q.length) {
    if (b.result) break;
    q.sort(cmp); const a = q.shift().a; b.acting = a.side === "ally" ? a.u : a.e;
    if (a.side === "ally") allyAct(b, a); else enemyAct(b, a);
    checkEnd(b);
  }
  b.acting = null;
  if (!b.result) endTurn(b);
}
function allyAct(b, a) {
  const u = unit(b, a.u); if (!u || u.hp <= 0) return;
  if (u.stun) { say(b, `${u.name} は気を失っていて動けない`, "miss"); return; }
  if (a.k === "wait") return;
  if (a.k === "guard") {
    u.guarding = true; addBlock(b, u, R5(ROLES[u.role].guard * (rel(b, "studs") ? 1.5 : 1)), "ガード"); return;
  }
  if (a.k === "attack") {
    const t = livingTarget(b, a.t); if (!t) { say(b, `${u.name} の攻撃は空を切った`, "miss"); return; }
    say(b, `${u.name} の攻撃`, "");
    dealDmg(b, u, t, u.atk + (rel(b, "whet") ? 6 : 0), {}); return;
  }
  if (a.k === "skill") {
    const s = u.skills[a.s], d = SK[s.id], c = skCost(s);
    let t = null;
    if (d.tgt === "enemy") { t = livingTarget(b, a.t); if (!t) { say(b, `${u.name} の${skName(s)}は相手がいない(APは戻る)`, "miss"); return; } }
    if (d.tgt === "ally" || d.tgt === "other") { t = unit(b, a.t); if (!t || t.hp <= 0) { say(b, `${u.name} の${skName(s)}は相手がいない(APは戻る)`, "miss"); return; } }
    if (d.tgt === "down") { t = unit(b, a.t); if (!t || t.hp > 0) { say(b, `${skName(s)}は要らなくなった(APは戻る)`, "miss"); return; } }
    if (b.ap < c) { say(b, `${skName(s)}はAPが足りない`, "miss"); return; }
    b.ap -= c; b.used[u.id + s.id] = (b.used[u.id + s.id] || 0) + 1;
    say(b, `${u.name} の${skName(s)}${c ? `(AP-${c})` : ""}`, "skill");
    b.curSk = s; d.use(b, u, t, s); b.curSk = null;
  }
}
function livingTarget(b, id) { const t = unit(b, id); if (t && t.hp > 0) return t; return null; }
// 味方の与ダメージ。skill: 技の倍率(dmgOf)はもう掛かっている
function dmgOf(u, s, i) { return R5(u.atk * SK[s.id].v(s)); }
function hitSkill(b, u, t, s, i, x = 1) {
  let d = dmgOf(u, s, i) * x;
  if (rel(b, "lead") && skCost(s) >= 2) d *= 1.3;
  dealDmg(b, u, t, R5(d), { skill: true });
}
function dealDmg(b, u, t, base, o) {
  if (!t || t.hp <= 0) return 0;
  let d = base * (u.mult || 1) * (u.brace ? 2 : 1);
  if (u.grudge) { d += u.grudge; say(b, `意趣返し +${u.grudge}`, "skill"); u.grudge = 0; }
  if (b.curSk && ["riposte", "bash"].includes(b.curSk.id) && rel(b, "form")) d *= 1.5;
  d = R5(d);
  // 荷運びが庇っていれば、単体攻撃は荷運びへ
  const g = b.enemies.find(x => x.hp > 0 && x.guarding && x !== t);
  if (g && !o.aoe) { say(b, `${g.name} が${t.name}を庇った`, "dim"); t = g; }
  const got = takeEnemy(b, t, d);
  if (got > 0 && b.poison) bleed(b, t, b.poison);
  if (t.hp <= 0) onKill(b, u, t);
  return got;
}
function takeEnemy(b, e, d) {
  let ab = 0, ar = 0;
  if (e.block > 0) { ab = Math.min(e.block, d); e.block -= ab; d -= ab; }
  if (e.armor > 0) { ar = Math.min(e.armor, d); e.armor -= ar; d -= ar; }
  e.hp = Math.max(0, e.hp - d);
  say(b, `→ ${e.name} に ${d}${ab ? `(守り-${ab})` : ""}${ar ? `(鎧-${ar}${e.armor ? "" : "・砕けた"})` : ""}`, "hit");
  if (d > 0) markAdd(b, e, d);
  if (e.hp <= 0) say(b, `${e.name} を倒した`, "down");
  return d;
}
function markAdd(b, e, d) {
  const mk = e.mark; if (!mk || e.hp <= 0) return;
  mk.acc += d;
  if (mk.acc >= mk.cap) burst(b, e); else say(b, `　印 ${mk.acc}/${mk.cap}`, "dim");
}
// 守りも鎧も無視するダメージ(出血・印・火壺)
function dmgRaw(b, e, x, why) {
  if (!e || e.hp <= 0) return;
  e.hp = Math.max(0, e.hp - x);
  say(b, `→ ${e.name} に ${x}(${why})`, why === "印" ? "big" : "hit");
  if (why !== "印") markAdd(b, e, x);
  if (e.hp <= 0) say(b, `${e.name} を倒した`, "down");
}
function onKill(b, u, e) { if (rel(b, "cup") && u.side !== "enemy" && u.hp > 0) heal(b, u, 10); }
function addBlock(b, u, n, why) { u.block += n; u.gained = (u.gained || 0) + n; say(b, `${u.name} の守り+${n}${why ? `(${why})` : ""}`, "guard"); }
function heal(b, u, n) { const x = Math.min(n, u.max - u.hp); u.hp += x; say(b, `${u.name} のHP+${x}`, "heal"); }
function selfHurt(b, u, n) { u.hp = Math.max(1, u.hp - n); say(b, `${u.name} のHP-${n}`, "hurt"); }
// 敵の攻撃を味方が受ける。肩代わり → 守り → HP。返し刃・意趣返し・不動はここで効く
function takeAlly(b, e, t0, n, single, o = {}) {
  let t = t0;
  if (b.shieldBy && unit(b, b.shieldBy).hp > 0) t = unit(b, b.shieldBy);
  else if (single && b.tauntBy && unit(b, b.tauntBy).hp > 0) t = unit(b, b.tauntBy);
  else if (single && t.coverBy && unit(b, t.coverBy).hp > 0) t = unit(b, t.coverBy);
  if (t.hp <= 0) return;
  if (t !== t0) say(b, `${t.name} が${t0.name}への攻撃を受けた`, "dim");
  let d = n, ab = 0;
  if (t.block > 0) { ab = Math.min(t.block, d); t.block -= ab; d -= ab; }
  t.hp = Math.max(0, t.hp - d);
  t.took += ab + d;
  say(b, `${e.name} → ${t.name} に ${d}${ab ? `(守り-${ab})` : ""}`, d > 0 ? "hurt" : "guard");
  if (single && t.guarding && !t.gotAp && t === t0) { t.gotAp = true; b.ap += 1; say(b, "ガードで受けた(AP+1)", "dim"); }
  if (ab && t.riposte && e.hp > 0) { say(b, `${t.name} の返し刃`, "skill"); const prev = b.curSk; b.curSk = { id: "riposte" }; dealDmg(b, t, e, ab, {}); b.curSk = prev; }
  if (ab && t.keep) t.keepNext = (t.keepNext || 0) + R5(ab * t.keep);
  if (t.grudgeOn) t.grudgeNext = R5(t.took * t.grudgeOn);
  if (d > 0 && o.bleed) { t.bleed = (t.bleed || 0) + o.bleed; say(b, `${t.name} の出血+${o.bleed}`, "hurt"); }
  if (d > 0 && o.stun) { t.stunNext = true; say(b, `${t.name} は気が遠くなった(次のターン動けない)`, "warn"); }
  if (t.hp <= 0) say(b, `${t.name} が倒れた`, "down");
}
function enemyAct(b, a) {
  const e = unit(b, a.e); if (!e || e.hp <= 0) return;
  if (a.k === "atk") {
    let t = unit(b, a.t); if (!t || t.hp <= 0) t = chooseTarget(b, e); if (!t) return;
    if (a.what) say(b, `${e.name} の${a.what}`, a.big ? "warn" : "");
    for (let i = 0; i < (a.hits || 1); i++) takeAlly(b, e, t, enemyDmg(b, e, a.n, a.big), true, a);
  } else if (a.k === "atk2") {
    const al = shuffle(b, alive(b.party)).slice(0, 2);
    for (const t of al) takeAlly(b, e, t, enemyDmg(b, e, a.n), true);
  } else if (a.k === "all") {
    say(b, `${e.name} の${a.what || "攻撃"}`, "warn");
    for (let i = 0; i < (a.hits || 1); i++) for (const t of alive(b.party)) takeAlly(b, e, t, enemyDmg(b, e, a.n, a.big), false);
  } else if (a.k === "aim") { const t = unit(b, a.t); say(b, `${e.name} が${t ? t.name : ""}を狙っている`, "dim"); }
  else if (a.k === "prep") say(b, `${e.name} が${a.what}`, "warn");
  else if (a.k === "guard") { e.block += a.n; say(b, `${e.name} は身構えた(守り${a.n})`, "dim"); }
  else if (a.k === "guardOf") { e.guarding = true; say(b, `${e.name} は仲間の前に立った`, "dim"); }
  else if (a.k === "heal") { const t = unit(b, a.t); if (t && t.hp > 0) { const x = Math.min(a.n, t.max - t.hp); t.hp += x; say(b, `${e.name} が ${t.name} を縫った(HP+${x})`, "warn"); } }
  else if (a.k === "buff") { for (const x of alive(b.enemies)) if (x !== e) x.buff = (x.buff || 0) + a.n; say(b, `${e.name} が祈った(仲間の攻撃+${a.n})`, "warn"); }
  else if (a.k === "call") { spawn(b, a.what, "巡礼者(呼ばれた)"); say(b, `${e.name} が鐘を鳴らした。巡礼者が来た`, "warn"); }
  else if (a.k === "steal") { if (b.ap > 0) { b.ap--; } e.stole = true; say(b, `${e.name} にAPを1盗まれた`, "warn"); }
  else if (a.k === "flee") { e.hp = 0; e.fled = true; say(b, `${e.name} は逃げた`, "dim"); }
}
function endTurn(b) {
  for (const e of alive(b.enemies)) {
    if (e.bleed > 0) { const x = tickOf(b, e.bleed); e.bleed--; dmgRaw(b, e, x, "出血"); }
    if (e.mark && e.hp > 0) { e.mark.t--; if (e.mark.t <= 0) { e.mark = null; say(b, `${e.name} の印が消えた`, "dim"); } }
    if (e.fract > 0) e.fract--;
    if (e.blind > 0) e.blind--;
    const d = EN[e.key]; if (d.endTurn && e.hp > 0) d.endTurn(b, e);
  }
  for (const u of alive(b.party)) if (u.bleed > 0) { u.hp = Math.max(0, u.hp - u.bleed); say(b, `${u.name} は出血で ${u.bleed}`, "hurt"); u.bleed--; if (u.hp <= 0) say(b, `${u.name} が倒れた`, "down"); }
  checkEnd(b);
  if (!b.result) startTurn(b);
}
function checkEnd(b) {
  if (b.result) return;
  if (!alive(b.enemies).length) { b.result = "win"; say(b, "勝った", "head"); }
  else if (!alive(b.party).length) { b.result = "lose"; say(b, "全員倒れた", "down"); }
}
function useItem(b, i, tid) {
  const k = b.items[i], it = ITEMS[k]; if (!it || b.result || b.itemT === b.turn) return false; // 1ターンに1個
  const t = tid ? unit(b, tid) : null;
  if (it.tgt === "ally" && (!t || t.hp <= 0)) return false;
  if (it.tgt === "down" && (!t || t.hp > 0)) return false;
  b.itemT = b.turn; b.items.splice(i, 1); say(b, `${it.name}を使った`, "skill"); it.use(b, t); checkEnd(b); return true;
}

// ---------- ラン ----------
const STEPS = 9;
const NODE_NAME = { battle: "戦闘", elite: "強敵", rest: "焚き火", trader: "行商人", boss: "ボス" };
function mkMember(r) { const d = ROLES[r]; return { id: "p" + r, role: r, side: "ally", name: d.name, hp: d.hp, max: d.hp, atk: d.atk, spd: d.spd, skills: d.start.map(id => ({ id, up: 0 })), block: 0, blockNext: 0 }; }
function newRun(seed) {
  const run = { v: 1, seed: (seed >>> 0) || 1, step: 0, phase: "map", party: ROLE_KEYS.map(mkMember), relics: [], items: ["herb"], gold: 60, battle: null, reward: null, shop: null, stats: { battles: 0, clean: 0, elites: 0 } };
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
  for (let k = 0; k < 6 && out.length < 3; k++) {
    let x = rnd(run) * Object.values(w).reduce((a, c) => a + c, 0), t = "battle";
    for (const [kk, vv] of Object.entries(w)) { x -= vv; if (x < 0) { t = kk; break; } }
    if (out.some(n => n.t === t) && t !== "battle") continue;
    out.push({ t });
  }
  if (out.length < 2) out.push({ t: "battle" });
  return out;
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
function startBattle(run, ids, kind) { run.phase = "battle"; run.battle = newBattle(run, ids, kind); run.hp0 = run.party.reduce((s, u) => s + u.hp, 0); }
function endBattle(run) {
  const b = run.battle; if (!b || !b.result) return;
  run.battle = null;
  if (b.result === "lose") { run.phase = "over"; return; }
  run.stats.battles++;
  if (run.party.reduce((s, u) => s + u.hp, 0) >= run.hp0) run.stats.clean++;
  if (b.kind === "boss") { run.phase = "clear"; return; }
  // 戦闘の後: 倒れた味方はHP1で起き、全員HP+1割
  for (const u of run.party) { if (u.hp <= 0) u.hp = 1; u.hp = Math.min(u.max, u.hp + Math.round(u.max * +(ENV.HEAL || 0.05)) + (run.relics.includes("herb") ? 8 : 0)); }
  const g = b.kind === "elite" ? 35 + Math.floor(rnd(run) * 10) : 15 + Math.floor(rnd(run) * 10);
  run.gold += g;
  const rw = { gold: g, skills: skillOffer(run, b.kind === "elite"), relics: b.kind === "elite" ? relicOffer(run, 2) : null };
  if (b.kind === "elite") run.stats.elites++;
  if (rnd(run) < 0.3 && run.items.length < ITEM_CAP) { const it = pick(run, Object.keys(ITEMS)); run.items.push(it); rw.item = it; }
  run.reward = rw; run.phase = "reward";
}
// 技の3択: 3人にまんべんなく出る(1つずつ)
function skillOffer(run, better) {
  const w = better ? { c: 45, u: 40, r: 15 } : { c: 65, u: 30, r: 5 };
  return shuffle(run, ROLE_KEYS).map(r => {
    const u = run.party.find(x => x.role === r), have = new Set(u.skills.map(s => s.id));
    let x = rnd(run) * 100, t = "c"; for (const [k, v] of Object.entries(w)) { x -= v; if (x < 0) { t = k; break; } }
    let pool = ROLE_POOL(r).filter(k => SK[k].r === t && !have.has(k));
    if (!pool.length) pool = ROLE_POOL(r).filter(k => !have.has(k));
    return pool.length ? pick(run, pool) : null;
  }).filter(Boolean);
}
function relicOffer(run, n) {
  const pool = Object.keys(RELICS).filter(r => !run.relics.includes(r)), w = { c: 50, u: 35, r: 15 }, out = [];
  for (let k = 0; k < 30 && out.length < n; k++) {
    let x = rnd(run) * 100, t = "c"; for (const [kk, vv] of Object.entries(w)) { x -= vv; if (x < 0) { t = kk; break; } }
    const c = pool.filter(r => RELICS[r].tier === t && !out.includes(r)); if (c.length) out.push(pick(run, c));
  }
  return out;
}
// 技を覚える。いっぱいなら replaceIdx の技を忘れる
function learn(run, id, replaceIdx) {
  const u = run.party.find(x => x.role === SK[id].role);
  if (u.skills.length >= SKILL_CAP) { if (replaceIdx == null || !u.skills[replaceIdx]) return false; u.skills.splice(replaceIdx, 1, { id, up: 0 }); }
  else u.skills.push({ id, up: 0 });
  return true;
}
function finishReward(run) { run.reward = null; run.shop = null; run.phase = "map"; run.nodes = genNodes(run); }
function restHeal(run) { for (const u of run.party) u.hp = Math.min(u.max, Math.max(1, u.hp) + Math.round(u.max * 0.3)); finishReward(run); }
function upgrade(run, role, i) { const u = run.party.find(x => x.role === role), s = u && u.skills[i]; if (!s || s.up) return false; s.up = 1; return true; }
function mkShop(run) {
  const g = skillOffer(run, false).map(id => ({ k: "skill", id, price: SK[id].r === "r" ? 110 : SK[id].r === "u" ? 75 : 50 }));
  const r = relicOffer(run, 1)[0]; if (r) g.push({ k: "relic", id: r, price: RELICS[r].tier === "r" ? 140 : RELICS[r].tier === "u" ? 110 : 85 });
  for (const it of shuffle(run, Object.keys(ITEMS)).slice(0, 2)) g.push({ k: "item", id: it, price: ITEMS[it].price });
  g.push({ k: "heal", price: 40 });
  return { goods: g };
}
function buy(run, i, replaceIdx) {
  const g = run.shop.goods[i]; if (!g || g.sold || run.gold < g.price) return false;
  if (g.k === "item" && run.items.length >= ITEM_CAP) return false;
  if (g.k === "skill" && !learn(run, g.id, replaceIdx)) return false;
  if (g.k === "relic") run.relics.push(g.id);
  if (g.k === "item") run.items.push(g.id);
  if (g.k === "heal") for (const u of run.party) u.hp = Math.min(u.max, Math.max(1, u.hp) + Math.round(u.max * 0.2));
  run.gold -= g.price; g.sold = true; return true;
}

G.KAI = { ROLES, ROLE_KEYS, SKILL_CAP, SK, EN, ENC, RELICS, ITEMS, ITEM_CAP, STEPS, NODE_NAME, MARK_CAP,
  skCost, skName, skDesc, ROLE_POOL, alive, rnd, pick,
  newRun, genNodes, choose, endBattle, skillOffer, relicOffer, learn, finishReward, restHeal, upgrade, mkShop, buy,
  newBattle, startTurn, resolve, unit, intentText, enemyDmg, actCost, canAfford, skillUsable, useItem, tickOf };
})(typeof module !== "undefined" ? module.exports : globalThis);
