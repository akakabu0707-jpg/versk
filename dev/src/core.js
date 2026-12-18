// =====================================================================
// core.js — コマンド式ターン制戦闘エンジン(仕組みだけ。中身は content 側)
//
// このファイルは題材に依存しない。スキル・アイテム・敵AI・敵の行動・レリック・
// 状態異常は、content 側のテーブル(SKILLS / ITEMS / ENEMY_AI / ACTIONS / RELICS /
// STATUSES ...)に関数として書く。core はそれを呼ぶだけ。
//
// 1ターンの流れ:
//   startTurn()  AP回復 → 各ユニットの一時状態リセット → 敵が行動を決める(intents)
//   (プレイヤーが味方全員の行動を選ぶ。敵の予定は事前に見えている)
//   resolve(acts) 優先度 → 速度 → 乱数 の順に並べて1つずつ act() → endTurn()
// DOMに依存しない。ブラウザでもNode.jsでも動く。
// =====================================================================

// ---- 共通設定(content 側で上書き・追加してよい) ----
const CFG = {
  apMax: 9, apRegen: 3,
  guardRate: 0.5,     // ガード時の被ダメ倍率
  coverRate: 0.5,     // 援護防御・盾で肩代わりしたときの被ダメ倍率
  guardAp: true,      // 狙われた単体攻撃をガードで受けるとAP+1
  status: true,       // 状態異常を有効にする
  defenseFirst: true, // ガードと pri を持つスキルを速度より先に処理
  // 戦闘中のスキル回復: cap=戦闘開始時のHPまで / pool=回復量の残量を消費 / free=制限なし
  healRule: "cap",
  medStart: 200,
  allSkills: true,    // 単発戦闘用: オフで各キャラ最初のスキルだけ
  party: [],
};

// ---- 乱数(mulberry32)。状態を数値で持つので、複製・保存ができる ----
function rngFrom(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ---- スキル情報(強化 + を反映した値) ----
// 強化の段階: lv=0(未強化)/1(従来の+)/2以上(さらに伸びる)。u.up に同じIDが入っている数が段階
// 2段階目以降: 数値(val)があるスキルは +1段ごとに1段階目の値の+12%(SKILL_LV_STEP)、数値がないスキルは2段階目でAP-1(0まで)
const SKILL_LV_MAX = 5;
const SKILL_LV_STEP = 0.12; // 2段階目以降、1段ごとの伸び(1段階目の値に対する割合)
function skillMaxLv(id) {
  const s = SKILLS[id];
  if (s.val != null) return SKILL_LV_MAX;
  const c1 = (s.up && s.up.cost != null) ? s.up.cost : s.cost;
  return c1 > 0 ? 2 : 1;
}
function skillInfo(id, upgraded) {
  const lv = upgraded === true ? 1 : (upgraded || 0);
  const s = SKILLS[id], o = lv >= 1 ? { ...s, ...s.up } : { ...s };
  if (lv >= 2) {
    if (s.val != null) o.val = Math.round(o.val * (1 + SKILL_LV_STEP * (lv - 1)));
    else o.cost = Math.max(0, o.cost - 1);
  }
  return { ...o, id, up: lv >= 1, lv, name: s.name + (lv === 1 ? "+" : lv >= 2 ? "+" + lv : ""), desc: s.d(o.val) };
}
const skLv = (u, id) => (u.up || []).filter(x => x === id).length;
const skOf = (u, id) => { const o = skillInfo(id, skLv(u, id)); // 異国の書: 他ロールのスキルのAP-1(最低1)
  if (u.foreign && u.pool && !u.pool.includes(id) && o.cost > 1) o.cost--;
  if (u.vcost && u.vcost[id] && o.cost > 1) o.cost = Math.max(1, o.cost - u.vcost[id]); // 遺物: AP-1
  if (u.vpow && u.vpow[id] && o.val != null) { o.val = Math.round(o.val * (1 + u.vpow[id] / 100)); o.desc = SKILLS[id].d(o.val); } // 遺物: 威力
  return o; };
// キャラ固有の特性(content の TRAITS)。PARTY_ALL の trait で指定
const traitOf = u => u && u.trait && typeof TRAITS !== "undefined" ? TRAITS[u.trait] : null;

// 速度: 基本値 + 状態異常の補正(STATUSES[k].spd)
// 敵を出血させる(ターン終了時に lacerV ずつ。重ねると延長、最大6ターン)
function bleedE(b, t, turns, v) { if (!t || t.hp <= 0 || t.side !== "enemy") return; t.lacer = Math.min(6, (t.lacer || 0) + turns); t.lacerV = Math.max(t.lacerV || 0, v); b.say(`${t.name} は出血している(${t.lacer}ターン)`); }
// 重ねがけ: 被ダメ減は「残る割合」を掛け合わせ、与ダメ強化は倍率を掛け合わせる(同じスキルの重ねがけも含めて、すべて乗る)
const addCut = (u, v) => { u.cut = 1 - (1 - (u.cut || 0)) * (1 - v); };
const addBuff = (u, v) => { u.buff = (u.buff || 1) * v; };
const addBuffNext = (u, v) => { u.buffNext = (u.buffNext || 1) * v; };
const addCutNext = (u, v) => { u.cutNext = 1 - (1 - (u.cutNext || 0)) * (1 - v); };
// ログ1行の幅(全角=1、半角=0.5)。スマホ縦持ちで折り返さない上限
const LOG_W = 21;
const textW = s => { let w = 0; for (const c of s) w += c.charCodeAt(0) < 0x2000 || (c >= "\uff61" && c <= "\uff9f") ? 0.5 : 1; return w; };
const spdOf = u => { let s = u.spd; for (const k in STATUSES) if (u[k] && STATUSES[k].spd) s += STATUSES[k].spd; return s; };

// 味方ユニットを作る。skills の先頭が初期スキル、pool は覚えられる候補
function makeMember(p, allSkills, i) {
  // 覚えられる候補 = 自分のスキル(固有スキル)+ ロールの汎用スキル(content の ROLE_POOL)
  const rp = typeof ROLE_POOL !== "undefined" && p.cls ? ROLE_POOL[p.cls] : [];
  const m = { ...p, id: "p" + i, side: "ally", max: p.hp, pool: [...new Set([...p.skills, ...rp])],
    skills: allSkills ? [...p.skills] : p.skills.slice(0, 1), up: [] };
  for (const k in STATUSES) m[k] = false;
  return m;
}

// ターンごとにリセットする一時状態(標準メカニクスの旗)
// 戦闘の中だけで続く味方の状態(戦闘が始まるときに消す)
const BATTLE_ONLY = ["regen", "regenV", "buffNext", "cutNext", "gritNext", "grit", "stunNext", "stunNow", "lockNext", "locked", "noGuardNext", "noGuard", "supNext", "spotted", "bastion", "earlyT", "tookTurn", "confuse", "markHeal"];
const TURN_FLAGS = { cut: 0, parry: 0, guard: false, coverBy: null, shield: false, suppressed: false, gotAp: false, inCover: false, fleeing: false,
  counter: 0, buff: 0, staggered: false, dazed: false,
  tookTurn: 0, thornIt: 0, endure: false, grit: 0, thorns: false, coat: false, tauntTo: null }; // v2.2: 後の先・耐え忍び・棘鎧・毒塗り・睨み

class Battle {
  // enc: { name, ids:[ENEMIESのキー...] }
  // opts.members / opts.items / opts.med を渡すと直接書き換える(戦闘をまたいでHP・状態・所持品を持ち越す)
  // opts.relics: レリックID配列 / opts.startAp: 開始AP / opts.scale: {hp, atk} 雑魚の強さ補正
  constructor(enc, seed = Date.now(), opts = {}) {
    this.rs = seed >>> 0;
    this.party = opts.members || PARTY_ALL.filter(p => CFG.party.includes(p.key || p.name)).map((p, i) => makeMember(p, CFG.allSkills, i));
    this.items = opts.items || [];
    this.med = opts.med || { left: CFG.medStart };
    this.startHp = new Map(this.party.map(u => [u, u.hp]));
    this.relics = new Set(opts.relics || []); this.vest = opts.vest || null; // 遺物の効果(合計値)
    this.ap = opts.startAp || 0;
    const names = enc.ids.map(id => ENEMIES[id].name);
    let lab = 0;
    this.enemies = enc.ids.map((id, i) => {
      const d0 = ENEMIES[id], sc = opts.scale && !d0.boss ? opts.scale : null;
      let d = sc ? scaleEnemy(d0, sc) : d0;
      const df = opts.diff; // 難易度の補正(ボスにもかかる)
      if (df) d = scaleEnemy(d, d0.boss ? { hp: df.bossHp || 1, atk: df.bossAtk || 1 } : { hp: df.hp || 1, atk: df.atk || 1 });
      const dup = names.filter(n => n === d.name).length > 1;
      return { ...d, id: "e" + i, side: "enemy", max: d.hp, bonus: 0, cycle: 0, mark: 0, markV: 0, armorMax: d.armor || 0,
        name: dup ? d.name + "ABCD"[lab++] : d.name };
    });
    for (const u of this.party) if (u.lsUsed) u.lsUsed = false; // 1戦闘に1回の効果を戻す
    // 戦闘の中だけで続く状態は、戦闘が始まるときに消す(前の戦闘から持ち越さない)。出血・骨折は残す
    for (const u of this.party) { Object.assign(u, TURN_FLAGS); for (const k of BATTLE_ONLY) if (u[k]) u[k] = k === "regenV" ? 0 : (typeof u[k] === "boolean" ? false : 0); }
    this.ap = this.ap || 0; this.turn = 0; this.intents = []; this.log = [];
    { // 登場: 種類ごとに名前と、見たものを一行
      const g = new Map();
      for (const id of enc.ids) { const d = ENEMIES[id], k = d.title || d.name; if (!g.has(k)) g.set(k, { d, n: 0, titled: !!d.title }); g.get(k).n++; }
      for (const [k, x] of g) { this.say(x.n > 1 && !x.titled ? `${k} が${x.n}体現れた。` : `${k} が現れた。`, "appear"); if (x.d.look) this.say("　" + x.d.look, "look"); }
    }
    this.scoutLeft = 0; this.reveal = false; this.smoke = false; this.ap1 = (opts.diff && opts.diff.ap1) || 0; // 断罪+8: 1ターン目のAP補正
    this.stats = { wasted: 0, fizzles: 0, guards: 0, guardAp: 0, skills: 0, heavy: 0, bleedDmg: 0, misses: 0, items: 0 };
  }
  rand() {
    const a = this.rs = (this.rs + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  pick(arr) { return arr[Math.floor(this.rand() * arr.length)]; }
  alive(list) { return list.filter(u => u.hp > 0); }
  // 使い手から見た敵側・味方側(敵の行動を味方が使っても動くように)
  foes(u) { return u.side === "ally" ? this.enemies : this.party; }
  friends(u) { return u.side === "ally" ? this.party : this.enemies; }

  // 先読み用の複製。seed で以後の乱数を差し替える。参照(誰が誰をかばう・狙う)は複製先に付け替える
  clone(seed) {
    const c = Object.create(Battle.prototype), m = new Map();
    const cp = u => { const x = { ...u }; m.set(u, x); return x; };
    c.party = this.party.map(cp); c.enemies = this.enemies.map(cp);
    for (const x of [...c.party, ...c.enemies]) if (x.coverBy) x.coverBy = m.get(x.coverBy);
    c.items = [...this.items];
    for (const x of c.enemies) for (const k of ENEMY_REFS) if (x[k]) x[k] = m.get(x[k]) || null;
    for (const k of BATTLE_REFS) c[k] = this[k] ? m.get(this[k]) : null;
    c.intents = this.intents.map(a => ({ ...a, actor: m.get(a.actor), target: a.target ? m.get(a.target) : a.target, targets: a.targets ? a.targets.map(t => m.get(t)) : a.targets }));
    for (const k of ["ap", "turn", "scoutLeft", "reveal", "smoke", "smokeP", "apNext", "trap", "etrap", "itemT", "trapN", "trapV", "confuse", "freezeNext", "bank", "carryAll", "intercept", "interceptBy", "steadfast", "allyActed", "enemyActed", "relayT", "saucerT", "stoneOn", "itemN", "whistleT", "ap1", "vest", "vestStand", "killApT", "hymn"]) c[k] = this[k];
    c.taunt = this.taunt ? m.get(this.taunt) : null;
    c.med = { left: this.med.left };
    c.startHp = new Map(this.party.map((u, i) => [c.party[i], this.startHp.get(u)]));
    c.relics = this.relics; c.log = []; c.silent = true; c.stats = { ...this.stats }; c.rs = seed >>> 0;
    return c;
  }
  get result() {
    if (!this.alive(this.enemies).length) return "win";
    if (!this.alive(this.party).length) return "lose";
    return null;
  }
  // ログ1行。cls は画面側の色分け用(head/hurt/heal/warn/miss/down/skill/deal)
  // by/seq: 画面の演出用(いま誰の行動か)。deb(id): その行で状態異常などをかけられた相手
  say(t, cls = "") { if (!this.silent) this.log.push({ t, cls, by: this.by || null, seq: this.seq || 0 }); }
  deb(id) { if (!this.silent && this.log.length) this.log[this.log.length - 1].deb = id; }
  // 直前のログ行に演出を付ける: {k:"hit"|"heal"|"guard"|"miss"|"down"|"shake", id, d, hp}
  // 演出: その行の最後の演出(fx、従来どおり)と、行に付いた全部の演出(fxa)。
  // 1行に演出が2つ付くと、前のもの(HPの変化)が上書きされて表示がずれていたため fxa で全部残す
  fx(o) { if (!this.silent && this.log.length) { const l = this.log[this.log.length - 1]; l.fx = o; (l.fxa = l.fxa || []).push(o); } }
  cost(a) { return a.kind === "skill" ? skOf(a.actor, a.skill).cost : 0; }

  // ---- レリック(content の RELICS[id].mod / .on)を呼ぶ ----
  has(r) { return this.relics.has(r); }
  mod(name, v, ctx) {
    for (const r of this.relics) { const f = RELICS[r] && RELICS[r].mod && RELICS[r].mod[name]; if (f) v = f(v, this, ctx); }
    for (const u of this.party) { const T = traitOf(u), f = T && u.hp > 0 && T.mod && T.mod[name]; if (f) v = f(v, this, ctx, u); } // 生きている味方の特性
    return v;
  }
  on(name, ctx) {
    let out;
    for (const r of this.relics) { const f = RELICS[r] && RELICS[r].on && RELICS[r].on[name]; if (f) { const x = f(this, ctx); if (x !== undefined) out = x; } }
    for (const u of this.party) { const T = traitOf(u), f = T && u.hp > 0 && T.on && T.on[name]; if (f) { const x = f(this, ctx, u); if (x !== undefined) out = x; } }
    return out;
  }
  // そのユニット自身の特性フック(与ダメ・被ダメ・回避など)。特性がなければ v をそのまま返す
  tmod(u, name, v, ctx) { const T = traitOf(u), f = T && T.self && T.self[name]; return f ? f(v, this, u, ctx) : v; }
  apMax() { return this.mod("apMax", CFG.apMax); }
  apRegen() { return this.mod("apRegen", CFG.apRegen); }

  startTurn() {
    this.turn++;
    const before = Math.max(0, this.ap + this.apRegen() + this.mod("turnAp", 0, { turn: this.turn }) + (this.apNext || 0) + (this.turn === 1 ? this.ap1 || 0 : 0));
    this.apNext = 0; this.taunt = null;
    this.ap = Math.min(this.apMax(), before) + (this.bank || 0); this.bank = 0; // 取り置き: 上限を超えて持ち越す
    this.carryAll = false; this.intercept = 0; this.interceptBy = null; this.steadfast = false; this.allyActed = 0; this.enemyActed = false;
    this.stats.wasted += before - this.ap;
    for (const u of [...this.party, ...this.enemies]) Object.assign(u, TURN_FLAGS);
    for (const u of this.party) {
      u.stunNow = !!u.stunNext; u.stunNext = false; if (u.supNext) { u.suppressed = true; u.supNext = false; }
      u.noGuard = !!u.noGuardNext; u.noGuardNext = false; u.locked = !!u.lockNext; u.lockNext = false; // ガード不能・スキル封じ(1ターン)
      if (u.buffNext) { addBuff(u, u.buffNext); u.buffNext = 0; } // 前のターンに受けた強化
      if (u.gritNext) { addBuff(u, u.gritNext); u.gritNext = 0; } // 耐え忍び(受けた回数で決まる。他の強化とは掛け算)
      if (u.cutNext) { addCut(u, u.cutNext); u.cutNext = 0; } // 前のターンに受けた守り(古い盾)
    }
    for (const k of BATTLE_REFS) this[k] = null;
    this.smoke = false; this.smokeP = 0;
    this.reveal = this.scoutLeft > 0;
    if (this.scoutLeft > 0) this.scoutLeft--;
    this.intents = this.alive(this.enemies).flatMap(e => [].concat(this.plan(e)));
    if (this.freezeNext) { // 金縛り: ボス以外は何もしない。ボスは出遅れ、威力半減
      this.freezeNext = false;
      this.intents = this.intents.filter(a => a.actor.boss);
      for (const a of this.intents) { a.actor.suppressed = true; a.actor.staggered = true; }
      this.say("敵は金縛りにかかっている", "skill");
    }
    this.on("afterPlan");
  }
  // 敵の狙い: aim = random / lowhp(HP最小) / attacker(攻撃力最大を7割で)
  chooseTarget(e) {
    const al = this.alive(this.foes(e));
    if (e.aim === "lowhp") { const m = Math.min(...al.map(u => u.hp)); return this.pick(al.filter(u => u.hp === m)); }
    if (e.aim === "attacker" && this.rand() < 0.7) { const m = Math.max(...al.map(u => u.atk)); return this.pick(al.filter(u => u.atk === m)); }
    return this.pick(al);
  }
  // 敵の行動決定は content の ENEMY_AI[e.ai].plan に任せる。戻り値は1つの予定か、予定の配列
  plan(e) {
    const target = this.chooseTarget(e);
    const h = {
      shoot: (t = target) => ({ actor: e, kind: "shoot", target: t, heavy: CFG.enemyHeavy && this.rand() < 0.3 }),
      two: () => { const al = this.alive(this.foes(e)), a = this.pick(al), rest = al.filter(x => x !== a); return rest.length ? [a, this.pick(rest)] : [a]; },
    };
    const ai = ENEMY_AI[e.ai] || ENEMY_AI.basic;
    return ai.plan(this, e, target, h);
  }
  // 予定の表示: {t: 短い表示, l: ログ向けの説明, warn: 0通常/1注意/2危険}。中身は ACTIONS[kind].show
  intentShort(a) { const d = ACTIONS[a.kind]; return d && d.show ? d.show(this, a) : { t: "", warn: 0 }; }
  intentText(a) { const d = ACTIONS[a.kind]; return d && d.text ? d.text(this, a) : "→ " + this.intentShort(a).t; }
  // この味方が今ターン狙われる予定か(見えている情報だけで判断)。ACTIONS[kind].threat
  threatened(u) { return this.intents.some(a => { const d = ACTIONS[a.kind]; return d && d.threat ? d.threat(this, a, u) : false; }); }
  bossWarning() { return []; }

  // 行動順の優先度(大きいほど先)。ACTIONS[kind].pri → レリック → ガード/先制スキル
  priority(a) {
    const d = ACTIONS[a.kind];
    if (d && d.pri) { const p = d.pri(this, a); if (p !== undefined) return p; }
    const r = this.on("priority", a); if (r !== undefined) return r;
    if (!CFG.defenseFirst) return 0;
    if (a.kind === "guard") return 2;
    if (a.kind === "skill" && this.vest && this.vest.sk && this.vest.sk.pri[a.skill]) return 1; // 遺物: 先制になる
    if (a.kind === "skill" && SKILLS[a.skill].pri) return SKILLS[a.skill].pri; // 1=先に動く / -1=最後に動く
    return 0;
  }
  order(actions) {
    const af = actions.some(a => a.kind === "skill" && SKILLS[a.skill] && SKILLS[a.skill].allyFirst) || this.mod("allyFirst", false, { turn: this.turn }) || this.whistleT === this.turn; // 早鐘・機先: 味方全員が先に動く
    const al = a => a.actor.side === "ally" ? 1 : 0;
    return [...actions, ...this.intents]
      .map(a => ({ a, r: this.rand() }))
      .sort((x, y) => (af ? al(y.a) - al(x.a) : 0) || this.priority(y.a) - this.priority(x.a) || spdOf(y.a.actor) - spdOf(x.a.actor) || x.r - y.r)
      .map(x => x.a);
  }
  resolve(actions) {
    this.say(`${this.turn}ターン目`, "head");
    const q = this.order(actions);
    for (let i = 0; i < q.length; i++) {
      const a = q[i];
      if (a.actor.hp <= 0 || this.result) continue;
      if (a.actor.side === "ally" && a.actor.stunNow) { this.say(`${a.actor.name} は気絶していて動けない`, "miss"); continue; }
      if (a.actor.suppressed && !a.deferred) {  // 制圧: 行動を列の最後に回す
        a.deferred = true; q.push(a);
        this.say(`${a.actor.name} は足止めされ、出遅れた`, "miss");
        continue;
      }
      if (a.actor.side === "enemy" && this.trap) {  // 罠: 次に動いた敵に発動
        const v = this.trap; this.trap = 0;
        this.say(`虎挟みが ${a.actor.name} に食い込んだ!`, "skill");
        this.hit({ name: "仕掛け爆弾", side: "ally" }, a.actor, v, false);
        if (a.actor.hp <= 0 || this.result) continue;
      }
      if (a.actor.side === "enemy" && this.trapN > 0) {  // 吊り罠: 次に動いた敵から順に
        this.trapN--;
        this.say(`吊り罠が ${a.actor.name} を捕らえた!`, "skill");
        this.hit({ name: "吊り罠", side: "ally" }, a.actor, this.trapV || 20, false);
        if (a.actor.hp <= 0 || this.result) continue;
      }
      if (a.actor.side === "ally" && this.etrap && a.kind !== "wait") {  // 敵の罠: 次に動いた味方に発動(ガードは除く)
        if (a.kind === "guard") { /* 身構えていれば踏まない */ }
        else {
          const v = this.etrap; this.etrap = 0;
          this.say(`罠が ${a.actor.name} の足に食い込んだ!`, "warn"); this.fx({ k: "shake" });
          this.hit({ name: "敵の罠", side: "enemy", id: "etrap", atk: 0, bonus: 0 }, a.actor, v, false);
          if (a.actor.hp <= 0 || this.result) continue;
        }
      }
      this.by = a.actor.id; this.seq = (this.seq || 0) + 1;
      this.act(a);
      if (a.actor.side === "ally") { if (!this.enemyActed) this.on("allyEarly", a.actor); this.allyActed++; } else this.enemyActed = true;
      this.by = null;
    }
    if (!this.result) this.endTurn();
  }
  endTurn() {
    if (this.carryAll && this.ap > 0) { this.bank = this.ap; this.ap = 0; this.say(`AP${this.bank}を取り置いた`); }
    for (const e of this.enemies) { if (e.mark > 0) e.mark -= this.mod("markDec", 1, { e }); if (!(e.mark > 0) && e.markX) delete e.markX; }
    for (const e of this.alive(this.enemies).filter(x => ENEMY_AI[x.ai] && ENEMY_AI[x.ai].endTurn)) ENEMY_AI[e.ai].endTurn(this, e);
    for (const k in STATUSES) if (STATUSES[k].tick) for (const u of this.alive(this.party)) if (u[k]) STATUSES[k].tick(this, u);
    if (typeof TURN_END !== "undefined" && !this.result) TURN_END(this); // 題材側のターン終了処理(毒・遅延攻撃など)
    this.on("turnEnd");
  }
  // 状態異常を与える(味方のみ。ガード中は防ぐ)。STATUSES[kind]
  inflict(victim, kind) {
    if (!CFG.status || victim.side !== "ally" || victim.hp <= 0) return;
    if (victim.guard) return;
    if (this.steadfast) return; // 不動
    if (this.on("resistStatus", victim)) return;
    const st = STATUSES[kind];
    if (st && !victim[kind]) { victim[kind] = true; this.say(`${victim.name} は${st.got}`, "warn"); this.deb(victim.id); }
  }
  // 回復。fromItem=true はアイテムによる回復で、回復ルールの対象外
  heal(t, v, fromItem) {
    let lim = t.max;
    if (!fromItem && CFG.healRule === "cap") lim = Math.min(t.max, Math.max(this.startHp.get(t) ?? t.max, 0) + this.mod("healCapBonus", 0));
    v = Math.round(this.mod("healAmt", v, { t, fromItem }));
    let h = Math.max(0, Math.min(v, lim - t.hp));
    if (!fromItem && CFG.healRule === "pool") { h = Math.min(h, this.med.left); this.med.left -= h; }
    t.hp += h; return h;
  }
  // ダメージ処理。single=単体攻撃(援護・かばう・ガードAPの対象)、basic=通常攻撃、pierce=貫通(挑発・盾・援護防御を無視)
  // 標準メカニクス(旗が立っていれば効く): 煙幕で外れる / 護衛がかばう(guardOf) / 挑発 / 閃光 / 強化 / よろめき /
  //   反撃の構え / 盾・援護防御 / マーク / 遮蔽 / 逃げ腰 / 遠距離(通常攻撃半減) / 隙 / ガード(+AP) / 装甲 / 照準崩し / 反撃
  hit(src, target, base, single, basic, pierce, o) {
    let cov = null; // 肩代わりした味方(庇う・盾・城壁)
    if (src.side === "enemy" && target.side === "ally") {
      if (single && src.tauntTo && src.tauntTo.hp > 0) target = src.tauntTo; // 睨み
      if (single && this.intercept > 0) { this.intercept--; this.stats.misses++; this.say(`${this.interceptBy || "味方"} が割り込み、防いだ`, "miss"); this.fx({ k: "miss", id: target.id }); return null; }
      if (single && this.confuse > 0 && this.rand() < 0.2) { this.stats.misses++; this.say(`${src.name} の攻撃は外れた(惑わし)`, "miss"); this.fx({ k: "miss", id: target.id }); return null; }
      const bw = this.alive(this.party).find(u => u.bastion > 0); if (bw && bw !== target && !pierce) { target = bw; cov = bw; } // 城壁
    }
    if (src.side === "enemy" && this.smoke && this.rand() < (this.smokeP || 0.5)) {
      this.stats.misses++; this.say(`${src.name} の攻撃は外れた(灰)`, "miss"); this.fx({ k: "miss", id: target.id }); return null;
    }
    let victim = target, rate = 1, note = "";
    if (target.side === "enemy" && single) {
      const gs = this.alive(this.enemies).filter(x => x.guardOf && x.guardOf === target.ai);
      if (gs.length) { victim = this.pick(gs); note = `(${victim.name}がかばった)`; }
    }
    if (pierce) note = "(貫通)";
    else if (target.side === "ally" && single && this.taunt && this.taunt.hp > 0 && this.taunt !== target) {
      victim = this.taunt; rate *= 0.65; note = `(${victim.name}が引きつけた)`;
    } else if (target.side === "ally" && single && this.taunt === target) { rate *= 0.65; note = "(名乗り)"; }
    // 肩代わり(大盾・庇う)は、倍率を数える前に受け手を決める。守りの効果は実際に受けたキャラで見る
    const shieldTank = pierce ? null : this.party.find(u => u.shield && u.hp > 0);
    if (pierce) { /* 貫通: 盾・援護防御を無視 */ }
    else if (target.side === "ally" && shieldTank && shieldTank !== target) {
      victim = shieldTank; rate *= CFG.coverRate; note = `(${victim.name}の盾!)`; cov = victim;
    } else if (target.side === "ally" && shieldTank === target) {
      rate *= CFG.coverRate; note = "(盾)";
    } else if (single && target.coverBy && target.coverBy.hp > 0) {
      victim = target.coverBy; rate *= CFG.coverRate; note = `(${victim.name}が庇った)`; cov = victim;
    }
    if (cov && src.side === "enemy") this.on("covered", { victim: cov, src });
    if (src.dazed) { rate *= 0.7; note += "(目眩み)"; }
    if (src.buff) { rate *= src.buff; note += `(強化×${+src.buff.toFixed(2)})`; }
    if (src.staggered) { rate *= 0.5; note += "(よろめき)"; }
    if (victim.counter) { rate *= 0.75; note += "(構え)"; }
    if (victim.cut > 0) { rate *= 1 - victim.cut; note += "(防護)"; }
    if (victim.side === "ally" && src.side === "enemy" && victim.spotted > 0) { rate *= 1.3; note += "(嗅ぎ付け)"; }
    { // レリック: 効いたものは名前をログに出す(数字がスキルの表示と違う理由が分かるように)
      const nm = src.side === "ally" ? "dmgOut" : "dmgIn", ctx = { src, victim, basic, single };
      for (const r of this.relics) { const f = RELICS[r] && RELICS[r].mod && RELICS[r].mod[nm]; if (!f) continue; const r0 = rate; rate = f(rate, this, ctx); if (rate !== r0) note += `(${RELICS[r].name})`; }
    }
    if (src.side === "enemy" && victim.bastion > 0) { rate *= 0.4; note += "(城壁)"; }
    { const mc = src.side === "enemy" ? this.mod("enemyMiss", 0) : 0; if (mc > 0 && this.rand() < mc) { this.stats.misses++; this.say(`${src.name} の攻撃は外れた`, "miss"); this.fx({ k: "miss", id: victim.id }); return null; } }
    if (victim.parry && single && src.side === "enemy") { victim.parry = victim.parry > 1 ? victim.parry - 1 : 0; this.say(`${victim.name} は ${src.name} の攻撃を受け流した`, "miss"); this.fx({ k: "miss", id: victim.id }); return null; }
    if (victim.side === "ally" && src.side === "enemy" && this.tmod(victim, "dodge", false, { src, single })) {
      this.stats.misses++; this.say(`${victim.name} は ${src.name} の攻撃をかわした`, "miss"); this.fx({ k: "miss", id: victim.id }); return null;
    }
    { const r0 = rate; rate = this.tmod(src, "dmgOut", rate, { target: victim, basic, single }); if (rate !== r0) note += `(${traitOf(src).name})`;
      const r1 = rate; rate = this.tmod(victim, "dmgIn", rate, { src, basic, single }); if (rate !== r1) note += `(${traitOf(victim).name})`; }
    if (victim.side === "enemy" && victim.mark > 0) { const mv = victim.markV + this.mod("markV", 0); rate *= 1 + mv / 100; note += `(印+${mv}%)`; }
    if (victim.inCover) { rate *= 0.5; note += "(物陰)"; }
    if (victim.fleeing) { rate *= 0.5; note += "(逃げ腰)"; }
    if (victim.far && basic) { rate *= 0.5; note += "(遠距離)"; }
    if (victim.exposed) { rate *= 1.25; note += "(隙)"; }
    if (victim.guard) {
      rate *= this.mod("guardRate", CFG.guardRate); note += "(ガード)";
      if (CFG.guardAp && single && victim === target && victim.side === "ally" && !victim.gotAp) {
        victim.gotAp = true;
        const g = Math.min(this.mod("guardAp", 1), this.apMax() - this.ap);
        if (g > 0) { this.ap += g; this.stats.guardAp += g; note += ` AP+${g}`; }
      }
    }
    let d = Math.max(1, Math.floor(base * rate));
    if (victim.armor > 0 && ((o && o.noArmor) || (basic && src.side === "ally" && this.mod("basicNoArmor", false)))) note += "(装甲無視)";
    else if (victim.armor > 0) { // 装甲: 一撃ごとに armorRed を防ぎ、防いだ分だけ削れる。30以上の一撃は追加で20削る
      const red = Math.min(victim.armorRed + (basic && src.side === "ally" ? this.mod("armorRed", 0) : 0), d - 1, victim.armor);
      d -= red; victim.armor = Math.max(0, victim.armor - red - (d >= 30 ? 20 : 0));
      note += victim.armor > 0 ? `(装甲-${red})` : "(装甲破壊!)";
    }
    victim.hp = Math.max(0, victim.hp - d);
    if (victim.side === "ally") victim.tookTurn = (victim.tookTurn || 0) + d; // 後の先
    if (victim.side === "ally" && victim.endure && single && src.side === "enemy") { victim.grit = Math.min(3, (victim.grit || 0) + 1); victim.gritNext = 1 + 0.25 * victim.grit; } // 耐え忍び
    if (victim.side === "ally" && victim.thorns && src.side === "enemy" && src.hp > 0) bleedE(this, src, 2, 6); // 棘鎧
    if (victim.side === "enemy" && src.coat && victim.hp > 0) bleedE(this, victim, 2, 6); // 毒塗り
    if (victim.side === "enemy" && victim.markHeal > 0 && src.side === "ally" && src.max && src.hp > 0) { const h = this.heal(src, 4); if (h) this.fx({ k: "heal", id: src.id, hp: src.hp }); } // 見立て
    if (victim.hp <= 0 && victim.side === "ally" && !victim.lsUsed && traitOf(victim) && traitOf(victim).self && traitOf(victim).self.lethal) {
      victim.lsUsed = true; victim.hp = 1; this.say(`${victim.name} は踏みとどまった(${traitOf(victim).name})`, "heal"); this.fx({ k: "heal", id: victim.id, hp: 1 }); // 1戦闘に1回
    }
    if (victim.hp <= 0 && victim.side === "ally" && this.vest && this.vest.lastStand && !this.vestStand) { // 遺物(極): 各戦闘で一度だけ
      this.vestStand = true; victim.hp = 1; this.say(`${victim.name} は踏みとどまった(遺物)`, "heal"); this.fx({ k: "heal", id: victim.id, hp: 1 });
    }
    // 照準(aimT)を構えているユニットは、breakAt 以上のダメージで照準が外れる
    if (victim.aimT && victim.ai === "sniper") { victim.aimDmg = (victim.aimDmg || 0) + d; if (victim.aimDmg >= this.mod("breakAt", victim.breakAt || 15)) { victim.aimT = null; victim.aimDmg = 0; note += "(狙いが外れた)"; } }
    { const main = `${src.name} → ${victim.name} ${d}`, cls = victim.side === "ally" ? "hurt" : "deal"; // 1行は全角21文字まで。収まらない注記は次の行へ
      if (!note || textW(main + note) <= LOG_W) this.say(main + note, cls); else { this.say(main, cls); let ln = "　"; for (const p of note.match(/\([^)]*\)|[^(]+/g)) { if (textW(ln + p) > LOG_W && ln.trim()) { this.say(ln, "note"); ln = "　"; } ln += p; } if (ln.trim()) this.say(ln, "note"); } }
    this.fx({ k: "hit", id: victim.id, d, hp: victim.hp, guard: !!victim.guard });
    this.on("afterHit", { src, victim, d, basic, single });
    if (traitOf(src) && traitOf(src).self && traitOf(src).self.afterHit && src.hp > 0) traitOf(src).self.afterHit(this, src, victim, d);
    if (victim.guard && single && victim.side === "ally" && src.side === "enemy" && src.hp > 0) this.on("guardedHit", { victim, src, d });
    if (victim.thornIt && single && src.side === "enemy" && src.hp > 0 && victim.hp > 0) { this.say(`荊が ${src.name} を裂いた`, "skill"); this.hit({ name: "荊の束", side: "ally", id: "thornIt" }, src, this.mod("counterDmg", victim.thornIt), false); }
    if (victim.counter && single && src.side === "enemy" && src.hp > 0 && victim.hp > 0) {
      const c = this.mod("counterDmg", victim.counter); this.say(`${victim.name} の反撃!`, "skill"); this.hit({ name: victim.name, side: "ally", id: victim.id }, src, c, false);
    }
    if (victim.hp <= 0) {
      this.say(`${victim.name} は倒れた`, "down"); this.fx({ k: "down", id: victim.id, hp: 0 });
      if (victim.side === "ally") { this.stats.anyDown = true; this.on("allyDown", victim); }
      if (victim.side === "enemy") {
        this.on("enemyDown", { victim, src, basic });
        for (const x of this.alive(this.enemies)) { const f = ENEMY_AI[x.ai] && ENEMY_AI[x.ai].onFriendDown; if (f) f(this, x, victim); }
      }
    }
    return victim;
  }
  // 消耗品: 行動とは別枠で、作戦を立てている間にその場で使う(1ターンに1個まで)
  canUseItem() { return (this.itemT !== this.turn || (this.itemN || 1) < this.mod("itemPerTurn", 1)) && !this.result; }
  // 行動を使わないスキル(SKILLS[id].free): 作戦を立てている間にその場で使う。1人1ターンに1回
  canFree(u, id) { const s = SKILLS[id]; return !!(s && s.free && u.hp > 0 && !u.locked && !u.stunNow && u.skills.includes(id) && u.freeT !== this.turn && !this.result && skOf(u, id).cost <= this.ap); }
  useFree(u, id) {
    if (!this.canFree(u, id)) return false;
    const sk = skOf(u, id); this.ap -= sk.cost; u.freeT = this.turn; this.stats.skills++;
    SKILLS[id].use(this, u, null, sk.val);
    return true;
  }
  useItemNow(k, target) {
    const it = ITEMS[k], idx = this.items.indexOf(k);
    if (!it || idx < 0 || !this.canUseItem()) return false;
    if (it.tgt === "ally" && (!target || target.hp <= 0)) return false;
    if (it.tgt === "enemy" && (!target || target.hp <= 0)) return false;
    if (it.tgt === "down" && (!target || target.hp > 0 || target.side !== "ally")) return false;
    this.items.splice(idx, 1); this.stats.items++; this.itemN = this.itemT === this.turn ? (this.itemN || 1) + 1 : 1; this.itemT = this.turn;
    this.say(`${it.name}を使った${target ? `(${target.name})` : ""}`, "skill");
    it.use(this, { name: it.name, side: "ally", id: "item", atk: 0, bonus: 0 }, target);
    return true;
  }
  // 1つの行動を実行。味方の基本行動(guard/attack/item/skill)は core、それ以外は ACTIONS[kind].act
  act(a) {
    const u = a.actor;
    switch (a.kind) {
      case "guard":
        if (u.noGuard) { this.say(`${u.name} は目が眩み、ガードできない`, "miss"); return; }
        u.guard = true; this.stats.guards++; this.say(`${u.name} はガードを固めた`); this.fx({ k: "guard", id: u.id }); this.on("afterGuard", u); return;
      case "attack":
        if (a.target.hp <= 0) { this.stats.fizzles++; this.say(`${u.name} の攻撃は空振り`, "miss"); return; }
        { const n = this.mod("basicHits", 1); for (let i = 0; i < n && a.target.hp > 0; i++) this.hit(u, a.target, this.mod("basicAtk", u.atk), true, true); } return;
      case "item": {
        const it = ITEMS[a.item], idx = this.items.indexOf(a.item);
        if (a.target && a.target.hp <= 0) { this.stats.fizzles++; this.say(`${u.name} の${it.name}は不発(対象不在)。消費しない`, "miss"); return; }
        if (idx < 0) { this.say(`${it.name}がない`, "miss"); return; }
        this.items.splice(idx, 1); this.stats.items++;
        this.say(`${u.name} は${it.name}を使った`, "skill");
        it.use(this, u, a.target);
        return;
      }
      case "skill": {
        const s = skOf(u, a.skill);
        if (u.locked) { this.say(`${u.name} は封じられ、スキルが使えない`, "miss"); return; }
        const downT = SKILLS[a.skill].tgt === "down";
        if (downT && a.target && a.target.hp > 0) { this.stats.fizzles++; this.say(`${u.name} の${s.name}は不要になった。APは戻る`, "miss"); return; }
        if (!downT && a.target && a.target.hp <= 0) { this.stats.fizzles++; this.say(`${u.name} の${s.name}は不発(対象不在)。APは戻る`, "miss"); return; }
        if (this.ap < s.cost) { this.say(`${u.name} の${s.name}はAP不足`, "miss"); return; }
        this.ap -= s.cost; this.stats.skills++; if (s.heavy) this.stats.heavy++;
        this.say(`${u.name} の${s.name}!(AP-${s.cost})`, "skill");
        this.curSkill = s; SKILLS[a.skill].use(this, u, a.target, s.val); this.curSkill = null;
        this.on("afterSkill", { u, skill: a.skill, s, target: a.target });
        return;
      }
    }
    const d = ACTIONS[a.kind];
    if (d && d.act) d.act(this, u, a);
  }
}

// ===== 先読みボット =====
// 毎ターン、行動の組み合わせをすべて試す。各組み合わせを複数の「ありうる世界」で解決し、
// その後数ターンを rollout 用の簡易ボットで進めて評価し、平均が最も良い手を選ぶ。
// 見えていない情報は content の Smart.OPT.resample で世界ごとに仮定し直す(ずるをしない)。
const Smart = (() => {
  const OPT = { samples: 3, depth: 3, maxCombos: 700, rollout: null, resample: null, scoreExtra: null };
  function options(b, u) {
    if (u.stunNow) return [{ kind: "wait" }];
    const en = b.alive(b.enemies), al = b.alive(b.party), out = [];
    for (const e of en) out.push({ kind: "attack", t: e });
    if (!u.noGuard) out.push({ kind: "guard" });
    for (const id of (u.locked ? [] : u.skills)) {
      const sk = skOf(u, id), def = SKILLS[id];
      if (def.free) continue; // 行動を使わないスキルは行動の候補に入れない
      if (sk.cost > b.ap) continue;
      const ok = t => !def.useful || def.useful(b, u, t);
      if (sk.tgt === "enemy") for (const e of en) out.push({ kind: "skill", skill: id, t: e, cost: sk.cost });
      else if (sk.tgt === "ally") for (const a of al) { if (ok(a)) out.push({ kind: "skill", skill: id, t: a, cost: sk.cost }); }
      else if (sk.tgt === "other") for (const a of al) { if (a !== u) out.push({ kind: "skill", skill: id, t: a, cost: sk.cost }); }
      else if (sk.tgt === "down") for (const a of b.party) { if (a.hp <= 0) out.push({ kind: "skill", skill: id, t: a, cost: sk.cost }); }
      else out.push({ kind: "skill", skill: id, cost: sk.cost });
    }
    for (const it of (OPT.itemActs ? new Set(b.items) : [])) { // 消耗品は行動ではなくなった(Bots の autoItem で使う)
      const def = ITEMS[it];
      if (def.tgt === "none") { out.push({ kind: "item", item: it }); continue; }
      for (const a of al) if (!def.useful || def.useful(b, a)) out.push({ kind: "item", item: it, t: a });
    }
    return out;
  }
  function combos(b) {
    const al = b.alive(b.party), lists = al.map(u => options(b, u));
    const res = [];
    const rec = (i, cur, ap, items) => {
      if (res.length >= OPT.maxCombos * 4) return;
      if (i === al.length) { res.push(cur); return; }
      for (const o of lists[i]) {
        const c = o.cost || 0;
        if (c > ap) continue;
        let its = items;
        if (o.kind === "item") { const k = its.indexOf(o.item); if (k < 0) continue; its = its.slice(); its.splice(k, 1); }
        rec(i + 1, cur.concat([{ ...o, actor: al[i] }]), ap - c, its);
      }
    };
    rec(0, [], b.ap, [...b.items]);
    if (res.length > OPT.maxCombos) {
      const step = res.length / OPT.maxCombos;
      return Array.from({ length: OPT.maxCombos }, (_, i) => res[Math.floor(i * step)]);
    }
    return res;
  }
  function mapAct(o, b, c) {
    const f = u => u && (u.side === "ally" ? c.party[b.party.indexOf(u)] : c.enemies[b.enemies.indexOf(u)]);
    return { actor: f(o.actor), kind: o.kind, skill: o.skill, item: o.item, target: f(o.t) };
  }
  function score(c) {
    const r = c.result;
    let v = r === "win" ? 3000 : r === "lose" ? -3000 : 0;
    for (const u of c.party) if (u.hp > 0) {
      let t = 1.6 * u.hp + 50;
      for (const k in STATUSES) t -= u[k] ? STATUSES[k].badness || 0 : 0;
      v += t;
    }
    for (const e of c.enemies) if (e.hp > 0) v -= e.hp + 25;
    if (OPT.scoreExtra) v += OPT.scoreExtra(c);
    return v + c.ap * 3 + c.items.length * 6 + (CFG.healRule === "pool" ? c.med.left * 0.8 : 0);
  }
  function decide(b) {
    const list = combos(b);
    // 本物の戦闘の乱数とは無関係な系列を使う(未来を覗かないため)
    const seeds = Array.from({ length: OPT.samples }, (_, i) => (Math.imul(b.rs ^ 0x5bd1e995, 0x27d4eb2d) + (i + 1) * 0x9e3779b9) >>> 0);
    let best = null, bestV = -Infinity;
    for (const combo of list) {
      let tot = 0;
      for (const sd of seeds) {
        const c = b.clone(sd);
        if (OPT.resample) OPT.resample(c);
        c.resolve(combo.map(o => mapAct(o, b, c)));
        for (let d = 0; d < OPT.depth && !c.result; d++) { c.startTurn(); c.resolve(Bots[OPT.rollout](c)); }
        tot += score(c);
      }
      if (tot > bestV) { bestV = tot; best = combo; }
    }
    return best.map(o => ({ actor: o.actor, kind: o.kind, skill: o.skill, item: o.item, target: o.t }));
  }
  return { decide, OPT };
})();

// 単発戦闘を n 回。Bots は content 側で定義(Bots["先読み"] は Smart を使う)
function simulate(botName, enc, n = 1000) {
  let wins = 0, turns = 0, hp = 0, wasted = 0, gap = 0, bleed = 0;
  for (let i = 0; i < n; i++) {
    const b = new Battle(enc, i + 1);
    while (!b.result && b.turn < 60) { b.startTurn(); b.resolve(Bots[botName](b)); }
    if (b.result === "win") { wins++; turns += b.turn; hp += b.party.reduce((s, u) => s + u.hp, 0); }
    wasted += b.stats.wasted; gap += b.stats.guardAp; bleed += b.stats.bleedDmg;
  }
  const w = Math.max(wins, 1);
  return { win: wins / n, turns: turns / w, hp: hp / w, wasted: wasted / n, guardAp: gap / n, bleed: bleed / n };
}

// ===== 戦闘の保存(参照はidに置き換え、読み込みで付け直す) =====
function plainUnit(u) { const o = { ...u }; for (const k of ["coverBy", ...ENEMY_REFS]) if (o[k]) o[k] = o[k].id; return o; }
function saveBattle(b) {
  const ref = u => u ? u.id : null;
  const o = {
    enemies: b.enemies.map(plainUnit), intents: b.intents.map(a => ({ ...a, actor: ref(a.actor), target: ref(a.target), targets: a.targets ? a.targets.map(ref) : undefined })),
    startHp: [...b.startHp].map(([u, h]) => [u.id, h]), ap: b.ap, turn: b.turn, scoutLeft: b.scoutLeft, reveal: b.reveal, smoke: b.smoke, smokeP: b.smokeP || 0, etrap: b.etrap || 0, itemT: b.itemT || 0, x2: { hymn: b.hymn || 0, vest: b.vest || null, ap1: b.ap1 || 0, whistleT: b.whistleT || 0, itemN: b.itemN || 0, stoneOn: !!b.stoneOn, trapN: b.trapN || 0, trapV: b.trapV || 0, confuse: b.confuse || 0, freezeNext: !!b.freezeNext, bank: b.bank || 0 },
    apNext: b.apNext || 0, trap: b.trap || 0, taunt: ref(b.taunt),
  };
  for (const k of BATTLE_REFS) o[k] = ref(b[k]);
  o.stats = b.stats; o.rs = b.rs; o.log = b.log.slice(-40);
  return o;
}
function loadBattle(x, members, items, med, relics) {
  const b = Object.create(Battle.prototype);
  b.party = members; b.items = items; b.med = med; b.relics = new Set(relics);
  b.enemies = x.enemies.map(e => ({ ...e }));
  const any = id => id == null ? null : (members.find(u => u.id === id) || b.enemies.find(e => e.id === id) || null);
  for (const e of b.enemies) { for (const k of ENEMY_REFS) e[k] = any(e[k]); e.coverBy = null; }
  for (const k of BATTLE_REFS) b[k] = any(x[k]);
  b.intents = x.intents.map(a => ({ ...a, actor: any(a.actor), target: any(a.target), targets: a.targets ? a.targets.map(any) : undefined }));
  b.startHp = new Map(x.startHp.map(([id, h]) => [any(id), h]));
  Object.assign(b, { ap: x.ap, turn: x.turn, scoutLeft: x.scoutLeft, reveal: x.reveal, smoke: x.smoke, smokeP: x.smokeP || 0, etrap: x.etrap || 0, itemT: x.itemT || 0, ...(x.x2 || {}), apNext: x.apNext, trap: x.trap, stats: x.stats, rs: x.rs, log: x.log });
  b.taunt = any(x.taunt);
  return b;
}
