// =====================================================================
// roguelike.js — 旧版の連戦(ローグライク)部分。新作(一本道RPG)では参考用
// ステージ3つ × 8地点 + ボス。行き先は3択(戦闘/強敵/イベント/トレーダー/安全地帯)。
// HP・状態異常・所持品は戦闘をまたいで持ち越す。途中保存(saveRun/loadRun)つき
// =====================================================================
const NODE = {
  battle: { name: "戦闘", note: "銀片と物資" },
  elite: { name: "強敵", note: "スキル獲得(3択)" },
  event: { name: "イベント", note: "何が起きるかは分からない" },
  trader: { name: "行商人", note: "売買・治療・強化" },
  rest: { name: "安息地", note: "全員HP+50%、骨折が治る" },
};
const RUN_STEPS = 8; // ステージ1〜3の地点数(この後にボス)。ステージごとの値は STAGES[i].steps
const FRAG_NEED = 3; // (廃止)旧: 第四層への欠片。保存データの互換のためだけに残す
const LAYER = ["", "第一層", "第二層", "第三層", "第四層"]; // 層の呼び名
const BRIBE = 120;
const OFF_ROLE_P = 0.3; // スキル獲得の候補に他ロールのスキルが混ざる確率(1つだけ)
const ROLE_NAME = { assault: "アタッカー", support: "サポーター", tank: "タンク", recon: "リコン" };
const SMALL_UP_P = 0.12; // 通常戦闘のあと、ごくたまにスキル強化(候補3つ)が出る確率
const CHECKPOINT = [["argus"], ["garrison"], ["garrison", "garrison"]]; // 検問所の見張り(ステージ1〜3)
// ステージ構成(仮)。各ステージでマップを1つ抽選し、そのマップのボスが最後に出る
const MAPS = {
  harbor:     { name: "巡礼者の野営地", mark: "営", boss: ["zarev", "escort", "escort"], bossName: "最初の巡礼者", intro: "焚き火の跡を、付き人たちが囲んでいる。" },
  mainst:     { name: "崩れ門", mark: "門", boss: ["borov", "escort", "sniper"], bossName: "留守居のヘイム", intro: "崩れた門の上に、人影が座っている。" },
  oldtown:  { name: "墓標の石段", mark: "段", boss: ["strak", "escort", "escort"], bossName: "眠らぬシオン", intro: "石段の上から、何かを掃く音がする。" },
  northwoods:       { name: "霧の森", mark: "霧", boss: ["mirash", "escort", "escort"], bossName: "霧の花嫁イェナ", intro: "霧の奥で、白いものが揺れている。" },
  plant7:     { name: "古い鋳造所", mark: "炉", boss: ["hammerhead"], bossName: "鐘鋳りドルヴ", intro: "炉の奥で、槌を打つ音が続いている。" },
  ringmall: { name: "環の回廊", mark: "環", boss: ["rex"], bossName: "十二番目の歩哨", intro: "回廊の先から、重い足音が近づいてくる。" },
  northcape:   { name: "風鳴りの岬", mark: "岬", boss: ["rook", "mortar", "kestrel"], bossName: "三人の弔い人", intro: "風の中に、三つの喪服が立っている。" },
  oldbase:     { name: "見張り砦", mark: "砦", boss: ["grom", "gguard", "gguard", "gguard"], bossName: "最後の隊長", intro: "砦の中庭で、誰かが名を読み上げている。" },
  exodus:     { only: ["silver"], name: "玉座の前庭", mark: "座", boss: ["vorne", "shieldman", "gunner"], bossName: "頂のアウレル", intro: "玉座の前で、白い髪の男が待っている。" },
  lakeside:   { name: "白い湖の療養院", mark: "湖", boss: ["ven", "escort", "escort"], bossName: "院長モルガ", intro: "療養院の廊下に、薬の匂いが満ちている。" },
};
// v2.8: 断罪だけの4体目(各層)と、第四層のボス候補(巡礼=アウレル、贖罪=罪食い、断罪=5体から抽選)
Object.assign(MAPS, {
  chapel:   { only: "diamond", name: "崩れ礼拝堂", mark: "堂", boss: ["lisel", "choir", "choir"], bossName: "聖歌隊のリセル", intro: "崩れた天井の下で、歌が続いている。" },
  bridge:   { only: "diamond", name: "吊り橋の宿場", mark: "橋", boss: ["eric"], bossName: "吊るされたエリク", intro: "吊り橋の下に、誰かがぶら下がっている。" },
  archive:  { only: "diamond", name: "凍った書庫", mark: "書", boss: ["burner", "scribe"], bossName: "焚書官", intro: "書庫の奥から、紙の焼ける匂いがする。" },
  altar:    { only: ["gold", "diamond"], name: "玉座の前庭", mark: "座", boss: ["sinEater"], bossName: "罪食い", intro: "聖餐台の上で、何かが食べている。" },
  exodusW:  { only: "diamond", name: "玉座の前庭", mark: "座", boss: ["usurper", "shieldW", "gunnerW"], bossName: "白き簒奪者アウレル", intro: "玉座の前で、白い髪の男が冠を被っている。" },
  root:     { only: "diamond", name: "玉座の前庭", mark: "座", boss: ["giant"], bossName: "礎の巨人", intro: "階段の根元が、息をしている。" },
  heirs:    { only: "diamond", name: "玉座の前庭", mark: "座", boss: ["lucaW", "lucaB"], bossName: "玉座の継ぎ手、双子のルカ", intro: "空の玉座の両脇に、同じ顔が二つ立っている。" },
  rookery:  { only: "diamond", name: "玉座の前庭", mark: "座", boss: ["agata", "crow"], bossName: "鳥葬のアガタ", intro: "塔の上で、鳥の群れが何かをついばんでいる。" },
});
const STAGES = [
  { maps: ["harbor", "mainst", "oldtown", "chapel"], scale: { hp: 1, atk: 1 }, steps: RUN_STEPS,
    early: [["strayW"], ["strayW", "strayW"], ["strayS"], ["dog"], ["looter"], ["strayW", "dog"]],
    late: [["strayT", "strayT", "strayT"], ["stray"], ["strayS", "vet"], ["sniper", "strayW"], ["thrower", "strayW"], ["brute", "strayT"], ["smedic", "strayS"], ["lookout", "strayW", "dog"]],
    elite: [["argus", "argus"], ["argusH"], ["argus", "sniper"], ["brute", "argus"], ["argus", "smedic"]] },
  { maps: ["northwoods", "plant7", "ringmall", "bridge"], scale: { hp: 1.22, atk: 1.12 }, steps: RUN_STEPS,
    early: [["volk"], ["strayS", "strayS"], ["zealot"], ["grenadier"], ["jammer", "strayW"], ["smuggler"], ["dog", "dog", "looter"]],
    late: [["volk", "strayW"], ["zealot", "zealot"], ["argus", "volk"], ["sniper", "volk"], ["strayT", "strayT", "vet"], ["preacher", "zealot"], ["trapper", "volk"], ["bomber", "volk"], ["grenadier", "strayS"], ["jammer", "zealot"]],
    elite: [["volk", "volk"], ["argusH", "strayS"], ["zealot", "zealot", "zealot"], ["preacher", "zealot", "strayW"], ["grenadier", "volk"], ["bomber", "trapper", "strayS"]] },
  { maps: ["northcape", "oldbase", "lakeside", "archive"], scale: { hp: 1.42, atk: 1.24 }, steps: RUN_STEPS,
    early: [["garrison"], ["deserter"], ["volk", "strayS"], ["sapper"], ["hunter"], ["gmedic", "strayS"]],
    late: [["garrison", "strayS"], ["deserter", "deserter"], ["volk", "argus"], ["zealot", "zealot"], ["garrison", "sniper"], ["riot", "deserter"], ["gmedic", "garrison"], ["hunter", "sniper"], ["sapper", "deserter"], ["bomber", "garrison"]],
    elite: [["garrison", "garrison"], ["deserter", "deserter", "strayS"], ["argusH", "sniper"], ["riot", "gmedic", "strayS"], ["hunter", "hunter", "sapper"]] },
  // ステージ4(隠し): 断片が3つ揃ったときだけ進める。短い(4地点)代わりに敵は全員OBSIDIAN
  { maps: ["exodus", "altar", "exodusW", "root", "heirs", "rookery"], scale: { hp: 1.7, atk: 1.5 }, steps: 4, secret: true,
    early: [["obsOp", "obsBr"], ["obsBr", "garrison"], ["obsMk", "obsOp"], ["obsCtrl", "obsOp"], ["sentry", "obsBr"]],
    late: [["obsMk", "obsOp", "obsBr"], ["obsOp", "obsOp", "obsMk"], ["obsBr", "obsBr", "obsMk"], ["obsCtrl", "obsMk", "obsOp"], ["sentry", "obsOp", "obsBr"]],
    elite: [["obsOp", "obsBr", "obsMk"], ["obsOp", "obsOp", "obsBr"], ["sentry", "obsCtrl", "obsOp"]] },
];
const LAST_STAGE = 3;          // ここのボスを倒せば通常クリア
const TRUE_STAGE = STAGES.length; // ここのボスを倒せば真のクリア
const EVENTS = ["jacket", "wounded", "stash", "cabin", "cache", "vehicle", "galtJob", "mayCall"];
const TRADER_NAME = { Galt: "研ぎ師", May: "薬売り", Haze: "骨董屋" }; // 行商人の呼び名(キーは保存データ用)
const TRADERS = {
  Galt: "火壺、スキルの習得と強化",
  May: "治療と薬",
  Haze: "レリック、スキルの強化",
};

class Run {
  rand() { // 状態をthis.rrsに持つ(保存できるように)
    const a = this.rrs = (this.rrs + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  constructor(seed = Date.now(), partyNames = CFG.party, opts = {}) {
    this.seed = seed; this.rrs = (seed ^ 0x9e3779b9) >>> 0;
    this.members = PARTY_ALL.filter(p => partyNames.includes(p.key || p.name)).map((p, i) => makeMember(p, false, i));
    this.items = ["medkit"]; this.rub = 60; this.med = { left: CFG.medStart };
    this.diff = opts.diff || "silver"; this.asc = this.diff === "diamond" ? Math.max(0, Math.min(ASC_MAX, opts.asc || 0)) : 0;
    this.stage = 1; this.map = this.pick(this.stageMaps(1)); this.step = 0; this.journal = [];
    this.phase = "map"; this.nodes = this.genNodes(); this.offer = null; this.battle = null; this.event = null;
    this.relics = []; this.quest = null;
    this.frags = 0; this.fragStage = false; this.pendingFrag = false; this.clearType = null;
    this.lockedRelics = opts.lockedRelics || []; this.bossesKilled = []; this.obsKills = 0;
    this.stats = { battles: 0, elites: 0, skillsGot: 0, upgrades: 0 };
    if (this.dm().poor) { this.items = []; this.rub = 0; } // 断罪+5
    if (opts.vest && this.diff === "diamond") this.applyVest(opts.vest); // 遺物(断罪だけ)
    if (this.diff === "diamond") { // 断罪の初期ボーナス: レリックを3つから1つ
      const o = []; for (let k = 0; k < 12 && o.length < 3; k++) { const r = this.rollRelic({ c: 40, u: 42, r: 18 }); if (r && !o.includes(r)) o.push(r); }
      this.relicOffer = o; this.startOffer = true;
    }
  }
  // 遺物を持って出る: 出撃時に効くものはここで、戦闘と道中のものは this.vest(合計値)で
  applyVest(vo) {
    vestFixOne(vo); this.vestObj = vo; const v = this.vest = vestSum(vo);
    if (v.silver) this.rub += v.silver;
    for (let i = 0; i < (v.item || 0); i++) this.items.push(this.pick(Object.keys(ITEMS)));
    for (const u of this.members) {
      const c = v.ch[u.key] || {};
      const hp = (v.maxHp || 0) + (u.cls === "tank" ? v.tankHp || 0 : 0) + (c.hp || 0); u.max += hp; u.hp += hp;
      u.spd += (u.cls === "recon" ? v.reconSpd || 0 : 0) + (c.spd || 0);
      if (v.capPlus) u.capPlus = 1;
      if ((c.up || v.allUp) && u.skills[0]) u.up.push(u.skills[0]);
      u.vpow = v.sk.pow; u.vcost = v.sk.cost;
    }
    for (const id in v.sk.learn) { // 覚えられるキャラを優先。いなければ枠の空いている誰か
      if (this.members.some(u => u.skills.includes(id))) continue;
      const u = this.members.find(u => u.pool.includes(id) && u.skills.length < capOf(u)) || this.members.find(u => u.skills.length < capOf(u));
      if (u) { u.skills.push(id); this.note(`遺物: ${u.name}が${SKILLS[id].name}を覚えていた`); } }
    for (let i = 0; i < (v.learn || 0); i++) { const u = this.pick(this.members), c = u.pool.filter(s => !u.skills.includes(s)); if (c.length && u.skills.length < capOf(u)) { const k = this.pick(c); u.skills.push(k); this.note(`遺物: ${u.name}が${SKILLS[k].name}を覚えていた`); } }
    for (let i = 0; i < (v.relic || 0); i++) { const p = this.relicPool(["c"]); if (p.length) this.gainRelic(this.pick(p)); }
    if (v.bossRelic) { const p = this.relicPool(["b"]); if (p.length) this.gainRelic(this.pick(p)); }
  }
  // 難易度の補正。断罪は贖罪を土台に、段(asc)ごとの補正を重ねる
  dm() {
    if (this.diff !== "diamond") return diffMods(this.diff);
    const m = { ...diffMods("gold") };
    for (let i = 1; i <= (this.asc || 0); i++) { const a = ASC[i].m;
      for (const k in a) m[k] = typeof a[k] === "number" && /^(asc|heal)/.test(k) ? (m[k] ?? 1) * a[k] : a[k]; }
    return m;
  }
  // その層で出るマップ(=ボス)の候補。only を持つマップは、その難易度のときだけ候補に入る
  stageMaps(st) { return STAGES[st - 1].maps.filter(k => { const o = MAPS[k].only; return !o || (Array.isArray(o) ? o.includes(this.diff) : o === this.diff); }); }
  has(r) { return (this.relics || []).includes(r); }
  relicPool(tiers) { return Object.keys(RELICS).filter(r => r[0] !== "_" && !this.relics.includes(r) && !(this.lockedRelics || []).includes(r) && (!tiers || tiers.includes(RELICS[r].tier))); }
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
  chooseRelic(i) { if (!this.relicOffer) return; const r = i == null ? null : this.relicOffer[i]; if (r) { this.gainRelic(r); if (this.reward) this.reward.relic = r; } this.relicOffer = null; this.startOffer = false; this.relicKind = null; }
  gainRelic(r) {
    if (!r || this.has(r)) return;
    this.relics.push(r); this.note(`レリック「${RELICS[r].name}」を入手`);
    if (r === "armor") for (const u of this.members) { u.max += 25; u.hp += 25; u.spd -= 2; }
    if (r === "kevlar") for (const u of this.members) { u.max += 15; u.hp += 15; }
    if (r === "patchMail") for (const u of this.members) if (u.cls === "tank") { u.max += 30; u.hp += 30; }
    if (r === "emptyCrown") for (const u of this.members) { u.max = Math.max(1, u.max - 20); u.hp = Math.max(1, Math.min(u.hp, u.max)); }
    if (r === "foreignBook") for (const u of this.members) u.foreign = true;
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
    if (this.dm().eliteW) w.elite = (w.elite || 0) + this.dm().eliteW * (this.step < 2 ? 0.5 : 1); // 断罪+1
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
    if (n.type === "elite") { const ids = this.pick(sd.elite), dm = this.dm(); return this.startBattle(dm.eliteExtra && this.stage >= dm.eliteExtra ? [...ids, this.pick(STAGES[0].early)[0]] : ids, "elite"); } // 足すのは第一層の序盤の敵(層の強さに合わせて伸びる)
    if (n.type === "boss") return this.startBattle(MAPS[this.map].boss, "boss");
    if (n.type === "trader") return this.openTrader(n.who);
    if (n.type === "event") return this.openEvent();
    if (n.type === "rest") { for (const u of this.members) { u.hp = Math.min(u.max, Math.max(1, u.hp) + Math.ceil(u.max * ((this.dm().rest ?? CFG.restHeal) + (this.has("ration") ? 0.15 : 0) + ((this.vest && this.vest.rest) || 0) / 100))); u.fract = false; } this.note("安息地で休んだ"); this.restDone = true; this.phase = "rest"; }
  }
  startBattle(ids, kind) {
    const names = { battle: "戦闘", elite: "強敵", boss: "ボス" };
    this.battleKind = kind;
    this.battle = new Battle({ name: names[kind], ids }, (this.rand() * 1e9) | 0, { members: this.members, items: this.items, med: this.med, relics: this.vest ? [...this.relics, "_vest"] : this.relics, vest: this.vest || null, startAp: this.apCarry || 0, scale: this.stageDef.scale, diff: this.battleDiff() });
    this.apCarry = 0;
    this.phase = "battle";
  }
  // 戦闘が終わったら呼ぶ
  endBattle() {
    const b = this.battle, kind = this.battleKind;
    if (this.has("rig")) this.apCarry = Math.floor(b.ap / 2);
    if (b.result === "lose") { this.phase = "over"; this.note(`${LAYER[this.stage]}の${this.step >= this.steps ? "ボス戦" : (this.step + 1) + "地点目"}で全滅`); return; }
    for (const u of this.members) if (u.hp <= 0) { u.hp = this.has("fieldManual") ? Math.ceil(u.max * 0.25) : 1; u.bleed = u.fract = false; } // 仮: 戦闘不能はHP1で復帰
    const ah = this.has("combatDrug") ? 0 : ((this.has("radio") ? 0.3 : CFG.afterHeal) + (this.has("canteen") ? 0.05 : 0) + ((this.vest && this.vest.after) || 0) / 100 + ((this.vest && this.vest.bigAfter) || 0) / 100) * (this.dm().heal || 1);
    for (const u of this.members) u.hp = Math.min(u.max, u.hp + Math.ceil(u.max * ah));
    if (kind === "boss") {
      this.stats.bosses = (this.stats.bosses || 0) + 1;
      const bk = this.twinMap && this.twinDone && !this.twinNoted ? (this.twinNoted = true, this.twinMap) : this.map;
      this.note(`${MAPS[bk].bossName}を撃破`); (this.bossesKilled = this.bossesKilled || []).push(bk);
      if (this.stage >= TRUE_STAGE && this.dm().twinBoss && !this.twinDone) { // 断罪+9: 第四層はボス2連戦
        this.twinDone = true;
        const pool = this.stageMaps(this.stage).filter(k => k !== this.map), p3 = this.stageMaps(3).filter(k => !(this.bossesKilled || []).includes(k));
        const k = this.pick(pool.length ? pool : p3.length ? p3 : this.stageMaps(3));
        this.twinMap = k; this.note(`${MAPS[k].bossName}が立ちはだかった`);
        return this.startBattle(MAPS[k].boss, "boss");
      }
      if (this.stage >= TRUE_STAGE) { this.clearType = "true"; this.phase = "clear"; this.note("頂にたどり着いた"); return; }
      // ステージクリア報酬: クレジット・レリック・スキル(上限なら強化)・回復
      const rub = 150; this.rub += rub;
      const sh = this.stageHealText();
      this.relicOffer = this.bossRelicOffer();
      this.reward = { rub, loot: [sh], relic: null, stageClear: true };
      this.offer = this.skillOffer(); this.stageAdvance = true;
      this.phase = "reward"; return;
    }
    this.stats.battles++;
    this.obsKills = (this.obsKills || 0) + b.enemies.filter(e => e.hp <= 0 && e.obs).length; // OBSIDIANの兵の撃破数(解放条件用)
    let rub = (kind === "elite" ? 100 + Math.floor(this.rand() * 30) : 45 + Math.floor(this.rand() * 30));
    const sl = b.enemies.filter(e => e.loot && e.hp <= 0 && !e.escaped).reduce((x, e) => x + e.loot, 0); // 密輸人などを倒した分
    if (sl) { rub += sl; }
    if (this.has("lootbag")) rub = Math.round(rub * 1.3);
    if (this.has("foundCoin")) rub = Math.round(rub * 1.2);
    if (this.has("coins")) rub += 15;
    if (this.has("contract")) rub *= 2;
    const loot = [];
    if (b.stats.escaped) { rub = Math.max(0, rub - FLEE_PENALTY * b.stats.escaped); loot.push(`${b.stats.escaped}体に逃げられた(-${FLEE_PENALTY * b.stats.escaped}銀片)`); }
    if (this.quest) { // Galtの依頼: 次の戦闘で誰も倒れずに勝つ
      if (!b.stats.anyDown) { rub += 120; loot.push("頼みを果たした +120銀片"); this.note("研ぎ師の頼みを果たした"); }
      else { loot.push("頼みを果たせなかった"); this.note("研ぎ師の頼みを果たせなかった"); }
      this.quest = null;
    }
    this.rub += rub;
    if (this.rand() < (kind === "elite" ? 1 : 0.4)) { const it = this.pick(Object.keys(ITEMS)); if (this.items.length < itemCap(this)) { this.items.push(it); loot.push(ITEMS[it].name); } }
    if (this.has("alchemyPot")) { const it = this.pick(Object.keys(ITEMS)); if (this.items.length < itemCap(this)) { this.items.push(it); loot.push(`${ITEMS[it].name}(錬金の釜)`); } }
    this.reward = { rub, loot };
    if (kind === "elite") { this.stats.elites++; this.offer = this.skillOffer(); const w = this.vest && this.vest.eliteRelic ? { c: 0, u: 70, r: 30 } : undefined, o = []; // 強敵のレリックは2つから1つ選ぶ
      for (let k = 0; k < 10 && o.length < 2; k++) { const r = this.rollRelic(w); if (r && !o.includes(r)) o.push(r); }
      if (o.length) { this.relicOffer = o; this.relicKind = "elite"; } }
    else { this.offer = null; if (kind === "battle") this.small = this.smallOffer(); }
    this.phase = "reward";
  }
  // スキル候補3つ。なるべく別々のキャラから
  // 戦闘に渡す難易度補正(ステージごとの配列なら今のステージの値を選ぶ)
  battleDiff() {
    const m = this.dm(); if (!m.hp) return null;
    const at = v => Array.isArray(v) ? v[Math.min(this.stage, v.length) - 1] : v;
    return { hp: at(m.hp) * (m.ascHp || 1), atk: at(m.atk) * (m.ascAtk || 1), bossHp: at(m.bossHp) * (m.ascBossHp || 1), bossAtk: at(m.bossAtk) * (m.ascAtk || 1), ap1: m.ap1 || 0 };
  }
  // ステージ突破時の回復(難易度で割合が変わる。外科キットで全回復)
  stageHealText() {
    const full = this.has("surgeon"), rate = full ? 1 : (this.dm().stageHeal ?? 0.5);
    for (const u of this.members) { u.hp = Math.min(u.max, u.hp + Math.ceil(u.max * rate)); u.bleed = u.fract = false; }
    return full ? `${RELICS.surgeon.name}: 全員のHPが全回復、状態異常回復` : `全員HP+${Math.round(rate * 100)}%、状態異常回復`;
  }
  skillOffer() {
    const cands = [];
    for (const u of this.members) for (const s of u.pool) if (!u.skills.includes(s)) cands.push({ u, s }); // 枠が埋まっていれば入れ替えで覚える
    const out = [], used = new Set(), N = this.has("manual") ? 4 : 3; // 野戦教本で候補4つ
    const shuffled = cands.map(c => [this.rand(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    for (const c of shuffled) if (out.length < N && !used.has(c.u)) { out.push(c); used.add(c.u); }
    for (const c of shuffled) if (out.length < N && !out.includes(c)) out.push(c);
    // 他ロールのスキル: 3割で、候補の1つを他ロールのものに替える。パーティにいないロールが出やすい
    if (out.length && this.rand() < OFF_ROLE_P) {
      const i = Math.floor(this.rand() * out.length), u = out[i].u, have = new Set(this.members.map(m => m.cls));
      const roles = Object.keys(ROLE_POOL).filter(r => r !== u.cls).flatMap(r => Array(have.has(r) ? 1 : 3).fill(r));
      const r = roles.length ? roles[Math.floor(this.rand() * roles.length)] : null;
      const ss = r ? ROLE_POOL[r].filter(s => !u.skills.includes(s) && !SKILLS[s].free) : [];
      if (ss.length) out[i] = { u, s: ss[Math.floor(this.rand() * ss.length)], off: r };
    }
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
    this.upCands = all.map(c => [this.rand(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, this.has("twinBells") ? 4 : 3);
    return this.upCands;
  }
  levelUp(u, s, why = "") { if (!this.canLevel(u, s)) return false; this.upCands = null; u.up.push(s); this.stats.upgrades++; this.note(`${why}${u.name} の ${skillInfo(s, skLv(u, s)).name} に強化`); return true; }
  // 覚える。枠が埋まっていれば drop を外して入れ替える(外したスキルの強化は失われる)
  learn(u, s, drop) {
    if (u.skills.includes(s)) return false;
    if (u.skills.length >= capOf(u)) {
      if (!drop || !u.skills.includes(drop)) return false;
      u.skills = u.skills.filter(x => x !== drop); u.up = u.up.filter(x => x !== drop); this.note(`${u.name} は ${SKILLS[drop].name} を外した`);
    }
    u.skills.push(s); this.stats.skillsGot++; this.note(`${u.name} が ${SKILLS[s].name} を習得`);
    if (this.has("blackbox")) { const c = []; for (const m of this.members) for (const k of m.skills) if (this.canLevel(m, k)) c.push([m, k]); const x = c.length ? this.pick(c) : null; if (x) this.levelUp(x[0], x[1], `${RELICS.blackbox.name}: `); }
    return true;
  }
  // スキル報酬: i=覚える候補の番号(drop=入れ替えで外すスキル)/ "up" と {u,s}=好きなスキルを1段階強化 / null=見送る(+30cr)
  takeSkill(i, arg) {
    if (this.relicOffer) this.relicOffer = null; // レリックの3択を飛ばした場合
    if (i === "up" && arg) { if (!this.levelUp(arg.u, arg.s)) return false; }
    else if (i != null && this.offer && this.offer[i]) { const { u, s } = this.offer[i]; if (!this.learn(u, s, arg)) return false; }
    else if (this.offer) { this.rub += 30; this.note("スキルを見送り、+30銀片"); }
    this.offer = null; this.small = null; this.next(); return true;
  }
  // 通常戦闘の小さな成長(3択): up=好きなスキルを1段階(50%で出る。出ないときは item=消耗品) / hp=1人の最大HP+10 / cr=クレジット
  // 「強化」は SMALL_UP_P の確率で出る(出ないときは消耗品)。成長が速くなりすぎないように
  smallOffer() { return this.rand() < SMALL_UP_P && this.canUpgrade() ? [{ k: "up" }] : null; } // 通常戦闘の報酬は銀片が基本。たまに物資、ごくたまに強化
  takeSmall(k, arg) {
    if (k === "skip") { /* 見送る */ }
    else if (k === "up") { if (!arg || !this.levelUp(arg.u, arg.s)) return false; }
    else if (k === "hp") { if (!arg) return false; arg.max += 10; arg.hp += 10; this.note(`${arg.name} の最大HP+10`); }
    else if (k === "item") { const o = (this.small || []).find(x => x.k === "item"); if (!o || this.items.length >= itemCap(this)) return false; this.items.push(o.item); this.note(`${ITEMS[o.item].name}を手に入れた`); }
    else if (k === "cr") { const o = (this.small || []).find(x => x.k === "cr"); this.rub += o ? o.v : 40; }
    this.small = null; this.offer = null; this.next(); return true;
  }
  // ステージ3のボス後: go=true でExodus Portへ、false でここで脱出(通常クリア)
  gateChoose(go) {
    if (this.phase !== "gate") return;
        this.note("第四層へ登る");
    const rub = 150; this.rub += rub;
    const sh = this.stageHealText();
    this.relicOffer = this.bossRelicOffer();
    this.reward = { rub, loot: [sh], relic: null, stageClear: true };
    this.offer = this.skillOffer(); this.stageAdvance = true; this.phase = "reward";
  }
  next() {
    if (this.stageAdvance) { this.stageAdvance = false; this.stage++; this.step = 0; this.fragStage = false; this.map = this.pick(this.stageMaps(this.stage)); this.note(`${LAYER[this.stage]}: ${MAPS[this.map].name}`); }
    else this.step++;
    this.nodes = this.genNodes(); this.phase = "map"; this.event = null; this.shop = null;
  }

  // --- トレーダー ---
  openTrader(who = "Galt") {
    const goods = [], it = k => goods.push({ kind: "item", item: k, price: ITEMS[k].price });
    if (who === "Galt") {
      it("grenade"); it("grenade"); it(this.pick(["poisonVial", "bengara", "whistle"]));
      const offer = this.skillOffer();
      for (const o of offer.slice(0, 2)) goods.push({ kind: "skill", u: o.u, s: o.s, price: 130 });
      goods.push({ kind: "upgrade", price: 90 });
    }
    if (who === "May") {
      goods.push({ kind: "heal", price: 60 });
      it("medkit"); it("medkit"); it("tq"); it("splint"); it(this.pick(["salts", "agedWine", "thornBundle"]));
      if (CFG.healRule === "pool") goods.push({ kind: "med", price: 50 });
    }
    if (who === "Haze") {
      const PR = { c: 120, u: 165, r: 230 }, picked = [];
      for (let k = 0; k < 4 && picked.length < 2; k++) { const r = this.rollRelic({ c: 45, u: 38, r: 17 }); if (r && !picked.includes(r)) picked.push(r); }
      for (const r of picked) goods.push({ kind: "relic", relic: r, price: PR[RELICS[r].tier] + Math.floor(this.rand() * 3) * 10 });
      goods.push({ kind: "upgrade", price: 80 });
    }
    const pm = (this.has("wallet") ? 0.75 : 1) * (this.has("contract") ? 1.5 : 1) * (this.dm().price || 1) * (1 - ((this.vest && this.vest.shop) || 0) / 100);
    if (pm !== 1) for (const g of goods) g.price = Math.round(g.price * pm);
    if (this.has("wornPurse")) for (const g of goods) if (g.kind === "item") g.price = Math.round(g.price * 0.7);
    this.shop = { who, goods }; this.phase = "trader";
  }
  buy(i, arg) {
    const g = this.shop.goods[i];
    if (!g || g.sold || this.rub < g.price) return false;
    if (g.kind === "item") { if (this.items.length >= itemCap(this)) return false; this.items.push(g.item); }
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
    const pool = EVENTS;
    this.event = { id: this.pick(pool), done: null }; this.phase = "event";
  }
  eventView() {
    const id = this.event.id;
    const cp = CHECKPOINT[Math.min(this.stage, 3) - 1], cpName = cp.length > 1 ? `${ENEMIES[cp[0]].name} ${cp.length}人` : ENEMIES[cp[0]].name;
    const V = {
      jacket: { title: "置き去りの荷", text: "段の陰に、誰かの荷が置かれている。近くで足音もする。",
        opts: ["調べる(物資が出るか、巡礼者に見つかるか)", "無視して進む"] },
      wounded: { title: "倒れた巡礼者", text: "壁にもたれた巡礼者が手を上げている。「薬をくれたら銀をやる」",
        opts: ["消耗品を1つ渡す(+110銀片)", "立ち去る"] },
      stash: { title: "錠のかかった箱", text: "古い木箱。こじ開ければ中身は手に入るが、音が響く。",
        opts: ["こじ開ける(誰か1人が怪我 HP-20、+90銀片と物資)", "放っておく"] },
      cabin: { title: "崩れた祠", text: "しばらく身を潜められそうだ。",
        opts: ["休む(全員HP+30%、骨折は治る)", "刃を研ぐ(スキル1つを強化)"] },
      cache: { title: "壁の書き付け", text: "近くに物資を隠した、と書いてある。罠かもしれない。",
        opts: ["探しに行く(半々で +2物資 / 全員HP-12)", "見なかったことにする"] },
      vehicle: { title: "打ち捨てられた荷車", text: "段の脇に、壊れた荷車が置かれている。荷台に何か積まれているが、周囲は見通しが悪い。",
        opts: ["荷台を漁る(6割でレリック / 4割で待ち伏せされ戦闘)", "通り過ぎる"] },
      galtJob: { title: "研ぎ師の頼み", text: "「次の戦い、誰も倒れずに片付けてみせろ。礼は弾む」",
        opts: ["引き受ける(次の戦闘で誰も倒れずに勝てば +120銀片)", "断る"] },
      checkpoint: { title: "封鎖部隊の検問所", text: `道路を塞ぐ検問所。詰所の机に、Exodus Portへの通行証の断片が置かれているのが見える。見張りは${cpName}。`,
        opts: [`強行突破(${cpName}と戦闘。勝てば断片)`, `賄賂を渡す(${BRIBE}cr: 断片を受け取る)`, "立ち去る"] },
      mayCall: { title: "薬売りの呼び声", text: "「近くにいるなら診てあげる。お代はいただくけれど」",
        opts: ["診てもらう(80銀片: 全員全快、状態異常も治る)", "断る"] },
    };
    return V[id];
  }
  eventChoose(i, arg) {
    const id = this.event.id, al = this.members;
    let res = "";
    const gain = () => { const k = this.pick(Object.keys(ITEMS)); if (this.items.length < itemCap(this)) { this.items.push(k); return ITEMS[k].name; } return "(所持品がいっぱい)"; };
    if (id === "jacket" && i === 0) {
      if (this.rand() < 0.55) res = `${gain()}を見つけた。`;
      else { this.event.done = "巡礼者に見つかった!"; this.startBattle(["strayW"], "battle"); return; }
    }
    if (id === "wounded" && i === 0) {
      if (!this.items.length) return false;
      this.items.splice(Math.floor(this.rand() * this.items.length), 1); this.rub += 110; res = "巡礼者は銀片を投げてよこした。+110銀片";
    }
    if (id === "stash" && i === 0) {
      const v = this.pick(al.filter(u => u.hp > 20) .length ? al.filter(u => u.hp > 20) : al);
      v.hp = Math.max(1, v.hp - 20); this.rub += 90; res = `${v.name} が怪我をした(HP-20)。+90銀片、${gain()}を手に入れた。`;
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
    if (id === "galtJob" && i === 0) { this.quest = { type: "noDown" }; res = "頼みを引き受けた。次の戦闘で誰も倒れずに勝てば礼が出る。"; }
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
  U("volkRecon", "char", "VOLK Recon", "第一層のボスを倒す", 1, t => t.maxBossStage >= 1 ? 1 : 0),
  U("argusRecon", "char", "ARGUS Recon", "第二層のボスを倒す", 1, t => t.maxBossStage >= 2 ? 1 : 0),
  U("vesna2", "char", "Vesna", "通算8回出撃する", 8, t => t.runs),
  U("hawke2", "char", "Hawke", "強敵を通算15回倒す", 15, t => t.elites),
  U("noor2", "char", "Noor", "頂に通算2回たどり着く", 2, t => t.clears),
  U("kodiak2", "char", "Kodiak", "第三層のボスを通算3回倒す", 3, t => t.s3Kills),
  U("hammer2", "char", "Hammerhead", "鐘鋳りドルヴを通算10回倒す", 10, t => t.bossKills.plant7 || 0),
  U("mirash2", "char", "Mirash", "霧の花嫁イェナを通算10回倒す", 10, t => t.bossKills.northwoods || 0),
  U("ven2", "char", "Doktor Ven", "院長モルガを通算10回倒す", 10, t => t.bossKills.lakeside || 0),
  U("obsop2", "char", "OBS Operator", "玉座の衛士を通算60体倒す", 60, t => t.obsKills),
  U("vorne2", "char", "Commander Vorne", "アウレルを通算10回倒す(白き簒奪者も数える)", 10, t => (t.bossKills.exodus || 0) + (t.bossKills.exodusW || 0)),
  U("sable", "char", "Sable", "贖罪で頂にたどり着く", 1, t => t.trueBy.gold ? 1 : 0),
  U("dogtag", "relic", "dogtag", "強敵を通算5回倒す", 5, t => t.elites),
  U("wallet", "relic", "wallet", "通算3回出撃する", 3, t => t.runs),
  U("holo", "relic", "holo", "一度、頂にたどり着く", 1, t => t.clears),
  U("rig", "relic", "rig", "第三層のボスを倒す", 1, t => t.maxBossStage >= 3 ? 1 : 0),
  U("lootbag", "relic", "lootbag", "通算10回出撃する", 10, t => t.runs),
  U("manual", "relic", "manual", "強敵を通算25回倒す", 25, t => t.elites),
  U("flare", "relic", "flare", "ボスを通算10回倒す", 10, t => Object.values(t.bossKills).reduce((a, b) => a + b, 0)),
  U("adrenal", "relic", "adrenal", "第三層のボスを通算5回倒す", 5, t => t.s3Kills),
  U("goggles", "relic", "goggles", "玉座の衛士を通算20体倒す", 20, t => t.obsKills),
  U("ceramic", "relic", "ceramic", "頂に通算4回たどり着く", 4, t => t.clears),
  U("surgeon", "relic", "surgeon", "贖罪で頂にたどり着く", 1, t => t.clearBy.gold ? 1 : 0),
  // ---- 断罪(v2.10)。ご褒美は新しいレリック(達成するまで出ない) ----
  U("d_clear0", "relic", "firstCock", "断罪で頂にたどり着く", 1, t => t.ascBest >= 0 ? 1 : 0),
  U("d_clear3", "relic", "threeSwords", "断罪+3で頂にたどり着く", 1, t => t.ascBest >= 3 ? 1 : 0),
  U("d_clear6", "relic", "altarAsh", "断罪+6で頂にたどり着く", 1, t => t.ascBest >= 6 ? 1 : 0),
  U("d_clear9", "relic", "emptyCrown", "断罪+9で頂にたどり着く", 1, t => t.ascBest >= 9 ? 1 : 0),
  U("d_lisel", "relic", "prayer", "聖歌隊のリセルを倒す", 1, t => t.bossKills.chapel || 0),
  U("d_eric", "relic", "swiftShoes", "吊るされたエリクを倒す", 1, t => t.bossKills.bridge || 0),
  U("d_burner", "relic", "foreignBook", "焚書官を倒す", 1, t => t.bossKills.archive || 0),
  U("d_sin", "relic", "bloodBowl", "罪食いを倒す", 1, t => t.bossKills.altar || 0),
  U("d_usurper", "relic", "cursedRing", "白き簒奪者アウレルを倒す", 1, t => t.bossKills.exodusW || 0),
  U("d_giant", "relic", "leadWeight", "礎の巨人を倒す", 1, t => t.bossKills.root || 0),
  U("d_luca", "relic", "twinBells", "玉座の継ぎ手、双子のルカを倒す", 1, t => t.bossKills.heirs || 0),
  U("d_agata", "relic", "vengeBell", "鳥葬のアガタを倒す", 1, t => t.bossKills.rookery || 0),
  U("d_dkills", "relic", "ashIncense", "断罪のボスを通算20回倒す", 20, t => ["chapel", "bridge", "archive", "exodusW", "root", "heirs", "rookery"].reduce((a, k) => a + (t.bossKills[k] || 0), 0)),
  U("d_vest10", "relic", "leatherBag", "遺物を通算10個手に入れる", 10, t => t.vestGot),
  U("d_deep10", "relic", "silverSpoon", "深い祈りを通算10回捧げる", 10, t => t.deepN),
  U("d_vestX", "relic", "alchemyPot", "極の付いた遺物を手に入れる", 1, t => t.vestX),
];
const META_VER = 1;
// 難易度(名前は仮。シルバーが現在の内容。ゴールド以降は未実装で、解放条件だけ決めてある)
// id は内部用(保存データの互換のため silver/gold/diamond のまま)。表示名は name
// mods: hp/atk=雑魚の補正, bossHp/bossAtk=ボスの補正, heal=戦闘後の回復の倍率, stageHeal=ステージ突破時の回復割合,
//       price=トレーダー価格の倍率, eliteExtra=このステージ以降、強敵戦に1体追加
const DIFFS = [
  { id: "silver", name: "巡礼", desc: "標準の難易度", ready: true, mods: {} },
  { id: "gold", name: "贖罪", desc: "敵が強くなる(HP+3〜9%・攻撃+2〜6%、ボスも。第一層は控えめで、第三層が最も厳しい)、戦闘後の回復15%→10%、層を越えたときの回復50%→35%、行商人の価格+25%", need: "silver", ready: true,
    // hp/atk/bossHp/bossAtk は配列ならステージごとの値(1〜4)。序盤は控えめ、後半ほど厳しく
    mods: { hp: [1.03, 1.06, 1.09, 1.05], atk: [1.02, 1.04, 1.06, 1.03], bossHp: [1.03, 1.06, 1.09, 1.05], bossAtk: [1.02, 1.04, 1.06, 1.03], heal: 2 / 3, stageHeal: 0.35, price: 1.25 } },
  { id: "diamond", name: "断罪", desc: "贖罪と同じ補正に、段ごとの補正が重なる。最初にレリックを3つから1つ選べる。頂にたどり着くと次の段が開く", need: "gold", ready: true, mods: {} },
];
// ===== 遺物(断罪だけで持ち込める。ランをまたいで残る) =====
// 効果は約400種。格: n=並 / r=珍 / x=極(めったに出ない。出たらランの形が変わる)
// 数値は min〜max の幅で振られる(最大値なら★)。同じ効果が重なれば足し算
// 種類(cat): gen=汎用 / cond=条件付き / ch=キャラ専用 / sk=スキル専用 / x=極
const VEST_FX = {};
const vfx = (k, cat, tier, min, max, t, o = {}) => { VEST_FX[k] = { k, cat, tier, min, max, t, ...o }; };
// 汎用
vfx("silver", "gen", "n", 40, 80, v => `出撃時、銀片+${v}`);
vfx("item", "gen", "n", 1, 1, () => "出撃時、消耗品を1つ持っている");
vfx("maxHp", "gen", "n", 6, 14, v => `全員の最大HP+${v}`);
vfx("learn", "gen", "r", 1, 1, () => "出撃時、誰かがスキルを1つ多く覚えている");
vfx("ap1", "gen", "r", 1, 1, () => "1ターン目のAP+1");
vfx("dmg", "gen", "n", 3, 8, v => `与ダメ+${v}%`);
vfx("cut", "gen", "n", 2, 6, v => `被ダメ-${v}%`);
vfx("heal", "gen", "n", 6, 15, v => `回復量+${v}%`);
vfx("bleed", "gen", "n", 1, 3, v => `敵の出血ダメージ+${v}`);
vfx("mark", "gen", "n", 3, 8, v => `印の効果+${v}%`);
vfx("guard", "gen", "n", 5, 12, v => `ガード中の被ダメ-${v}%`);
vfx("boss", "gen", "n", 4, 10, v => `ボスへの与ダメ+${v}%`);
vfx("basic", "gen", "n", 2, 5, v => `通常攻撃のダメージ+${v}`);
vfx("killHeal", "gen", "n", 1, 4, v => `敵を倒した味方のHP+${v}`);
vfx("atkRole", "gen", "r", 6, 15, v => `アタッカーの与ダメ+${v}%`);
vfx("tankHp", "gen", "n", 15, 35, v => `タンクの最大HP+${v}`);
vfx("supHeal", "gen", "r", 10, 25, v => `サポーターの回復量+${v}%`);
vfx("reconSpd", "gen", "n", 1, 3, v => `リコンの速度+${v}`);
vfx("rest", "gen", "n", 5, 15, v => `安息地の回復+${v}%`);
vfx("shop", "gen", "n", 5, 15, v => `行商人の価格-${v}%`);
vfx("after", "gen", "n", 2, 5, v => `戦闘後の回復+${v}%`);
vfx("eliteRelic", "gen", "r", 1, 1, () => "強敵のレリックがアンコモン以上になる", { once: true });
vfx("relic", "gen", "r", 1, 1, () => "出撃時、コモンのレリックを1つ持っている");
vfx("itemCapV", "gen", "n", 1, 1, () => "物資の上限+1", { once: true });
// 条件付き
vfx("lowHp", "cond", "n", 10, 20, v => `HPが半分以下の味方の与ダメ+${v}%`);
vfx("fullHp", "cond", "n", 6, 12, v => `HPが満タンの味方の与ダメ+${v}%`);
vfx("t1", "cond", "n", 15, 30, v => `1ターン目の与ダメ+${v}%`);
vfx("vsBleed", "cond", "n", 8, 15, v => `出血している敵への与ダメ+${v}%`);
vfx("vsMark", "cond", "n", 6, 12, v => `印の付いた敵への与ダメ+${v}%`);
vfx("vsArmor", "cond", "n", 8, 15, v => `装甲のある敵への与ダメ+${v}%`);
vfx("lastFoe", "cond", "n", 8, 15, v => `敵が1体のとき、与ダメ+${v}%`);
vfx("manyFoe", "cond", "n", 6, 12, v => `敵が3体以上のとき、被ダメ-${v}%`);
vfx("soloAlly", "cond", "r", 25, 40, v => `生き残りが1人のとき、与ダメ+${v}%`);
vfx("fallen", "cond", "r", 15, 30, v => `味方が倒れていると、与ダメ+${v}%`);
vfx("bossCut", "cond", "n", 5, 10, v => `ボス戦の被ダメ-${v}%`);
vfx("aoeCut", "cond", "n", 8, 15, v => `全体攻撃の被ダメ-${v}%`);
vfx("singleCut", "cond", "n", 4, 8, v => `単体攻撃の被ダメ-${v}%`);
vfx("apRich", "cond", "n", 8, 15, v => `APが5以上残っているとき、与ダメ+${v}%`);
vfx("early", "cond", "n", 8, 15, v => `敵より先に動いた味方の与ダメ+${v}%`);
vfx("guardHeal", "cond", "n", 3, 6, v => `ガードすると、最大HPの${v}%回復`);
vfx("killAp1", "cond", "r", 1, 1, () => "敵を倒すとAP+1(1ターンに1回)", { once: true });
vfx("openBleed", "cond", "n", 4, 8, v => `戦闘開始時、敵1体を出血させる(3ターン、${v}ずつ)`);
vfx("openMark", "cond", "n", 10, 20, v => `ボス戦の開始時、ボスに印(+${v}%、2ターン)`);
vfx("basicBleed", "cond", "n", 3, 6, v => `通常攻撃が当たった敵を出血させる(1ターン、${v})`);
vfx("itemHeal", "cond", "n", 20, 40, v => `消耗品の回復量+${v}%`);
vfx("counterV", "cond", "n", 5, 10, v => `反撃のダメージ+${v}`);
// 極(1%ほど。名前は持ち主の名になる)
vfx("capPlus", "x", "x", 1, 1, () => "全員のスキル枠+1", { once: true, named: "シオンの箒" });
vfx("apRegen", "x", "x", 1, 1, () => "毎ターンのAP回復+1", { once: true, named: "アウレルの髪紐" });
vfx("twinBasic", "x", "x", 1, 1, () => "通常攻撃が2回当たる", { once: true, named: "ドルヴの槌" });
vfx("bossRelic", "x", "x", 1, 1, () => "出撃時、エピックのレリックを1つ持っている", { once: true, named: "空の玉座の欠片" });
vfx("lastStand", "x", "x", 1, 1, () => "各戦闘で一度だけ、倒れるはずの味方がHP1で踏みとどまる", { once: true, named: "イェナの花冠" });
vfx("allUp", "x", "x", 1, 1, () => "出撃時、全員の最初のスキルが1段階強化されている", { once: true, named: "最初の巡礼者の杖" });
vfx("killAp", "x", "x", 1, 1, () => "敵を倒すたびにAP+1", { once: true, named: "隊長の名簿" });
vfx("bigAfter", "x", "x", 15, 15, () => "戦闘後の回復+15%", { once: true, named: "モルガの前掛け" });
// キャラ専用(各キャラ5種)
for (const p of PARTY_ALL) {
  const k = p.key, n = p.name;
  vfx(`ch.hp.${k}`, "ch", "n", 20, 40, v => `${n}の最大HP+${v}`, { ch: k, f: "hp" });
  vfx(`ch.spd.${k}`, "ch", "n", 1, 3, v => `${n}の速度+${v}`, { ch: k, f: "spd" });
  vfx(`ch.dmg.${k}`, "ch", "r", 8, 15, v => `${n}の与ダメ+${v}%`, { ch: k, f: "dmg" });
  vfx(`ch.cut.${k}`, "ch", "r", 6, 12, v => `${n}の被ダメ-${v}%`, { ch: k, f: "cut" });
  vfx(`ch.up.${k}`, "ch", "r", 1, 1, () => `出撃時、${n}の最初のスキルが1段階強化されている`, { ch: k, f: "up", once: true });
}
// スキル専用: 威力(数値そのものを上げる)・AP-1・先制になる・覚えて出る
const SK_NOPOW = ["stimAtk", "spotter", "rally", "order", "focus", "brace", "appraise", "regen"];
for (const id in SKILLS) {
  const s = SKILLS[id], nm = s.name, d0 = s.d(s.val);
  const dmg = /ダメージ|敵[^。]{0,8}に\d+|に\d+(、|。|$)|\d+ずつ/.test(d0) && !/被ダメ|受けるダメージ/.test(d0.split("。")[0]), heal = /HP\+\d+/.test(d0);
  if (s.val != null && (dmg || heal) && !SK_NOPOW.includes(id)) vfx(`sk.pow.${id}`, "sk", "n", 15, 35, v => `${nm}の${heal && !dmg ? "回復量" : "威力"}+${v}%`, { sk: id, f: "pow" });
  if (s.cost >= 2) vfx(`sk.cost.${id}`, "sk", "r", 1, 1, () => `${nm}のAP-1`, { sk: id, f: "cost", once: true });
  if (!s.pri && !s.free && !s.allyFirst && s.cost > 0) vfx(`sk.pri.${id}`, "sk", "r", 1, 1, () => `${nm}が先に動く(先制)`, { sk: id, f: "pri", once: true });
  vfx(`sk.learn.${id}`, "sk", "n", 1, 1, () => `出撃時、誰かが${nm}を覚えている`, { sk: id, f: "learn", once: true });
}
const VEST_BASE = ["指輪", "頭巾", "燭台", "冠", "鈴", "手鏡", "数珠", "杖", "外套", "短剣", "杯", "鍵", "首飾り", "籠手", "祈祷書", "仮面", "櫛", "角灯", "帯", "笛", "印章", "骨の匙", "耳飾り", "香炉の蓋"];
const VEST_AGE = [null, "煤けた", "擦り切れた", "名の削れた", "主のない"]; // 効果の数で古び方が決まる
const VEST_ASH = [0, 10, 25, 50, 90]; // 分解でもらえる灰(極が付いていれば+60)
const VEST_MAX = 6;
const VEST_TIER = { n: "並", r: "珍", x: "極" };
const VEST_COST = { reroll: 30, polish: 15, lock: 10 };
const PITY = 20; // 深い祈りでこの回数続けて極が出なければ、次の深い祈りで極が確定
const PRAYERS = [
  { id: "small", name: "小さな祈り", cost: 40, w: [0, 70, 30, 0, 0], desc: "効果1〜2つの遺物" },
  { id: "deep", name: "深い祈り", cost: 120, w: [0, 0, 50, 35, 15], desc: "効果2〜4つの遺物" },
];
// 格ごと・種類ごとの候補
const VEST_POOL = {}; for (const k in VEST_FX) { const f = VEST_FX[k], key = f.tier === "x" ? "x" : `${f.tier}.${f.cat}`; (VEST_POOL[key] = VEST_POOL[key] || []).push(k); }
const VEST_CAT_W = { gen: 30, cond: 20, ch: 20, sk: 30 };
const VEST_TIER_W = { n: 75, r: 24, x: 1 };
const rollW = (rnd, w) => { let x = rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; } return w.length - 1; };
const rollKey = (rnd, obj) => { const ks = Object.keys(obj); return ks[rollW(rnd, ks.map(k => obj[k]))]; };
const rollV = (rnd, f) => f.min + Math.floor(rnd() * (f.max - f.min + 1));
// 効果を1つ振る。force: "x" なら極を確定。have: すでに付いている効果(once のものは重ねない)
function rollFx(rnd, have = [], force) {
  for (let g = 0; g < 50; g++) {
    const tier = force || rollKey(rnd, VEST_TIER_W);
    const pool = tier === "x" ? VEST_POOL.x : VEST_POOL[`${tier}.${rollKey(rnd, VEST_CAT_W)}`];
    if (!pool || !pool.length) continue;
    const k = pool[Math.floor(rnd() * pool.length)], f = VEST_FX[k];
    if ((f.once || f.cat === "sk" || f.cat === "ch") && have.some(x => x.k === k)) continue;
    if (tier === "x" && have.some(x => VEST_FX[x.k] && VEST_FX[x.k].tier === "x")) continue; // 極は1つの遺物に1つまで
    return { k, v: rollV(rnd, f) };
  }
  return { k: "dmg", v: rollV(rnd, VEST_FX.dmg) };
}
function makeVestige(rnd, n, forceX) {
  const fx = []; for (let i = 0; i < n; i++) fx.push(rollFx(rnd, fx, forceX && i === 0 ? "x" : null));
  return { base: VEST_BASE[Math.floor(rnd() * VEST_BASE.length)], fx };
}
// 古い形式(効果がキーの文字列だけ)を直す
const vfxOf = x => typeof x === "string" ? { k: x, v: (VEST_FX[x] || { max: 1 }).max } : x;
function vestFixOne(vo) { if (vo) vo.fx = vo.fx.map(vfxOf).filter(x => VEST_FX[x.k]); return vo; }
const vestX = vo => vo.fx.map(vfxOf).find(x => VEST_FX[x.k] && VEST_FX[x.k].tier === "x");
const vestName = vo => { const x = vestX(vo); return x ? VEST_FX[x.k].named : `${VEST_AGE[vo.fx.length]}${vo.base}`; };
const vfxLine = x => { const f = VEST_FX[x.k]; return `${f.tier === "x" ? "◆" : f.tier === "r" ? "◇" : ""}${f.t(x.v)}${f.max > f.min && x.v >= f.max ? "★" : ""}${x.lock ? "(封)" : ""}`; };
const vestLines = vo => vo.fx.map(vfxOf).map(vfxLine);
const vestAshOf = vo => VEST_ASH[vo.fx.length] + (vestX(vo) ? 60 : 0);
// 合計: 汎用・条件・極はキーごとの足し算。キャラ専用は ch[キャラ][f]、スキル専用は sk[f][スキル]
function vestSum(vo) {
  const o = { ch: {}, sk: { pow: {}, cost: {}, pri: {}, learn: {} } };
  for (const x0 of (vo && vo.fx) || []) { const x = vfxOf(x0), f = VEST_FX[x.k]; if (!f) continue;
    if (f.cat === "ch") { const c = o.ch[f.ch] = o.ch[f.ch] || {}; c[f.f] = (c[f.f] || 0) + x.v; }
    else if (f.cat === "sk") o.sk[f.f][f.sk] = (o.sk[f.f][f.sk] || 0) + x.v;
    else o[x.k] = (o[x.k] || 0) + x.v; }
  return o;
}
// 断罪のランの後にもらえる遺物。登った層・頂・段が高いほど効果が多くなりやすい
function vestOfRun(run, rnd) {
  const sc = (run.stage - 1) + (run.phase === "clear" ? 1 : 0) + (run.asc || 0) / 3;
  return makeVestige(rnd, rollW(rnd, [0, Math.max(5, 50 - sc * 9), 35, 12 + sc * 5, 3 + sc * 4]));
}
// 戦闘中の効果は、擬似レリック _vest が b.vest を見て効かせる
const VV = b => b.vest || {};
const vAlly = c => c.src && c.src.side === "ally" && c.src.max;
RELICS._vest = { name: "遺物", desc: "", mod: {
  turnAp: (v, b, c) => c.turn === 1 ? v + (VV(b).ap1 || 0) : v,
  apRegen: (v, b) => v + (VV(b).apRegen || 0),
  dmgOut: (v, b, c) => {
    if (!vAlly(c)) return v; const V = VV(b), u = c.src, e = c.victim;
    let m = 100 + (V.dmg || 0);
    if (u.cls === "assault") m += (V.atkRole || 0);
    if (e.boss) m += (V.boss || 0);
    if (V.ch[u.key] && V.ch[u.key].dmg) m += V.ch[u.key].dmg;
    if (V.lowHp && u.hp <= u.max / 2) m += V.lowHp;
    if (V.fullHp && u.hp >= u.max) m += V.fullHp;
    if (V.t1 && b.turn === 1) m += V.t1;
    if (V.vsBleed && e.lacer > 0) m += V.vsBleed;
    if (V.vsMark && e.mark > 0) m += V.vsMark;
    if (V.vsArmor && e.armor > 0) m += V.vsArmor;
    if (V.lastFoe && b.alive(b.enemies).length === 1) m += V.lastFoe;
    if (V.soloAlly && b.alive(b.party).length === 1) m += V.soloAlly;
    if (V.fallen && b.party.some(x => x.hp <= 0)) m += V.fallen;
    if (V.apRich && b.ap >= 5) m += V.apRich;
    if (V.early && !b.enemyActed) m += V.early;
    return v * m / 100; },
  dmgIn: (v, b, c) => { const V = VV(b), u = c.victim; if (!u.max) return v;
    let m = (1 - (V.cut || 0) / 100) * (u.guard ? 1 - (V.guard || 0) / 100 : 1);
    if (V.ch[u.key] && V.ch[u.key].cut) m *= 1 - V.ch[u.key].cut / 100;
    if (V.manyFoe && b.alive(b.enemies).length >= 3) m *= 1 - V.manyFoe / 100;
    if (V.bossCut && b.enemies.some(e => e.boss)) m *= 1 - V.bossCut / 100;
    if (V.aoeCut && !c.single) m *= 1 - V.aoeCut / 100;
    if (V.singleCut && c.single) m *= 1 - V.singleCut / 100;
    return v * m; },
  healAmt: (v, b, c) => { const V = VV(b), h = b.party.find(u => u.id === b.by); return v * (1 + (V.heal || 0) / 100 + (h && h.cls === "support" && !c.fromItem ? (V.supHeal || 0) / 100 : 0) + (c.fromItem ? (V.itemHeal || 0) / 100 : 0)); },
  markV: (v, b) => v + (VV(b).mark || 0),
  basicAtk: (v, b) => v + (VV(b).basic || 0),
  counterDmg: (v, b) => v + (VV(b).counterV || 0),
  basicHits: (v, b) => VV(b).twinBasic ? Math.max(v, 2) : v,
}, on: {
  afterPlan: b => { const V = VV(b); if (b.turn !== 1) return;
    if (V.openBleed) { const es = b.alive(b.enemies); if (es.length) { const e = b.pick(es); bleedE(b, e, 3, V.openBleed); } }
    if (V.openMark) for (const e of b.alive(b.enemies)) if (e.boss) { e.mark = Math.max(e.mark || 0, 2); e.markV = Math.max(e.markV || 0, V.openMark); } },
  enemyDown: (b, c) => { const V = VV(b), u = c.src; if (!(u && u.side === "ally" && u.max && u.hp > 0)) return;
    if (V.killHeal) b.heal(u, V.killHeal, true);
    if (V.killAp) { if (b.ap < b.apMax()) { b.ap++; b.say("遺物: AP+1", "skill"); } }
    else if (V.killAp1 && b.killApT !== b.turn && b.ap < b.apMax()) { b.killApT = b.turn; b.ap++; b.say("遺物: AP+1", "skill"); } },
  afterGuard: (b, u) => { if (VV(b).guardHeal) b.heal(u, Math.round(u.max * VV(b).guardHeal / 100), true); },
  afterHit: (b, c) => { if (VV(b).basicBleed && c.basic && vAlly(c) && c.victim.side === "enemy" && c.victim.hp > 0) bleedE(b, c.victim, 1, VV(b).basicBleed); },
} };
// 断罪の段(+1〜+9)。+N はそれ以下の段の補正もすべて重なる。m は Run.dm() に足す値(ascで始まる数・healは掛け算)
const ASC = [
  null,
  { name: "第二層から、強敵戦に敵が1体増える", m: { eliteExtra: 2 } },
  { name: "通常の敵のHP+10%", m: { ascHp: 1.1 } },
  { name: "安息地の回復50%→35%", m: { rest: 0.35 } },
  { name: "ボスのHP+10%", m: { ascBossHp: 1.1 } },
  { name: "出撃時の物資と銀片が0", m: { poor: true } },
  { name: "戦闘後の回復が半分", m: { heal: 0.5 } },
  { name: "敵の攻撃+8%", m: { ascAtk: 1.08 } },
  { name: "各戦闘の1ターン目、AP-2", m: { ap1: -2 } },
  { name: "第四層でボス2連戦", m: { twinBoss: true } },
];
const ASC_MAX = 9;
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
    runs: m.done.runs + (m.cur ? 1 : 0), elites: m.done.elites + c.elites, clears: m.done.clears + c.clear, trueClears: m.done.trueClears + c.trueClear, maxBossStage: m.maxBossStage, maxFrags: m.maxFrags, bosses: m.bosses, reached4: !!m.reached4, trueBy: m.trueBy || {}, clearBy: m.clearBy || {},
    ascBest: m.ascBest ?? -1, vestGot: m.vestGot || 0, deepN: m.deepN || 0, vestX: m.vestXGot ? 1 : 0 };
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
  if (run.clearType === "true") { m.trueBy = m.trueBy || {}; m.trueBy[run.diff || "silver"] = true;
    if (run.diff === "diamond") { m.ascOpen = Math.max(m.ascOpen || 0, Math.min(ASC_MAX, (run.asc || 0) + 1)); m.ascBest = Math.max(m.ascBest ?? -1, run.asc || 0); } }
  if (run.phase === "clear") { m.clearBy = m.clearBy || {}; m.clearBy[run.diff || "silver"] = true; }
  if (run.stage >= 4) m.reached4 = true;
  m.maxBossStage = Math.max(m.maxBossStage, bossStage); m.maxFrags = Math.max(m.maxFrags, run.frags || 0);
  const t = metaTotals(m), fresh = [];
  for (const u of UNLOCKS) if (!m.unlocked.includes(u.id) && u.test(t)) { m.unlocked.push(u.id); fresh.push(u); }
  return fresh;
}
// 遺物の保管と灰(meta.vest: 遺物の配列、meta.ash: 灰、meta.vestNew: 保管がいっぱいで置き場を待っている遺物、meta.pity: 深い祈りで極が出ていない回数)
// 実績用の記録(遺物を手に入れた数・極を手に入れたか)
function vestCount(m, vo) { m.vestGot = (m.vestGot || 0) + 1; if (vestX(vo)) m.vestXGot = true; }
// 解放の判定だけをする(祭壇など、ランの外で記録が増えたとき用)
function metaCheck(m) { const t = metaTotals(m), fresh = []; for (const u of UNLOCKS) if (!m.unlocked.includes(u.id) && u.test(t)) { m.unlocked.push(u.id); fresh.push(u); } return fresh; }
function vestFix(m) { m.vest = (m.vest || []).map(vestFixOne); if (m.vestNew) vestFixOne(m.vestNew); return m; }
function vestGrant(m, run, rnd) {
  if (run.diff !== "diamond" || m.vestSeed === run.seed) return null;
  vestFix(m); m.vestSeed = run.seed; const vo = vestOfRun(run, rnd); vestCount(m, vo);
  if (m.vest.length < VEST_MAX) m.vest.push(vo); else m.vestNew = vo;
  return vo;
}
function vestBreak(m, i) { vestFix(m); const vo = m.vest[i]; if (!vo) return 0; m.vest.splice(i, 1); const a = vestAshOf(vo); m.ash = (m.ash || 0) + a; if (m.vestNew && m.vest.length < VEST_MAX) { m.vest.push(m.vestNew); m.vestNew = null; } return a; }
function vestDropNew(m) { if (!m.vestNew) return 0; const a = vestAshOf(m.vestNew); m.ash = (m.ash || 0) + a; m.vestNew = null; return a; }
function vestPray(m, id, rnd) {
  vestFix(m); const p = PRAYERS.find(x => x.id === id); if (!p || (m.ash || 0) < p.cost || m.vest.length >= VEST_MAX) return null;
  m.ash -= p.cost; const force = id === "deep" && (m.pity || 0) >= PITY;
  const vo = makeVestige(rnd, rollW(rnd, p.w), force);
  if (id === "deep") { m.pity = vestX(vo) ? 0 : (m.pity || 0) + 1; m.deepN = (m.deepN || 0) + 1; }
  vestCount(m, vo);
  m.vest.push(vo); return vo;
}
// 灰の使い道: 振り直し(効果を別の効果に)・磨き直し(数値だけ引き直す)・封じ(振り直しで消えないように。1つの遺物に1つ)
function vestReroll(m, i, j, rnd) {
  vestFix(m); const vo = m.vest[i]; if (!vo || !vo.fx[j] || vo.fx[j].lock || (m.ash || 0) < VEST_COST.reroll) return null;
  m.ash -= VEST_COST.reroll; const rest = vo.fx.filter((_, q) => q !== j); vo.fx[j] = rollFx(rnd, rest); if (vestX(vo)) m.vestXGot = true; return vo.fx[j];
}
function vestPolish(m, i, j, rnd) {
  vestFix(m); const vo = m.vest[i], x = vo && vo.fx[j]; if (!x || (m.ash || 0) < VEST_COST.polish) return null; const f = VEST_FX[x.k]; if (f.max <= f.min) return null;
  m.ash -= VEST_COST.polish; x.v = rollV(rnd, f); return x;
}
function vestLock(m, i, j) {
  vestFix(m); const vo = m.vest[i], x = vo && vo.fx[j]; if (!x || x.lock || (m.ash || 0) < VEST_COST.lock) return null;
  m.ash -= VEST_COST.lock; for (const y of vo.fx) delete y.lock; x.lock = true; return x;
}
function unlockName(u) { return u.kind === "char" ? (PARTY_ALL.find(p => p.key === u.key) || { name: u.key }).name : `レリック「${RELICS[u.key].name}」`; }

// ===== ボット用: 報酬画面での選び方(シミュレーション用) =====
// pref: 欲しいスキルの順(前ほど優先)。強化はいちばん数値の大きいスキルへ
function autoGrow(r, pref = []) {
  if (r.relicOffer) r.chooseRelic(0);
  const bestUp = () => { let best = null, bv = -1; for (const { u, s } of r.upgradeCands()) { const v = (SKILLS[s].val || 10) / Math.max(1, skOf(u, s).cost); if (v > bv) { bv = v; best = { u, s }; } } return best; };
  if (r.small) { const b = bestUp(); if (b && r.small.some(x => x.k === "up")) return r.takeSmall("up", b); return r.takeSmall("skip"); }
  if (r.offer && r.offer.length) {
    const rank = o => { const k = pref.indexOf(o.s); return k < 0 ? 40 : k; };
    const free = r.offer.map((o, i) => [o, i]).filter(([o]) => o.u.skills.length < capOf(o.u)).sort((a, b) => rank(a[0]) - rank(b[0]));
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
    offer: r.offer ? r.offer.map(o => ({ u: o.u.id, s: o.s, off: o.off || null })) : null,
    shop: r.shop ? { ...r.shop, goods: r.shop.goods.map(g => g.u ? { ...g, u: g.u.id } : g) } : null,
    event: r.event, frags: r.frags || 0, fragStage: !!r.fragStage, pendingFrag: !!r.pendingFrag, clearType: r.clearType || null,
    lockedRelics: r.lockedRelics || [], bossesKilled: r.bossesKilled || [], diff: r.diff || "silver", obsKills: r.obsKills || 0, relicOffer: r.relicOffer || null, relicKind: r.relicKind || null, vest: r.vest || null, vestObj: r.vestObj || null, asc: r.asc || 0, startOffer: !!r.startOffer, twinDone: !!r.twinDone, twinMap: r.twinMap || null, twinNoted: !!r.twinNoted, small: r.small || null, upCands: r.upCands ? r.upCands.map(c => ({ u: c.u.id, s: c.s })) : null,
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
    lockedRelics: d.lockedRelics || [], bossesKilled: d.bossesKilled || [], diff: d.diff || "silver", obsKills: d.obsKills || 0, relicOffer: d.relicOffer || null, relicKind: d.relicKind || null, vest: d.vest || null, vestObj: d.vestObj || null, asc: d.asc || 0, startOffer: !!d.startOffer, twinDone: !!d.twinDone, twinMap: d.twinMap || null, twinNoted: !!d.twinNoted, small: d.small || null });
  r.members = d.members.map(u => ({ ...u, coverBy: null }));
  for (const u of r.members) if (!u.key) { const p = PARTY_ALL.find(q => q.key === u.name); if (p) { u.key = p.key; u.name = p.name; } } // 名前の置き換え前の保存
  const byId = id => r.members.find(u => u.id === id) || null;
  r.offer = d.offer ? d.offer.map(o => ({ u: byId(o.u), s: o.s, off: o.off || null })) : null;
  r.upCands = d.upCands ? d.upCands.map(c => ({ u: byId(c.u), s: c.s })) : null;
  r.shop = d.shop ? { ...d.shop, goods: d.shop.goods.map(g => g.u ? { ...g, u: byId(g.u) } : g) } : null;
  r.battle = null;
  if (d.battle) r.battle = loadBattle(d.battle, r.members, r.items, r.med, r.relics);
  if (r.phase === "gate") r.gateChoose(true); // 欠片の仕組みを外す前の保存: そのまま第四層へ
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

