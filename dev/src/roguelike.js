// =====================================================================
// roguelike.js — 旧版の連戦(ローグライク)部分。新作(一本道RPG)では参考用
// ステージ3つ × 8地点 + ボス。行き先は3択(戦闘/強敵/イベント/トレーダー/安全地帯)。
// HP・状態異常・所持品は戦闘をまたいで持ち越す。途中保存(saveRun/loadRun)つき
// =====================================================================
const NODE = {
  battle: { name: "戦闘", note: "クレジットと物資" },
  elite: { name: "強敵", note: "スキル獲得(3択)" },
  event: { name: "イベント", note: "何が起きるかは分からない" },
  trader: { name: "トレーダー", note: "売買・治療・強化" },
  rest: { name: "安全地帯", note: "全員HP+35%、骨折が治る" },
};
const RUN_STEPS = 8; // ステージ1〜3の地点数(この後にボス)。ステージごとの値は STAGES[i].steps
const FRAG_NEED = 3; // Exodus Portへの通行証の断片(各ステージ1つまで)
const BRIBE = 120;
const SMALL_UP_P = 0.3; // 通常戦闘の成長3択に「強化」が出る確率
const CHECKPOINT = [["argus"], ["garrison"], ["garrison", "garrison"]]; // 検問所の見張り(ステージ1〜3)
// ステージ構成(仮)。各ステージでマップを1つ抽選し、そのマップのボスが最後に出る
const MAPS = {
  harbor:     { name: "Harbor Yard", boss: ["zarev", "escort", "escort"], bossName: "Zarev", intro: "工場地帯の寮に、Zarevと護衛が陣取っている。" },
  mainst:     { name: "Main Street", boss: ["borov", "escort", "sniper"], bossName: "Borov", intro: "自動車販売店に、機銃を据えたBorovが籠もっている。" },
  oldtown:  { name: "Old Town", boss: ["strak", "escort", "escort"], bossName: "Warden Strak", intro: "警棒を提げた元警官、Warden Strakが部下を連れて歩いている。" },
  northwoods:       { name: "North Woods", boss: ["mirash", "escort", "escort"], bossName: "Mirash", intro: "製材所の奥から、Mirashのスコープが光った。" },
  plant7:     { name: "Plant No.7", boss: ["hammerhead"], bossName: "Hammerhead", intro: "工場の暗がりに、ハンマーを引きずる音が響く。Hammerheadだ。" },
  ringmall: { name: "Ring Mall", boss: ["rex"], bossName: "Rex", intro: "モールの通路を、重装備のRexが機関銃を構えて歩いてくる。" },
  northcape:   { name: "North Cape", boss: ["rook", "mortar", "kestrel"], bossName: "The Hounds", intro: "岬の灯台に、3人組の傭兵部隊The Houndsが陣取っている。1人倒すと、残りが激昂する。" },
  oldbase:     { name: "Old Base", boss: ["grom", "gguard", "gguard", "gguard"], bossName: "Colonel Grom", intro: "軍事基地の中庭を、Colonel Gromの部隊が固めている。" },
  exodus:     { name: "Exodus Port", boss: ["vorne", "shieldman", "gunner"], bossName: "Commander Vorne", intro: "最後の脱出船の前に、封鎖部隊OBSIDIANの司令官Vorneが立ちはだかる。部下が倒れると、本人が前に出てくる。" },
  lakeside:   { name: "Lakeside Resort", boss: ["ven", "escort", "escort"], bossName: "Doktor Ven", intro: "保養所の医務室。Doktor Venが手下を治療しながら待ち構える。" },
};
const STAGES = [
  { maps: ["harbor", "mainst", "oldtown"], scale: { hp: 1, atk: 1 }, steps: RUN_STEPS,
    early: [["strayW"], ["strayW", "strayW"], ["strayS"], ["dog"], ["looter"], ["strayW", "dog"]],
    late: [["strayT", "strayT", "strayT"], ["stray"], ["strayS", "vet"], ["sniper", "strayW"], ["thrower", "strayW"], ["brute", "strayT"], ["smedic", "strayS"], ["lookout", "strayW", "dog"]],
    elite: [["argus", "argus"], ["argusH"], ["argus", "sniper"], ["brute", "argus"], ["argus", "smedic"]] },
  { maps: ["northwoods", "plant7", "ringmall"], scale: { hp: 1.22, atk: 1.12 }, steps: RUN_STEPS,
    early: [["volk"], ["strayS", "strayS"], ["zealot"], ["grenadier"], ["jammer", "strayW"], ["smuggler"], ["dog", "dog", "looter"]],
    late: [["volk", "strayW"], ["zealot", "zealot"], ["argus", "volk"], ["sniper", "volk"], ["strayT", "strayT", "vet"], ["preacher", "zealot"], ["trapper", "volk"], ["bomber", "volk"], ["grenadier", "strayS"], ["jammer", "zealot"]],
    elite: [["volk", "volk"], ["argusH", "strayS"], ["zealot", "zealot", "zealot"], ["preacher", "zealot", "strayW"], ["grenadier", "volk"], ["bomber", "trapper", "strayS"]] },
  { maps: ["northcape", "oldbase", "lakeside"], scale: { hp: 1.42, atk: 1.24 }, steps: RUN_STEPS,
    early: [["garrison"], ["deserter"], ["volk", "strayS"], ["sapper"], ["hunter"], ["gmedic", "strayS"]],
    late: [["garrison", "strayS"], ["deserter", "deserter"], ["volk", "argus"], ["zealot", "zealot"], ["garrison", "sniper"], ["riot", "deserter"], ["gmedic", "garrison"], ["hunter", "sniper"], ["sapper", "deserter"], ["bomber", "garrison"]],
    elite: [["garrison", "garrison"], ["deserter", "deserter", "strayS"], ["argusH", "sniper"], ["riot", "gmedic", "strayS"], ["hunter", "hunter", "sapper"]] },
  // ステージ4(隠し): 断片が3つ揃ったときだけ進める。短い(4地点)代わりに敵は全員OBSIDIAN
  { maps: ["exodus"], scale: { hp: 1.7, atk: 1.5 }, steps: 4, secret: true,
    early: [["obsOp", "obsBr"], ["obsBr", "garrison"], ["obsMk", "obsOp"], ["obsCtrl", "obsOp"], ["sentry", "obsBr"]],
    late: [["obsMk", "obsOp", "obsBr"], ["obsOp", "obsOp", "obsMk"], ["obsBr", "obsBr", "obsMk"], ["obsCtrl", "obsMk", "obsOp"], ["sentry", "obsOp", "obsBr"]],
    elite: [["obsOp", "obsBr", "obsMk"], ["obsOp", "obsOp", "obsBr"], ["sentry", "obsCtrl", "obsOp"]] },
];
const LAST_STAGE = 3;          // ここのボスを倒せば通常クリア
const TRUE_STAGE = STAGES.length; // ここのボスを倒せば真のクリア
const EVENTS = ["jacket", "wounded", "stash", "cabin", "cache", "vehicle", "galtJob", "mayCall"];
const TRADERS = {
  Galt: "武器商。手榴弾、スキル購入、スキル強化",
  May: "医療。治療、医薬品",
  Haze: "改造屋。レリック、スキル強化",
};

class Run {
  rand() { // 状態をthis.rrsに持つ(保存できるように)
    const a = this.rrs = (this.rrs + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  constructor(seed = Date.now(), partyNames = CFG.party, opts = {}) {
    this.seed = seed; this.rrs = (seed ^ 0x9e3779b9) >>> 0;
    this.members = PARTY_ALL.filter(p => partyNames.includes(p.name)).map((p, i) => makeMember(p, false, i));
    this.items = ["medkit"]; this.rub = 60; this.med = { left: CFG.medStart };
    this.stage = 1; this.map = this.pick(STAGES[0].maps); this.step = 0; this.journal = [];
    this.phase = "map"; this.nodes = this.genNodes(); this.offer = null; this.battle = null; this.event = null;
    this.relics = []; this.quest = null;
    this.frags = 0; this.fragStage = false; this.pendingFrag = false; this.clearType = null;
    this.lockedRelics = opts.lockedRelics || []; this.bossesKilled = []; this.diff = opts.diff || "silver"; this.obsKills = 0;
    this.stats = { battles: 0, elites: 0, skillsGot: 0, upgrades: 0 };
  }
  has(r) { return (this.relics || []).includes(r); }
  relicPool(tiers) { return Object.keys(RELICS).filter(r => !this.relics.includes(r) && !(this.lockedRelics || []).includes(r) && (!tiers || tiers.includes(RELICS[r].tier))); }
  // レア度を引いてから、その格のレリックを1つ(格が空なら別の格へ)。w: {c,u,r} の重み
  rollRelic(w = { c: 55, u: 33, r: 12 }) {
    const x = this.rand() * (w.c + w.u + w.r), t = x < w.c ? "c" : x < w.c + w.u ? "u" : "r";
    for (const tt of [t, "u", "c", "r"]) { const p = this.relicPool([tt]); if (p.length) return this.pick(p); }
    return null;
  }
  // ボス報酬の3択(ボスの格が足りなければ「まれ」で埋める)
  bossRelicOffer() {
    const p = this.relicPool(["b"]).map(r => [this.rand(), r]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 3);
    if (p.length < 3) for (const r of this.relicPool(["r"])) if (p.length < 3 && !p.includes(r)) p.push(r);
    return p;
  }
  chooseRelic(i) { if (!this.relicOffer) return; const r = i == null ? null : this.relicOffer[i]; if (r) { this.gainRelic(r); if (this.reward) this.reward.relic = r; } this.relicOffer = null; }
  gainRelic(r) {
    if (!r || this.has(r)) return;
    this.relics.push(r); this.note(`レリック「${RELICS[r].name}」を入手`);
    if (r === "armor") for (const u of this.members) { u.max += 25; u.hp += 25; u.spd -= 2; }
    if (r === "kevlar") for (const u of this.members) { u.max += 15; u.hp += 15; }
  }
  pick(arr) { return arr[Math.floor(this.rand() * arr.length)]; }
  note(t) { this.journal.push(t); }
  get stageDef() { return STAGES[(this.stage || 1) - 1]; }
  get steps() { return this.stageDef.steps || RUN_STEPS; }
  gainFrag(why) {
    if (this.fragStage || this.stage > LAST_STAGE) return false;
    this.frags++; this.fragStage = true; this.note(`通行証の断片を入手(${why}) ${this.frags}/${FRAG_NEED}`); return true;
  }
  genNodes() {
    if (this.step >= this.steps) return [{ type: "boss" }];
    const w = this.step < 2 ? { battle: 5, event: 3, trader: 1 } : { battle: 4, elite: 2, event: 3, trader: 2, rest: 2 };
    const out = [];
    const NN = this.has("compass") ? 4 : 3;
    while (out.length < NN) {
      let r = this.rand() * Object.values(w).reduce((a, b) => a + b), t;
      for (const k in w) { r -= w[k]; if (r <= 0) { t = k; break; } }
      t = t || "battle";
      if (out.filter(n => n.type === t).length >= 2) continue;
      if (t !== "battle" && t !== "event" && out.some(n => n.type === t)) continue;
      out.push(t === "trader" ? { type: t, who: this.pick(Object.keys(TRADERS)) } : { type: t });
    }
    if (!out.some(n => n.type === "battle" || n.type === "elite")) out[0] = { type: "battle" };
    return out;
  }
  choose(i) {
    const n = this.nodes[i];
    if (!n) return; // 古い画面のボタンが押された場合
    const sd = this.stageDef;
    if (n.type === "battle") return this.startBattle(this.pick(this.step < 3 ? sd.early : sd.late), "battle");
    if (n.type === "elite") { const ids = this.pick(sd.elite); return this.startBattle(diffMods(this.diff).eliteExtra && this.stage >= diffMods(this.diff).eliteExtra ? [...ids, this.pick(sd.early)[0]] : ids, "elite"); }
    if (n.type === "boss") return this.startBattle(MAPS[this.map].boss, "boss");
    if (n.type === "trader") return this.openTrader(n.who);
    if (n.type === "event") return this.openEvent();
    if (n.type === "rest") { for (const u of this.members) { u.hp = Math.min(u.max, Math.max(1, u.hp) + Math.ceil(u.max * (CFG.restHeal + (this.has("ration") ? 0.15 : 0)))); u.fract = false; } this.note("安全地帯で休んだ"); this.restDone = true; this.phase = "rest"; }
  }
  startBattle(ids, kind) {
    const names = { battle: "戦闘", elite: "強敵", boss: "ボス" };
    this.battleKind = kind;
    this.battle = new Battle({ name: names[kind], ids }, (this.rand() * 1e9) | 0, { members: this.members, items: this.items, med: this.med, relics: this.relics, startAp: this.apCarry || 0, scale: this.stageDef.scale, diff: this.battleDiff() });
    this.apCarry = 0;
    this.phase = "battle";
  }
  // 戦闘が終わったら呼ぶ
  endBattle() {
    const b = this.battle, kind = this.battleKind;
    if (this.has("rig")) this.apCarry = Math.floor(b.ap / 2);
    if (b.result === "lose") { this.phase = "over"; this.note(`ステージ${this.stage}の${this.step >= this.steps ? "ボス戦" : (this.step + 1) + "地点目"}で全滅`); return; }
    for (const u of this.members) if (u.hp <= 0) { u.hp = this.has("fieldManual") ? Math.ceil(u.max * 0.25) : 1; u.bleed = u.fract = false; } // 仮: 戦闘不能はHP1で復帰
    const ah = this.has("combatDrug") ? 0 : ((this.has("radio") ? 0.3 : CFG.afterHeal) + (this.has("canteen") ? 0.05 : 0)) * (diffMods(this.diff).heal || 1);
    for (const u of this.members) u.hp = Math.min(u.max, u.hp + Math.ceil(u.max * ah));
    if (kind === "boss") {
      this.stats.bosses = (this.stats.bosses || 0) + 1;
      this.note(`${MAPS[this.map].bossName}を撃破`); (this.bossesKilled = this.bossesKilled || []).push(this.map);
      if (this.stage >= TRUE_STAGE) { this.clearType = "true"; this.phase = "clear"; this.note("Exodus Portから脱出した"); return; }
      if (this.stage >= LAST_STAGE) {
        if (this.frags >= FRAG_NEED) { this.phase = "gate"; return; } // 進むか、ここで脱出するか
        this.clearType = "normal"; this.phase = "clear"; return;
      }
      // ステージクリア報酬: クレジット・レリック・スキル(上限なら強化)・回復
      const rub = 150; this.rub += rub;
      const sh = this.stageHealText();
      this.relicOffer = this.bossRelicOffer();
      this.reward = { rub, loot: [sh], relic: null, stageClear: true };
      this.offer = this.skillOffer(); this.stageAdvance = true;
      this.phase = "reward"; return;
    }
    this.stats.battles++;
    this.obsKills = (this.obsKills || 0) + b.enemies.filter(e => e.hp <= 0 && /^OBS /.test(e.name)).length; // OBSIDIANの兵の撃破数(解放条件用)
    let fragGot = false;
    if (this.pendingFrag) { this.pendingFrag = false; fragGot = this.gainFrag("検問所を突破"); }
    else if (kind === "elite") fragGot = this.gainFrag("強敵から回収");
    let rub = (kind === "elite" ? 100 + Math.floor(this.rand() * 30) : 45 + Math.floor(this.rand() * 30));
    const sl = b.enemies.filter(e => e.loot && e.hp <= 0 && !e.escaped).reduce((x, e) => x + e.loot, 0); // 密輸人などを倒した分
    if (sl) { rub += sl; }
    if (this.has("lootbag")) rub = Math.round(rub * 1.3);
    if (this.has("coins")) rub += 15;
    if (this.has("contract")) rub *= 2;
    const loot = [];
    if (b.stats.escaped) { rub = Math.max(0, rub - FLEE_PENALTY * b.stats.escaped); loot.push(`${b.stats.escaped}体に逃げられた(-${FLEE_PENALTY * b.stats.escaped}cr)`); }
    if (this.quest) { // Galtの依頼: 次の戦闘で誰も倒れずに勝つ
      if (!b.stats.anyDown) { rub += 120; loot.push("依頼達成 +120cr"); this.note("Galtの依頼を達成"); }
      else { loot.push("依頼失敗"); this.note("Galtの依頼に失敗"); }
      this.quest = null;
    }
    this.rub += rub;
    if (this.rand() < (kind === "elite" ? 1 : 0.5)) { const it = this.pick(Object.keys(ITEMS)); if (this.items.length < ITEM_MAX) { this.items.push(it); loot.push(ITEMS[it].name); } }
    if (fragGot) loot.push(`通行証の断片 ${this.frags}/${FRAG_NEED}`);
    this.reward = { rub, loot };
    if (kind === "elite") { this.stats.elites++; this.offer = this.skillOffer(); const r = this.rollRelic(); if (r) { this.gainRelic(r); this.reward.relic = r; } }
    else { this.offer = null; if (kind === "battle") this.small = this.smallOffer(); }
    this.phase = "reward";
  }
  // スキル候補3つ。なるべく別々のキャラから
  // 戦闘に渡す難易度補正(ステージごとの配列なら今のステージの値を選ぶ)
  battleDiff() {
    const m = diffMods(this.diff); if (!m.hp) return null;
    const at = v => Array.isArray(v) ? v[Math.min(this.stage, v.length) - 1] : v;
    return { hp: at(m.hp), atk: at(m.atk), bossHp: at(m.bossHp), bossAtk: at(m.bossAtk) };
  }
  // ステージ突破時の回復(難易度で割合が変わる。外科キットで全回復)
  stageHealText() {
    const full = this.has("surgeon"), rate = full ? 1 : (diffMods(this.diff).stageHeal ?? 0.5);
    for (const u of this.members) { u.hp = Math.min(u.max, u.hp + Math.ceil(u.max * rate)); u.bleed = u.fract = false; }
    return full ? "外科キット: 全員のHPが全回復、状態異常回復" : `全員HP+${Math.round(rate * 100)}%、状態異常回復`;
  }
  skillOffer() {
    const cands = [];
    for (const u of this.members) for (const s of u.pool) if (!u.skills.includes(s)) cands.push({ u, s }); // 枠が埋まっていれば入れ替えで覚える
    const out = [], used = new Set(), N = this.has("manual") ? 4 : 3; // 野戦教本で候補4つ
    const shuffled = cands.map(c => [this.rand(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    for (const c of shuffled) if (out.length < N && !used.has(c.u)) { out.push(c); used.add(c.u); }
    for (const c of shuffled) if (out.length < N && !out.includes(c)) out.push(c);
    return out;
  }
  // ---- スキルの成長 ----
  // 強化できるか(段階の上限まで)
  canLevel(u, s) { return u.skills.includes(s) && skLv(u, s) < skillMaxLv(s); }
  canUpgrade() { return this.members.some(u => u.skills.some(s => this.canLevel(u, s))); }
  // 強化の候補: 強化できるスキル(強化済みも含む)からランダムに3つ。一度出したら使うまで変わらない(選び直しで引き直せない)
  upgradeCands() {
    if (this.upCands && this.upCands.every(c => this.canLevel(c.u, c.s))) return this.upCands;
    const all = []; for (const u of this.members) for (const s of u.skills) if (this.canLevel(u, s)) all.push({ u, s });
    this.upCands = all.map(c => [this.rand(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 3);
    return this.upCands;
  }
  levelUp(u, s, why = "") { if (!this.canLevel(u, s)) return false; this.upCands = null; u.up.push(s); this.stats.upgrades++; this.note(`${why}${u.name} の ${skillInfo(s, skLv(u, s)).name} に強化`); return true; }
  // 覚える。枠が埋まっていれば drop を外して入れ替える(外したスキルの強化は失われる)
  learn(u, s, drop) {
    if (u.skills.includes(s)) return false;
    if (u.skills.length >= SKILL_CAP) {
      if (!drop || !u.skills.includes(drop)) return false;
      u.skills = u.skills.filter(x => x !== drop); u.up = u.up.filter(x => x !== drop); this.note(`${u.name} は ${SKILLS[drop].name} を外した`);
    }
    u.skills.push(s); this.stats.skillsGot++; this.note(`${u.name} が ${SKILLS[s].name} を習得`);
    if (this.has("blackbox")) { const c = []; for (const m of this.members) for (const k of m.skills) if (this.canLevel(m, k)) c.push([m, k]); const x = c.length ? this.pick(c) : null; if (x) this.levelUp(x[0], x[1], "ブラックボックス: "); }
    return true;
  }
  // スキル報酬: i=覚える候補の番号(drop=入れ替えで外すスキル)/ "up" と {u,s}=好きなスキルを1段階強化 / null=見送る(+30cr)
  takeSkill(i, arg) {
    if (this.relicOffer) this.relicOffer = null; // レリックの3択を飛ばした場合
    if (i === "up" && arg) { if (!this.levelUp(arg.u, arg.s)) return false; }
    else if (i != null && this.offer && this.offer[i]) { const { u, s } = this.offer[i]; if (!this.learn(u, s, arg)) return false; }
    else if (this.offer) { this.rub += 30; this.note("スキルを見送り、+30cr"); }
    this.offer = null; this.small = null; this.next(); return true;
  }
  // 通常戦闘の小さな成長(3択): up=好きなスキルを1段階(50%で出る。出ないときは item=消耗品) / hp=1人の最大HP+10 / cr=クレジット
  // 「強化」は SMALL_UP_P の確率で出る(出ないときは消耗品)。成長が速くなりすぎないように
  smallOffer() { const up = this.rand() < SMALL_UP_P; return [up ? { k: "up" } : { k: "item", item: this.pick(Object.keys(ITEMS)) }, { k: "hp" }, { k: "cr", v: 40 + Math.floor(this.rand() * 3) * 10 }]; }
  takeSmall(k, arg) {
    if (k === "up") { if (!arg || !this.levelUp(arg.u, arg.s)) return false; }
    else if (k === "hp") { if (!arg) return false; arg.max += 10; arg.hp += 10; this.note(`${arg.name} の最大HP+10`); }
    else if (k === "item") { const o = (this.small || []).find(x => x.k === "item"); if (!o || this.items.length >= ITEM_MAX) return false; this.items.push(o.item); this.note(`${ITEMS[o.item].name}を手に入れた`); }
    else if (k === "cr") { const o = (this.small || []).find(x => x.k === "cr"); this.rub += o ? o.v : 40; }
    this.small = null; this.offer = null; this.next(); return true;
  }
  // ステージ3のボス後: go=true でExodus Portへ、false でここで脱出(通常クリア)
  gateChoose(go) {
    if (this.phase !== "gate") return;
    if (!go) { this.clearType = "normal"; this.phase = "clear"; this.note("断片を使わずに脱出した"); return; }
    this.note("通行証を組み立て、Exodus Portへ向かう");
    const rub = 150; this.rub += rub;
    const sh = this.stageHealText();
    this.relicOffer = this.bossRelicOffer();
    this.reward = { rub, loot: [sh], relic: null, stageClear: true };
    this.offer = this.skillOffer(); this.stageAdvance = true; this.phase = "reward";
  }
  next() {
    if (this.stageAdvance) { this.stageAdvance = false; this.stage++; this.step = 0; this.fragStage = false; this.map = this.pick(this.stageDef.maps); this.note(`ステージ${this.stage}: ${MAPS[this.map].name}`); }
    else this.step++;
    this.nodes = this.genNodes(); this.phase = "map"; this.event = null; this.shop = null;
  }

  // --- トレーダー ---
  openTrader(who = "Galt") {
    const goods = [], it = k => goods.push({ kind: "item", item: k, price: ITEMS[k].price });
    if (who === "Galt") {
      it("grenade"); it("grenade");
      const offer = this.skillOffer();
      for (const o of offer.slice(0, 2)) goods.push({ kind: "skill", u: o.u, s: o.s, price: 130 });
      goods.push({ kind: "upgrade", price: 90 });
    }
    if (who === "May") {
      goods.push({ kind: "heal", price: 60 });
      it("medkit"); it("medkit"); it("tq"); it("splint");
      if (CFG.healRule === "pool") goods.push({ kind: "med", price: 50 });
    }
    if (who === "Haze") {
      const PR = { c: 120, u: 165, r: 230 }, picked = [];
      for (let k = 0; k < 4 && picked.length < 2; k++) { const r = this.rollRelic({ c: 45, u: 38, r: 17 }); if (r && !picked.includes(r)) picked.push(r); }
      for (const r of picked) goods.push({ kind: "relic", relic: r, price: PR[RELICS[r].tier] + Math.floor(this.rand() * 3) * 10 });
      goods.push({ kind: "upgrade", price: 80 });
    }
    const pm = (this.has("wallet") ? 0.75 : 1) * (this.has("contract") ? 1.5 : 1) * (diffMods(this.diff).price || 1);
    if (pm !== 1) for (const g of goods) g.price = Math.round(g.price * pm);
    this.shop = { who, goods }; this.phase = "trader";
  }
  buy(i, arg) {
    const g = this.shop.goods[i];
    if (!g || g.sold || this.rub < g.price) return false;
    if (g.kind === "item") { if (this.items.length >= ITEM_MAX) return false; this.items.push(g.item); }
    if (g.kind === "skill") { if (!this.learn(g.u, g.s, arg)) return false; }
    if (g.kind === "upgrade") { // arg = {u, s}
      if (!arg || !this.levelUp(arg.u, arg.s)) return false;
    }
    if (g.kind === "med") this.med.left += 100;
    if (g.kind === "relic") this.gainRelic(g.relic);
    if (g.kind === "heal") for (const u of this.members) { u.hp = Math.min(u.max, u.hp + Math.ceil(u.max * 0.4)); u.bleed = u.fract = false; }
    this.rub -= g.price; g.sold = true; return true;
  }

  // --- イベント ---
  openEvent() {
    // 検問所: 断片がまだ取れていないステージ(1〜3)だけ。他のイベントと同じ確率で混ざる
    const pool = !this.fragStage && this.stage <= LAST_STAGE ? [...EVENTS, "checkpoint"] : EVENTS;
    this.event = { id: this.pick(pool), done: null }; this.phase = "event";
  }
  eventView() {
    const id = this.event.id;
    const cp = CHECKPOINT[Math.min(this.stage, 3) - 1], cpName = cp.length > 1 ? `${ENEMIES[cp[0]].name} ${cp.length}人` : ENEMIES[cp[0]].name;
    const V = {
      jacket: { title: "放置されたジャケット", text: "建物の陰にジャケットが落ちている。ポケットが膨らんでいるが、近くで足音もする。",
        opts: ["調べる(物資が出るか、Strayに見つかるか)", "無視して進む"] },
      wounded: { title: "負傷したStray", text: "壁にもたれたStrayが手を上げている。「薬をくれたら金をやる」",
        opts: ["消耗品を1つ渡す(+110cr)", "立ち去る"] },
      stash: { title: "鍵のかかったスタッシュ", text: "古い木箱。こじ開ければ中身は手に入るが、音が響く。",
        opts: ["こじ開ける(誰か1人が被弾 HP-20、+90crと物資)", "放っておく"] },
      cabin: { title: "静かな小屋", text: "しばらく身を潜められそうだ。",
        opts: ["休む(全員HP+30%、骨折は治る)", "武器を整備する(スキル1つを強化)"] },
      cache: { title: "無線で入った情報", text: "近くに隠し物資があるらしい。罠の可能性もある。",
        opts: ["取りに行く(半々で +2物資 / 全員HP-12)", "聞かなかったことにする"] },
      vehicle: { title: "放棄された車両", text: "道路脇に放置された軍用車。荷台に何か積まれているが、周囲は見通しが悪い。",
        opts: ["荷台を漁る(6割でレリック / 4割で待ち伏せされ戦闘)", "通り過ぎる"] },
      galtJob: { title: "Galtからの依頼", text: "「次の戦闘、誰も倒れずに片付けてみせろ。報酬は弾む」",
        opts: ["引き受ける(次の戦闘で誰も倒れずに勝てば +120cr)", "断る"] },
      checkpoint: { title: "封鎖部隊の検問所", text: `道路を塞ぐ検問所。詰所の机に、Exodus Portへの通行証の断片が置かれているのが見える。見張りは${cpName}。`,
        opts: [`強行突破(${cpName}と戦闘。勝てば断片)`, `賄賂を渡す(${BRIBE}cr: 断片を受け取る)`, "立ち去る"] },
      mayCall: { title: "Mayからの無線", text: "「近くにいるなら診てあげる。お代はいただくけれど」",
        opts: ["診てもらう(80cr: 全員全快、状態異常も治る)", "断る"] },
    };
    return V[id];
  }
  eventChoose(i, arg) {
    const id = this.event.id, al = this.members;
    let res = "";
    const gain = () => { const k = this.pick(Object.keys(ITEMS)); if (this.items.length < ITEM_MAX) { this.items.push(k); return ITEMS[k].name; } return "(所持品がいっぱい)"; };
    if (id === "jacket" && i === 0) {
      if (this.rand() < 0.55) res = `${gain()}を見つけた。`;
      else { this.event.done = "Strayに見つかった!"; this.startBattle(["strayW"], "battle"); return; }
    }
    if (id === "wounded" && i === 0) {
      if (!this.items.length) return false;
      this.items.splice(Math.floor(this.rand() * this.items.length), 1); this.rub += 110; res = "Strayはクレジットを投げてよこした。+110cr";
    }
    if (id === "stash" && i === 0) {
      const v = this.pick(al.filter(u => u.hp > 20) .length ? al.filter(u => u.hp > 20) : al);
      v.hp = Math.max(1, v.hp - 20); this.rub += 90; res = `${v.name} が被弾した(HP-20)。+90cr、${gain()}を手に入れた。`;
    }
    if (id === "cabin" && i === 0) { for (const u of al) { u.hp = Math.min(u.max, u.hp + Math.ceil(u.max * 0.3)); u.fract = false; } res = "全員が少し回復した。"; }
    if (id === "cabin" && i === 1) {
      if (!arg || !this.levelUp(arg.u, arg.s)) return false;
      res = `${arg.u.name} の ${skOf(arg.u, arg.s).name} に強化した。`;
    }
    if (id === "cache" && i === 0) {
      if (this.rand() < 0.5) res = `${gain()}と${gain()}を回収した。`;
      else { for (const u of al) u.hp = Math.max(1, u.hp - 12); res = "罠だった。全員HP-12。"; }
    }
    if (id === "vehicle" && i === 0) {
      const r = this.rollRelic({ c: 70, u: 30, r: 0 });
      if (this.rand() < 0.6 && r) { this.gainRelic(r); res = `荷台からレリック「${RELICS[r].name}」を見つけた。`; }
      else { this.event.done = "待ち伏せだ!"; this.startBattle(["strayS", "strayW"], "battle"); return true; }
    }
    if (id === "galtJob" && i === 0) { this.quest = { type: "noDown" }; res = "依頼を引き受けた。次の戦闘で誰も倒れずに勝てば報酬。"; }
    if (id === "mayCall" && i === 0) {
      if (this.rub < 80) return false;
      this.rub -= 80; for (const u of al) { u.hp = u.max; u.bleed = u.fract = false; } res = "全員の手当てが済んだ。";
    }
    if (id === "checkpoint") {
      if (i === 0) { this.pendingFrag = true; this.event.done = "検問所に突入した!"; this.startBattle(CHECKPOINT[Math.min(this.stage, 3) - 1], "battle"); return true; }
      if (i === 1) { if (this.rub < BRIBE) return false; this.rub -= BRIBE; this.gainFrag("賄賂"); res = `見張りは黙って断片を差し出した。-${BRIBE}cr(断片 ${this.frags}/${FRAG_NEED})`; }
      if (i === 2) res = "検問所を避けて進んだ。";
      this.event.done = res; this.note(res); return true;
    }
    if (i === 1 && id !== "cabin") res = "何もせずに進んだ。";
    this.event.done = res; this.note(res);
    return true;
  }
}

// ===== 実績による解放(周回をまたいで残るのは「解放済みのもの」だけ) =====
// 条件と解放内容は仮。t = 通算の記録(終わった周回の合計 + 今の周回)
// cond=表示する条件 / val(t)=今の値 / need=必要な値(両方で進み具合を出す)
// やり込み用の解放(元ボス・OBSIDIAN)は回数を重ねる条件にしてある。idを変えると、前の条件で解放済みでも解放し直しになる
const U = (id, kind, key, cond, need, val) => ({ id, kind, key, cond, need, val, test: t => val(t) >= need });
const UNLOCKS = [
  U("volkRecon", "char", "VOLK Recon", "ステージ1のボスを倒す", 1, t => t.maxBossStage >= 1 ? 1 : 0),
  U("argusRecon", "char", "ARGUS Recon", "ステージ2のボスを倒す", 1, t => t.maxBossStage >= 2 ? 1 : 0),
  U("vesna2", "char", "Vesna", "通算8回出撃する", 8, t => t.runs),
  U("hawke2", "char", "Hawke", "強敵を通算15回倒す", 15, t => t.elites),
  U("noor2", "char", "Noor", "脱出に通算3回成功する(通常クリア以上)", 3, t => t.clears),
  U("kodiak2", "char", "Kodiak", "ステージ3のボスを通算3回倒す", 3, t => t.s3Kills),
  U("hammer2", "char", "Hammerhead", "Hammerheadを通算10回倒す", 10, t => t.bossKills.plant7 || 0),
  U("mirash2", "char", "Mirash", "Mirashを通算10回倒す", 10, t => t.bossKills.northwoods || 0),
  U("ven2", "char", "Doktor Ven", "Doktor Venを通算10回倒す", 10, t => t.bossKills.lakeside || 0),
  U("obsop2", "char", "OBS Operator", "OBSIDIANの兵を通算60体倒す", 60, t => t.obsKills),
  U("vorne2", "char", "Commander Vorne", "Commander Vorneを通算10回倒す", 10, t => t.bossKills.exodus || 0),
  U("sable", "char", "Sable", "LOCKDOWNで真のクリア", 1, t => t.trueBy.gold ? 1 : 0),
  U("dogtag", "relic", "dogtag", "強敵を通算5回倒す", 5, t => t.elites),
  U("wallet", "relic", "wallet", "通算3回出撃する", 3, t => t.runs),
  U("holo", "relic", "holo", "一度脱出に成功する(通常クリア以上)", 1, t => t.clears),
  U("rig", "relic", "rig", "1回の出撃で通行証の断片を3つ集める", 3, t => t.maxFrags),
  U("lootbag", "relic", "lootbag", "通算10回出撃する", 10, t => t.runs),
  U("manual", "relic", "manual", "強敵を通算25回倒す", 25, t => t.elites),
  U("flare", "relic", "flare", "ボスを通算10回倒す", 10, t => Object.values(t.bossKills).reduce((a, b) => a + b, 0)),
  U("adrenal", "relic", "adrenal", "ステージ3のボスを通算5回倒す", 5, t => t.s3Kills),
  U("goggles", "relic", "goggles", "OBSIDIANの兵を通算20体倒す", 20, t => t.obsKills),
  U("ceramic", "relic", "ceramic", "真のクリアを1回達成する", 1, t => t.trueClears),
  U("surgeon", "relic", "surgeon", "LOCKDOWNで脱出に成功する(通常クリア以上)", 1, t => t.clearBy.gold ? 1 : 0),
];
const META_VER = 1;
// 難易度(名前は仮。シルバーが現在の内容。ゴールド以降は未実装で、解放条件だけ決めてある)
// id は内部用(保存データの互換のため silver/gold/diamond のまま)。表示名は name
// mods: hp/atk=雑魚の補正, bossHp/bossAtk=ボスの補正, heal=戦闘後の回復の倍率, stageHeal=ステージ突破時の回復割合,
//       price=トレーダー価格の倍率, eliteExtra=このステージ以降、強敵戦に1体追加
const DIFFS = [
  { id: "silver", name: "PATROL", desc: "標準の難易度", ready: true, mods: {} },
  { id: "gold", name: "LOCKDOWN", desc: "敵が強くなる(HP+3〜9%・攻撃+2〜6%、ボスも。ステージ1は控えめで、ステージ3が最も厳しい)、戦闘後の回復15%→10%、ステージ突破時の回復50%→35%、トレーダー価格+25%", need: "silver", ready: true,
    // hp/atk/bossHp/bossAtk は配列ならステージごとの値(1〜4)。序盤は控えめ、後半ほど厳しく
    mods: { hp: [1.03, 1.06, 1.09, 1.05], atk: [1.02, 1.04, 1.06, 1.03], bossHp: [1.03, 1.06, 1.09, 1.05], bossAtk: [1.02, 1.04, 1.06, 1.03], heal: 2 / 3, stageHeal: 0.35, price: 1.25 } },
  { id: "diamond", name: "BLACKOUT", desc: "さらに上の段階(準備中)", need: "gold", ready: false, mods: {} },
];
const diffMods = id => (DIFFS.find(d => d.id === id) || DIFFS[0]).mods;
function diffOpen(m, id) { const d = DIFFS.find(x => x.id === id); return !d.need || !!(m.trueBy && m.trueBy[d.need]); }
function newMeta() { return { v: META_VER, unlocked: [], done: { runs: 0, elites: 0, clears: 0, trueClears: 0 }, maxBossStage: 0, maxFrags: 0, bosses: [], cur: null }; }
function unlockOf(kind, key) { return UNLOCKS.find(u => u.kind === kind && u.key === key); }
function isUnlocked(meta, kind, key) { const u = unlockOf(kind, key); return !u || (meta && meta.unlocked.includes(u.id)); }
function lockedRelics(meta) { return UNLOCKS.filter(u => u.kind === "relic" && !meta.unlocked.includes(u.id)).map(u => u.key); }
// ボスごとの撃破数(マップのキー→回数)を足し合わせる
const addKills = (a, b) => { const o = { ...a }; for (const k in b || {}) o[k] = (o[k] || 0) + b[k]; return o; };
const killsOf = run => { const o = {}; for (const k of run.bossesKilled || []) o[k] = (o[k] || 0) + 1; return o; };
const s3Of = kills => Object.keys(kills).filter(k => STAGES[2].maps.includes(k)).reduce((a, k) => a + kills[k], 0);
function metaFix(m) { // 古い記録への項目追加。撃破済みのボスは1回倒したことにする
  if (!m.done.bossKills) { m.done.bossKills = {}; for (const k of m.bosses || []) m.done.bossKills[k] = 1; }
  if (m.done.obsKills == null) m.done.obsKills = 0;
  return m;
}
function metaTotals(m) {
  metaFix(m);
  const c = m.cur || { elites: 0, clear: 0, trueClear: 0, kills: {}, obs: 0 };
  const bossKills = addKills(m.done.bossKills, c.kills);
  return { bossKills, s3Kills: s3Of(bossKills), obsKills: m.done.obsKills + (c.obs || 0),
    runs: m.done.runs + (m.cur ? 1 : 0), elites: m.done.elites + c.elites, clears: m.done.clears + c.clear, trueClears: m.done.trueClears + c.trueClear, maxBossStage: m.maxBossStage, maxFrags: m.maxFrags, bosses: m.bosses, reached4: !!m.reached4, trueBy: m.trueBy || {}, clearBy: m.clearBy || {} };
}
// 出撃時に呼ぶ: 前の周回の記録を合計に繰り入れる
function metaStart(m, run) {
  metaFix(m);
  if (m.cur && m.cur.seed !== run.seed) { m.done.runs++; m.done.elites += m.cur.elites; m.done.clears += m.cur.clear; m.done.trueClears += m.cur.trueClear;
    m.done.bossKills = addKills(m.done.bossKills, m.cur.kills); m.done.obsKills += m.cur.obs || 0; m.cur = null; }
  return metaSync(m, run);
}
// 何度呼んでもよい。今の周回の記録を反映し、新しく解放されたものを返す
function metaSync(m, run) {
  if (!m.cur || m.cur.seed !== run.seed) { if (m.cur) metaStart(m, run); m.cur = { seed: run.seed, elites: 0, clear: 0, trueClear: 0 }; }
  metaFix(m);
  m.cur.elites = run.stats.elites || 0; m.cur.kills = killsOf(run); m.cur.obs = run.obsKills || 0;
  m.cur.clear = run.phase === "clear" ? 1 : 0; m.cur.trueClear = run.clearType === "true" ? 1 : 0;
  for (const k of run.bossesKilled || []) if (!m.bosses.includes(k)) m.bosses.push(k);
  const bossStage = (run.bossesKilled || []).length ? run.bossesKilled.map(k => STAGES.findIndex(s => s.maps.includes(k)) + 1).reduce((a, b) => Math.max(a, b)) : 0;
  if (run.clearType === "true") { m.trueBy = m.trueBy || {}; m.trueBy[run.diff || "silver"] = true; }
  if (run.phase === "clear") { m.clearBy = m.clearBy || {}; m.clearBy[run.diff || "silver"] = true; }
  if (run.stage >= 4) m.reached4 = true;
  m.maxBossStage = Math.max(m.maxBossStage, bossStage); m.maxFrags = Math.max(m.maxFrags, run.frags || 0);
  const t = metaTotals(m), fresh = [];
  for (const u of UNLOCKS) if (!m.unlocked.includes(u.id) && u.test(t)) { m.unlocked.push(u.id); fresh.push(u); }
  return fresh;
}
function unlockName(u) { return u.kind === "char" ? u.key : `レリック「${RELICS[u.key].name}」`; }

// ===== ボット用: 報酬画面での選び方(シミュレーション用) =====
// pref: 欲しいスキルの順(前ほど優先)。強化はいちばん数値の大きいスキルへ
function autoGrow(r, pref = []) {
  if (r.relicOffer) r.chooseRelic(0);
  const bestUp = () => { let best = null, bv = -1; for (const { u, s } of r.upgradeCands()) { const v = (SKILLS[s].val || 10) / Math.max(1, skOf(u, s).cost); if (v > bv) { bv = v; best = { u, s }; } } return best; };
  if (r.small) { const b = bestUp(); if (b && r.small.some(x => x.k === "up")) return r.takeSmall("up", b); return r.takeSmall("cr"); }
  if (r.offer && r.offer.length) {
    const rank = o => { const k = pref.indexOf(o.s); return k < 0 ? 40 : k; };
    const free = r.offer.map((o, i) => [o, i]).filter(([o]) => o.u.skills.length < SKILL_CAP).sort((a, b) => rank(a[0]) - rank(b[0]));
    if (free.length && rank(free[0][0]) < 40) return r.takeSkill(free[0][1]);
    const b = bestUp(); if (b) return r.takeSkill("up", b);
    if (free.length) return r.takeSkill(free[0][1]);
  }
  return r.takeSkill(null);
}

// ===== 途中保存 =====
// 参照(キャラ同士・敵の狙い)はidに置き換えてJSONにし、読み込み時に付け直す
const SAVE_VER = 3;
function saveRun(r) {
  const data = {
    v: SAVE_VER, seed: r.seed, rrs: r.rrs, stage: r.stage, map: r.map, stageAdvance: !!r.stageAdvance, members: r.members.map(plainUnit), items: r.items, rub: r.rub, step: r.step,
    journal: r.journal.slice(-20), phase: r.phase, nodes: r.nodes, relics: r.relics, quest: r.quest, med: r.med, apCarry: r.apCarry || 0,
    stats: r.stats, battleKind: r.battleKind, reward: r.reward, restDone: r.restDone,
    offer: r.offer ? r.offer.map(o => ({ u: o.u.id, s: o.s })) : null,
    shop: r.shop ? { ...r.shop, goods: r.shop.goods.map(g => g.u ? { ...g, u: g.u.id } : g) } : null,
    event: r.event, frags: r.frags || 0, fragStage: !!r.fragStage, pendingFrag: !!r.pendingFrag, clearType: r.clearType || null,
    lockedRelics: r.lockedRelics || [], bossesKilled: r.bossesKilled || [], diff: r.diff || "silver", obsKills: r.obsKills || 0, relicOffer: r.relicOffer || null, small: r.small || null, upCands: r.upCands ? r.upCands.map(c => ({ u: c.u.id, s: c.s })) : null,
  };
  const b = r.battle;
  if (r.phase === "battle" && b) data.battle = saveBattle(b);
  return JSON.stringify(data);
}
function loadRun(str) {
  const d = JSON.parse(str);
  if (!d || (d.v !== SAVE_VER && d.v !== 2)) return null; // v2(断片なし)の保存も読める
  const r = Object.create(Run.prototype);
  Object.assign(r, { stage: d.stage, map: d.map, stageAdvance: d.stageAdvance, seed: d.seed, rrs: d.rrs, items: d.items, rub: d.rub, step: d.step, journal: d.journal, phase: d.phase, nodes: d.nodes,
    relics: d.relics, quest: d.quest, med: d.med, apCarry: d.apCarry, stats: d.stats, battleKind: d.battleKind, reward: d.reward, restDone: d.restDone, event: d.event,
    frags: d.frags || 0, fragStage: !!d.fragStage, pendingFrag: !!d.pendingFrag, clearType: d.clearType || null,
    lockedRelics: d.lockedRelics || [], bossesKilled: d.bossesKilled || [], diff: d.diff || "silver", obsKills: d.obsKills || 0, relicOffer: d.relicOffer || null, small: d.small || null });
  r.members = d.members.map(u => ({ ...u, coverBy: null }));
  const byId = id => r.members.find(u => u.id === id) || null;
  r.offer = d.offer ? d.offer.map(o => ({ u: byId(o.u), s: o.s })) : null;
  r.upCands = d.upCands ? d.upCands.map(c => ({ u: byId(c.u), s: c.s })) : null;
  r.shop = d.shop ? { ...d.shop, goods: d.shop.goods.map(g => g.u ? { ...g, u: byId(g.u) } : g) } : null;
  r.battle = null;
  if (d.battle) r.battle = loadBattle(d.battle, r.members, r.items, r.med, r.relics);
  return r;
}

// 連戦を単純な方針で自動プレイ(難易度の目安用)
function simulateRun(n = 300, partyNames = CFG.party, botName = "溜めて大技", seed0 = 0, opt = {}) {
  let clears = 0, steps = 0, skills = 0, gates = 0, trues = 0, frags = 0, reach4 = 0;
  for (let i = 0; i < n; i++) {
    const r = new Run(seed0 + i + 7, partyNames);
    let guard = 0;
    while (!["over", "clear"].includes(r.phase) && guard++ < 200) {
      if (r.phase === "map") {
        const hpr = r.members.reduce((s, u) => s + u.hp, 0) / r.members.reduce((s, u) => s + u.max, 0);
        const pref = hpr < 0.55 ? ["rest", "trader", "event", "battle", "elite", "boss"] : ["elite", "battle", "trader", "event", "rest", "boss"];
        const idx = r.nodes.map((n, k) => [pref.indexOf(n.type), k]).sort((a, b) => a[0] - b[0])[0][1];
        r.choose(idx);
      } else if (r.phase === "battle") {
        const b = r.battle;
        while (!b.result && b.turn < 60) { b.startTurn(); b.resolve(Bots[botName](b)); }
        if (!b.result) b.party.forEach(u => u.hp = 0);
        r.endBattle();
      } else if (r.phase === "gate") { gates++; r.gateChoose(opt.gate !== false); if (r.stageAdvance) reach4++; }
      else if (r.phase === "rest") r.next();
      else if (r.phase === "reward") autoGrow(r);
      else if (r.phase === "trader") {
        const hpr = r.members.reduce((s, u) => s + u.hp, 0) / r.members.reduce((s, u) => s + u.max, 0);
        r.shop.goods.forEach((g, k) => { if (g.kind === "heal" && hpr < 0.7) r.buy(k); });
        r.shop.goods.forEach((g, k) => { if (g.kind === "relic") r.buy(k); });
        r.shop.goods.forEach((g, k) => { if (g.kind === "skill") r.buy(k); });
        r.shop.goods.forEach((g, k) => { if (g.kind === "item" && r.rub > 120) r.buy(k); });
        r.next();
      } else if (r.phase === "event") {
        const id = r.event.id;
        let ok;
        if (id === "checkpoint") ok = r.eventChoose(r.rub >= BRIBE ? 1 : 0);
        else ok = r.eventChoose(0);
        if (!ok) r.eventChoose(1);
        if (r.phase === "event") r.next();
      }
    }
    if (r.phase === "clear") clears++;
    if (r.clearType === "true") trues++;
    frags += r.frags;
    steps += r.step; skills += r.members.reduce((s, u) => s + u.skills.length, 0);
  }
  return { clear: clears / n, steps: steps / n, skills: skills / n, gate: gates / n, reach4: reach4 / n, trueClear: trues / n, frags: frags / n };
}

