// =====================================================================
// content-versk.js — 題材(Versk)ごとの中身。新しいゲームではこのファイルを丸ごと差し替える
//
// 書くもの:
//   CFG への追加設定 / STATUSES 状態異常 / SKILLS 味方スキル / ITEMS 消耗品 / RELICS レリック
//   PARTY_ALL 味方キャラ / ENEMIES 敵 / ENEMY_AI 敵の行動決定 / ACTIONS 敵の行動(実行・表示・脅威判定)
//   ENCOUNTERS 単発戦闘の一覧 / Bots 簡易ボット / Smart.OPT 先読みボットの設定
// 関数の第1引数 b は Battle。b.hit / b.heal / b.inflict / b.say / b.fx / b.foes(u) / b.friends(u) などを使う。
// =====================================================================

Object.assign(CFG, {
  enemyHeavy: true,   // 敵の通常射撃が約3割で集中射撃(2倍・出血)
  afterHeal: 0.15,    // 連戦: 戦闘に勝った後の回復割合
  restHeal: 0.5,      // 連戦: 安息地での回復割合
  party: ["ARGUS Assault", "ARGUS Support", "ARGUS Tank"],
});

// ---- 状態異常(味方にかかる)。tick=ターン終了時の処理 / spd=速度補正 / badness=先読みの評価での重さ ----
const STATUSES = {
  bleed: { name: "出血", got: "出血した", badness: 15,
    tick(b, u) {
      const bd = b.has("patch") ? 2 : 5; u.hp = Math.max(0, u.hp - bd); b.stats.bleedDmg += bd;
      b.say(`${u.name} は出血で ${bd} ダメージ`, "hurt"); b.fx({ k: "hit", id: u.id, d: bd, hp: u.hp });
      if (u.hp <= 0) { b.say(`${u.name} は倒れた`, "down"); b.stats.anyDown = true; }
    } },
  fract: { name: "骨折", got: "骨折した(速度-4)", spd: -4, badness: 10 },
};

// ---- 味方スキル ----
// cost=AP / val=効果量 / up=強化(+)後の上書き / tgt: enemy|ally|other(自分以外の味方)|none
// pri=先制(速度より先に処理) / heavy=重いスキル(統計用) / d=説明文 / use(b,u,t,v)=効果 / useful(b,u,t)=先読みが候補にする条件
const SKILLS = {
  shot:     { name: "斬りつけ", cost: 2, val: 35, up: { val: 45 }, tgt: "enemy", d: v => `敵単体に${v}ダメージ`, use: (b, u, t, v) => { b.hit(u, t, v, true); } },
  burst:    { name: "大上段", cost: 5, val: 70, up: { val: 90 }, tgt: "enemy", heavy: 1, d: v => `敵単体に${v}ダメージ`, use: (b, u, t, v) => { b.hit(u, t, v, true); } },
  aid:      { name: "手当て", cost: 2, val: 30, up: { val: 40 }, tgt: "ally", d: v => `味方単体のHP+${v}`,
    use: (b, u, t, v) => { b.say(`${t.name} のHP+${b.heal(t, v)}`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); }, useful: (b, u, t) => !(t.hp > t.max - 10) },
  cure:     { name: "縫合", cost: 3, val: 10, up: { cost: 2, val: 20 }, tgt: "ally", d: v => `味方単体の出血・骨折を治し、HP+${v}`,
    use: (b, u, t, v) => { t.bleed = t.fract = false; b.say(`${t.name} の傷を縫った(HP+${b.heal(t, v)})`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); },
    useful: (b, u, t) => t.bleed || t.fract },
  stim:     { name: "香を焚く", cost: 4, val: 25, up: { val: 35 }, tgt: "none", heavy: 1, d: v => `味方全員のHP+${v}`,
    use: (b, u, t, v) => { for (const x of b.alive(b.friends(u))) { b.say(`${x.name} のHP+${b.heal(x, v)}`, "heal"); b.fx({ k: "heal", id: x.id, hp: x.hp }); } } },
  cover:    { name: "庇う", cost: 1, up: { cost: 0 }, tgt: "other", pri: 1, d: () => "指定した味方への単体攻撃を肩代わり(被ダメ半減)",
    use: (b, u, t) => { t.coverBy = u; b.say(`${u.name} は ${t.name} の前に立った`); b.fx({ k: "guard", id: u.id }); } },
  shield:   { name: "大盾", cost: 4, up: { cost: 3 }, tgt: "none", pri: 1, heavy: 1, d: () => "このターン、味方全員への攻撃を肩代わり(被ダメ半減)",
    use: (b, u) => { u.shield = true; b.say(`${u.name} は大盾を構えて前に出た`); b.fx({ k: "guard", id: u.id }); } },
  mark:     { name: "印付け", cost: 1, val: 30, up: { val: 50 }, tgt: "enemy", d: v => `2ターンの間、対象が受けるダメージ+${v}%(印)`,
    use: (b, u, t, v) => { t.mark = 2; t.markV = v; b.say(`${t.name} に印を付けた(+${v}%)`); b.deb(t.id); } },
  scout:    { name: "遠見", cost: 2, up: { cost: 1 }, tgt: "none", d: () => "次のターンから2ターン、敵の行動内容をすべて見抜く",
    use: b => { b.scoutLeft = 2; b.say("敵の動きを見通した"); } },
  suppress: { name: "足止め", cost: 2, val: 10, up: { val: 25 }, tgt: "enemy", pri: 1, d: v => `対象に${v}ダメージ、このターンの行動を最後に回す`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); if (t.hp > 0) t.suppressed = true; } },
  smoke:    { name: "灰撒き", cost: 4, up: { cost: 3 }, tgt: "none", pri: 1, heavy: 1, d: () => "このターン、敵の攻撃の命中率50%",
    use: b => { b.smoke = true; b.say("灰が舞い、視界が濁った"); } },
  headshot: { name: "喉突き", cost: 3, val: 30, up: { val: 38 }, tgt: "enemy", d: v => `敵単体に${v}。対象のHPが半分以下なら${v * 2}`,
    use: (b, u, t, v) => { b.hit(u, t, t.hp <= t.max * 0.5 ? v * 2 : v, true); } },
  counter:  { name: "返し刃", cost: 2, val: 20, up: { val: 30 }, tgt: "none", pri: 1, d: v => `このターン、被ダメ25%減。単体攻撃を受けるたび攻撃者に${v}ダメージ`,
    use: (b, u, t, v) => { u.counter = v; b.say(`${u.name} は刃を返して構えた`); b.fx({ k: "guard", id: u.id }); } },
  scatter:  { name: "薙ぎ払い", cost: 2, val: 18, up: { val: 24 }, tgt: "none", d: v => `敵全体に${v}ダメージ`,
    use: (b, u, t, v) => { for (const e of b.alive(b.foes(u))) b.hit(u, e, v, false); } },
  double:   { name: "二の太刀", cost: 4, val: 26, up: { val: 32 }, tgt: "enemy", d: v => `敵単体に${v}×2回`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); if (t.hp > 0) b.hit(u, t, v, true); } },
  launcher: { name: "焙烙", cost: 4, val: 45, up: { val: 55 }, tgt: "none", heavy: 1, d: v => `敵全体に${v}ダメージ`,
    use: (b, u, t, v) => { for (const e of b.alive(b.foes(u))) b.hit(u, e, v, false); } },
  ammo:     { name: "息継ぎ", cost: 0, val: 3, up: { val: 4 }, tgt: "none", d: v => `このキャラの行動を使って、次のターンのAP+${v}`,
    use: (b, u, t, v) => { b.apNext = (b.apNext || 0) + v; b.say(`次のターンのAP+${v}`, "skill"); } },
  stimAtk:  { name: "火酒", cost: 1, up: { cost: 0 }, tgt: "ally", pri: 1, d: () => "このターン、味方単体の与ダメージ1.6倍",
    use: (b, u, t) => { addBuff(t, 1.6); b.say(`${t.name} に火酒を回した(×1.6)`, "skill"); b.fx({ k: "heal", id: t.id, hp: t.hp }); } },
  taunt:    { name: "名乗り", cost: 1, up: { cost: 0 }, tgt: "none", pri: 1, d: () => "このターン、敵の単体攻撃をすべて自分に向けさせ、被ダメ35%減",
    use: (b, u) => { b.taunt = u; b.say(`${u.name} は名乗りを上げた`, "warn"); b.fx({ k: "guard", id: u.id }); } },
  bash:     { name: "体当たり", cost: 2, val: 20, up: { val: 30 }, tgt: "enemy", pri: 1, d: v => `敵単体に${v}、このターンその敵の攻撃は半減`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); if (t.hp > 0) t.staggered = true; } },
  flash:    { name: "目潰し", cost: 3, up: { cost: 2 }, tgt: "none", pri: 1, heavy: 1, d: () => "敵全員に12ダメージ、行動をこのターンの最後に回し、攻撃を30%弱める",
    use: (b, u) => { for (const e of b.alive(b.foes(u))) { b.hit(u, e, 12, false); if (e.hp > 0) { e.suppressed = true; e.dazed = true; } } b.say("目潰しの粉が舞った", "skill"); b.fx({ k: "shake" }); } },
  trap:     { name: "虎挟み", cost: 2, val: 30, up: { val: 45 }, tgt: "none", d: v => `次に行動した敵に${v}ダメージ(ターンをまたいで残る)`,
    use: (b, u, t, v) => { b.trap = Math.max(b.trap || 0, v); b.say("足元に虎挟みを仕掛けた"); } },
  // ---- ロールの汎用スキル(セッション中に覚える候補。ROLE_POOL で振り分け) ----
  // アタッカー
  ricochet:  { name: "貫き", cost: 3, val: 32, up: { val: 40 }, tgt: "enemy", d: v => `敵単体に${v}。倒したら、残った敵1体に同じダメージ`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); if (t.hp <= 0) { const n = b.alive(b.foes(u))[0]; if (n) { b.say("刃が次の敵へ抜けた", "skill"); b.hit(u, n, v, true); } } } },
  focus:     { name: "狙い澄まし", cost: 1, up: { cost: 0 }, tgt: "none", free: 1, d: () => "行動を使わずに使う。このターン、このキャラの与ダメージ1.5倍",
    use: (b, u) => { addBuff(u, 1.5); b.say(`${u.name} は狙いを澄ませた(×1.5)`, "skill"); } },
  lacerate:  { name: "鋸刃", cost: 2, val: 16, up: { val: 22 }, tgt: "enemy", d: v => `敵単体に${v}、3ターンの間ターン終了時に出血で${Math.round(v * 0.6)}ダメージ(重ねると延長)`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); if (t.hp > 0) { t.lacer = Math.min(6, (t.lacer || 0) + 3); t.lacerV = Math.max(t.lacerV || 0, Math.round(v * 0.6)); b.say(`${t.name} は出血している(${t.lacer}ターン)`); b.deb(t.id); } } },
  markShot:  { name: "狙い撃ち", cost: 2, val: 26, up: { val: 34 }, tgt: "enemy", d: v => `敵単体に${v}。印の付いた敵に当てると次のターンのAP+2`,
    use: (b, u, t, v) => { const mk = t.mark > 0; b.hit(u, t, v, true); if (mk) { b.apNext = (b.apNext || 0) + 2; b.say("狙い通り。次のターンAP+2", "skill"); } } },
  pinDown:   { name: "矢の雨", cost: 3, val: 12, up: { val: 18 }, tgt: "none", d: v => `敵全体に${v}ダメージ、全員の行動をこのターンの最後に回す`,
    use: (b, u, t, v) => { for (const e of b.alive(b.foes(u))) { b.hit(u, e, v, false); if (e.hp > 0) e.suppressed = true; } } },
  // サポーター
  bandage:   { name: "包帯", cost: 1, val: 15, up: { val: 22 }, tgt: "ally", d: v => `味方単体のHP+${v}、出血を止める`,
    use: (b, u, t, v) => { t.bleed = false; b.say(`${t.name} のHP+${b.heal(t, v)}`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); }, useful: (b, u, t) => t.bleed || t.hp < t.max - 12 },
  vestAll:   { name: "身固め", cost: 3, val: 25, up: { val: 35 }, tgt: "none", pri: 1, d: v => `このターン、味方全員の被ダメージ-${v}%(先に動く)`,
    use: (b, u, t, v) => { for (const x of b.alive(b.friends(u))) addCut(x, v / 100); b.say(`身を固めた(全員の被ダメ-${v}%)`, "skill"); } },
  adrenaline:{ name: "気付け薬", cost: 2, val: 10, up: { val: 18 }, tgt: "ally", d: v => `味方単体のHP+${v}。次のターン、その味方の与ダメージ1.5倍`,
    use: (b, u, t, v) => { addBuffNext(t, 1.5); b.say(`${t.name} に気付け薬(HP+${b.heal(t, v)})`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); } },
  drone:     { name: "祈り歌", cost: 3, val: 8, up: { val: 12 }, tgt: "none", d: v => `2ターンの間、ターン終了時に味方全員のHP+${v}`,
    use: (b, u, t, v) => { for (const x of b.alive(b.friends(u))) { x.regen = Math.max(x.regen || 0, 2); x.regenV = Math.max(x.regenV || 0, v); } b.say("祈りの歌が流れた(2ターン)", "heal"); } },
  morphine:  { name: "芥子", cost: 2, up: { cost: 1 }, tgt: "ally", pri: 1, d: () => "このターン、味方単体の被ダメージ-50%(先に動く)",
    use: (b, u, t) => { addCut(t, 0.5); b.say(`${t.name} に芥子(被ダメ-50%)`, "heal"); b.fx({ k: "guard", id: t.id }); } },
  // タンク
  fortify:   { name: "鉄壁", cost: 1, up: { cost: 0 }, tgt: "none", pri: 1, d: () => "このターン、自分の被ダメージ-50%(先に動く)",
    use: (b, u) => { addCut(u, 0.5); b.say(`${u.name} は身を固めた(被ダメ-50%)`); b.fx({ k: "guard", id: u.id }); } },
  vengeance: { name: "意趣返し", cost: 2, val: 15, up: { val: 25 }, tgt: "enemy", d: v => `敵単体に「${v}+自分が失ったHPの40%」ダメージ`,
    use: (b, u, t, v) => { b.hit(u, t, v + Math.round((u.max - u.hp) * 0.4), true); } },
  shieldBash:{ name: "盾打ち", cost: 3, val: 28, up: { val: 36 }, tgt: "enemy", pri: 1, d: v => `敵単体に${v}、このターンその敵の攻撃を半減し、行動を最後に回す`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); if (t.hp > 0) { t.staggered = true; t.suppressed = true; } } },
  formation: { name: "円陣", cost: 3, up: { cost: 2 }, tgt: "none", pri: 1, d: () => "このターン、自分以外の味方全員の被ダメージ-35%(先に動く)",
    use: (b, u) => { for (const x of b.alive(b.friends(u))) if (x !== u) addCut(x, 0.35); b.say(`${u.name} が円陣を組ませた`, "skill"); b.fx({ k: "guard", id: u.id }); } },
  parry:     { name: "受け流し", cost: 1, up: { cost: 0 }, tgt: "none", pri: 1, d: () => "このターン、自分が最初に受ける単体攻撃を無効にする(先に動く)",
    use: (b, u) => { u.parry = Math.max(u.parry || 0, 1); b.say(`${u.name} は受け流しの構え`); b.fx({ k: "guard", id: u.id }); } },
  // リコン
  disrupt:   { name: "牽制", cost: 1, up: { cost: 0 }, tgt: "enemy", pri: 1, d: () => "このターン、敵単体の攻撃を30%弱める(先に動く)",
    use: (b, u, t) => { t.dazed = true; b.say(`${t.name} を牽制した`); b.deb(t.id); } },
  analyze:   { name: "見切り", cost: 2, up: { cost: 1 }, tgt: "enemy", d: () => "敵単体の装甲をこの戦闘中ゼロにし、印を付ける(被ダメ+20%、2ターン)",
    use: (b, u, t) => { t.armor = 0; t.mark = Math.max(t.mark || 0, 2); t.markV = Math.max(t.markV || 0, 20); b.say(`${t.name} を見切った(装甲0)`, "skill"); b.deb(t.id); } },
  decoy:     { name: "囮", cost: 2, up: { cost: 1 }, tgt: "none", pri: 1, d: () => "このターン、敵の攻撃が30%で外れる(灰撒きとは重ならない)",
    use: b => { if (!b.smoke) { b.smoke = true; b.smokeP = 0.3; } b.say("囮で敵の目をそらした"); } },
  spotter:   { name: "耳打ち", cost: 1, up: { cost: 0 }, tgt: "other", pri: 1, d: () => "このターン、味方単体の与ダメージ1.3倍(先に動く)",
    use: (b, u, t) => { addBuff(t, 1.3); b.say(`${u.name} が ${t.name} に耳打ち(×1.3)`, "skill"); } },
  // ---- Sable(上位難易度の報酬キャラ)の固有スキル ----
  blitz:     { name: "抜き打ち", cost: 2, val: 26, up: { val: 34 }, tgt: "enemy", pri: 1, d: v => `誰よりも先に、敵単体に${v}ダメージ`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); } },
  feint:     { name: "陽炎", cost: 2, up: { cost: 1 }, tgt: "none", pri: 1, d: () => "このターン、自分への単体攻撃をすべてかわす(先に動く)",
    use: (b, u) => { u.parry = 9; b.say(`${u.name} の姿が揺らいだ`, "skill"); b.fx({ k: "guard", id: u.id }); } },
  reaper:    { name: "刈り取り", cost: 4, val: 28, up: { val: 36 }, tgt: "none", heavy: 1, d: v => `敵全体に${v}。HPが25%以下になった敵はそのまま倒す`,
    use: (b, u, t, v) => { for (const e of b.alive(b.foes(u))) { b.hit(u, e, v, false); if (e.hp > 0 && e.hp <= e.max * 0.25) { b.say(`${e.name} を刈り取った`, "skill"); b.hit(u, e, e.hp * 3 + 40, false, false, false, { noArmor: true }); } } } },
  // ---- 解放キャラの固有スキル ----
  snipe:     { name: "一矢", cost: 3, val: 55, up: { val: 70 }, tgt: "enemy", d: v => `敵単体に${v}ダメージ。装甲を無視`,
    use: (b, u, t, v) => { b.hit(u, t, v, true, false, false, { noArmor: true }); } },
  execute:   { name: "止め", cost: 2, val: 20, up: { val: 28 }, tgt: "enemy", d: v => `敵単体に${v}。対象のHPが25%以下なら確実に仕留める`,
    use: (b, u, t, v) => { const fin = t.hp <= t.max * 0.25; if (fin) b.say(`${u.name} は急所を狙った`, "skill"); b.hit(u, t, fin ? t.hp * 3 + 40 : v, true, false, false, { noArmor: fin }); } },
  regen:     { name: "膏薬", cost: 2, val: 10, up: { val: 14 }, tgt: "ally", d: v => `味方単体に処置。3ターンの間、ターン終了時にHP+${v}`,
    use: (b, u, t, v) => { t.regen = 3; t.regenV = v; b.say(`${t.name} に膏薬を塗った(3ターン)`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); }, useful: (b, u, t) => !(t.regen > 0) && t.hp < t.max - 15 },
  revive:    { name: "呼び戻し", cost: 4, up: { cost: 3 }, tgt: "down", heavy: 1, d: () => "倒れた味方を最大HPの30%で立ち上がらせる",
    use: (b, u, t) => { t.hp = Math.max(1, Math.round(t.max * 0.3)); for (const k in STATUSES) t[k] = false; t.stunNext = false; b.say(`${t.name} が立ち上がった!(HP${t.hp})`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); } },
  sweep:     { name: "大薙ぎ", cost: 3, val: 20, up: { val: 26 }, tgt: "none", d: v => `敵全体に${v}ダメージ、敵の行動をこのターンの最後に回す`,
    use: (b, u, t, v) => { for (const e of b.alive(b.foes(u))) { b.hit(u, e, v, false); if (e.hp > 0) e.suppressed = true; } } },
  brace:     { name: "溜め", cost: 1, up: { cost: 0 }, tgt: "none", pri: 1, d: () => "力を溜めて次のターンに備える。次のターン、このキャラの与ダメージ2倍",
    use: (b, u) => { addBuffNext(u, 2); b.say(`${u.name} は力を溜めた(次は×2)`, "skill"); b.fx({ k: "guard", id: u.id }); } },
  knife:     { name: "背刺し", cost: 1, val: 18, up: { val: 24 }, tgt: "enemy", d: v => `敵単体に${v}。対象が足止め・目眩み・よろめき中なら3倍`,
    use: (b, u, t, v) => { const op = t.suppressed || t.dazed || t.staggered; if (op) b.say(`${u.name} は隙を突いた`, "skill"); b.hit(u, t, op ? v * 3 : v, true); } },
  sabotage:  { name: "細工", cost: 2, up: { cost: 1 }, tgt: "enemy", pri: 1, d: () => "敵単体に細工する。このターン、その敵の攻撃は約1/3になり、行動は最後に回る",
    use: (b, u, t) => { t.staggered = true; t.dazed = true; t.suppressed = true; b.say(`${u.name} が ${t.name} に細工した`, "skill"); b.deb(t.id); } },
  swing:     { name: "大振り", cost: 3, val: 44, up: { val: 56 }, tgt: "enemy", d: v => `敵単体に${v}ダメージ、このターンその敵の攻撃は半減`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); if (t.hp > 0) t.staggered = true; } },
  quake:     { name: "地鳴らし", cost: 5, val: 32, up: { cost: 4 }, tgt: "none", heavy: 1, d: v => `大槌を叩きつける。敵全体に${v}ダメージ、行動を最後に回す`,
    use: (b, u, t, v) => { b.fx({ k: "shake" }); for (const e of b.alive(b.foes(u))) { b.hit(u, e, v, false); if (e.hp > 0) e.suppressed = true; } } },
  silent:    { name: "音無し", cost: 2, val: 30, up: { val: 40 }, tgt: "enemy", d: v => `敵単体に${v}。印が付いていなければ付ける(被ダメ+30%、2ターン)`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); if (t.hp > 0 && !(t.mark > 0)) { t.mark = 2; t.markV = 30; b.say(`${t.name} に印を付けた`); b.deb(t.id); } } },
  toxin:     { name: "毒針", cost: 2, val: 18, up: { val: 24 }, tgt: "enemy", d: v => `敵単体に毒。3ターンの間、ターン終了時に${v}ダメージ(装甲無視)`,
    use: (b, u, t, v) => { t.poison = 3; t.poisonV = v; t.poisonBy = u.name; b.say(`${t.name} に毒を刺した(3ターン)`, "skill"); b.deb(t.id); } },
  transfuse: { name: "血分け", cost: 1, val: 45, up: { val: 60 }, tgt: "other", d: v => `自分のHPを20失い、味方単体のHP+${v}`,
    use: (b, u, t, v) => { u.hp = Math.max(1, u.hp - 20); b.fx({ k: "hit", id: u.id, d: 20, hp: u.hp }); b.say(`${u.name} の血分け。${t.name} HP+${b.heal(t, v)}`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); },
    useful: (b, u, t) => u.hp > 40 && t.hp < t.max - 30 },
  order:     { name: "下知", cost: 2, up: { cost: 1 }, tgt: "other", d: () => "味方単体に命令。次のターン、その味方の与ダメージ2倍",
    use: (b, u, t) => { addBuffNext(t, 2); b.say(`${u.name} の下知。${t.name} 次は×2`, "skill"); b.fx({ k: "heal", id: t.id, hp: t.hp }); } },
  barrage:   { name: "狼煙", cost: 3, val: 90, up: { val: 115 }, tgt: "enemy", heavy: 1, d: v => `狼煙で投石機に合図する。次のターンの終わりに、対象へ${v}ダメージの投石(装甲無視)`,
    use: (b, u, t, v) => { t.shellIn = 2; t.shellV = v; t.shellBy = u.name; b.say(`${u.name} が狼煙を上げた(次ターン末)`, "skill"); b.deb(t.id); } },
  rally:     { name: "鬨の声", cost: 3, up: { cost: 2 }, tgt: "none", pri: 1, d: () => "このターン、味方全員の与ダメージ1.3倍",
    use: (b, u) => { for (const x of b.alive(b.friends(u))) addBuff(x, 1.3); b.say(`${u.name} の鬨の声!全員×1.3`, "skill"); } },
  apShot:    { name: "鎧通し", cost: 2, val: 32, up: { val: 42 }, tgt: "enemy", d: v => `敵単体に${v}ダメージ。護衛のかばいと装甲を無視`,
    use: (b, u, t, v) => { b.hit(u, t, v, false, false, false, { noArmor: true }); } },
  entry:     { name: "斬り込み", cost: 2, val: 15, up: { cost: 1 }, tgt: "enemy", pri: 1, d: v => `敵単体に${v}、このターンその敵の攻撃を約1/3にし、印を付ける(被ダメ+25%、2ターン)`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); if (t.hp > 0) { t.staggered = true; t.dazed = true; t.mark = 2; t.markV = Math.max(t.markV || 0, 25); b.deb(t.id); } } },
  // ---- v2.2 追加(各ロールの汎用スキルを20個ずつに)。軸: 出血・印・守りと反撃・溜めと大技・先手・消耗品 ----
  // アタッカー
  gouge:     { name: "傷えぐり", cost: 2, val: 20, up: { val: 28 }, tgt: "enemy", d: v => `敵単体に${v}。出血中なら、残りの出血ダメージをすべて今与える`,
    use: (b, u, t, v) => { const rest = t.lacer > 0 ? t.lacer * (t.lacerV || 0) : 0; b.hit(u, t, v, true); if (rest && t.hp > 0) { t.lacer = 0; b.say("傷口をえぐった", "skill"); b.hit(u, t, rest, false, false, false, { noArmor: true }); } } },
  chainSickle:{ name: "鎖鎌", cost: 3, val: 10, up: { val: 14 }, tgt: "none", d: v => `敵全体に${v}、出血させる(2ターン)`,
    use: (b, u, t, v) => { for (const e of b.alive(b.foes(u))) { b.hit(u, e, v, false); bleedE(b, e, 2, 6); } } },
  huntEnd:   { name: "狩り納め", cost: 3, val: 24, up: { val: 32 }, tgt: "none", d: v => `印の付いた敵全員に${v}`,
    useful: b => b.alive(b.enemies).some(e => e.mark > 0),
    use: (b, u, t, v) => { const es = b.alive(b.foes(u)).filter(e => e.mark > 0); if (!es.length) { b.say("印の付いた敵がいない", "miss"); return; } for (const e of es) b.hit(u, e, v, true); } },
  desperate: { name: "捨て鉢", cost: 0, val: 16, up: { val: 20 }, tgt: "enemy", d: v => `動いた時点で残っているAPをすべて使い、1APにつき${v}ダメージ`,
    use: (b, u, t, v) => { const n = b.ap; if (!n) { b.say(`${u.name} は捨て鉢になったが、APがない`, "miss"); return; } b.ap = 0; b.say(`AP${n}をすべて注ぎ込んだ`, "skill"); b.hit(u, t, n * v, true); } },
  vanguard:  { name: "先駆け", cost: 2, val: 18, up: { val: 24 }, tgt: "enemy", pri: 1, d: v => `先に動く。このターンでまだ味方が誰も動いていなければ${v * 2}(そうでなければ${v})`,
    use: (b, u, t, v) => { const f = !b.allyActed; if (f) b.say("誰よりも先に斬り込んだ", "skill"); b.hit(u, t, f ? v * 2 : v, true); } },
  anything:  { name: "手当たり次第", cost: 2, val: 12, up: { val: 16 }, tgt: "enemy", d: v => `敵単体に「${v}+消耗品1つにつき6」(消耗品は減らない)`,
    use: (b, u, t, v) => { b.hit(u, t, v + 6 * b.items.length, true); } },
  goNoSen:   { name: "後の先", cost: 1, val: 200, up: { val: 250 }, tgt: "enemy", pri: -1, d: v => `最後に動く。このターンで自分が受けたダメージの${v / 100}倍を敵単体へ`,
    use: (b, u, t, v) => { const d = Math.round((u.tookTurn || 0) * v / 100); if (!d) { b.say(`${u.name} は待ったが、何も来なかった`, "miss"); return; } b.hit(u, t, d, true); } },
  frenzy:    { name: "乱れ斬り", cost: 3, val: 8, up: { val: 11 }, tgt: "none", d: v => `ランダムな敵に${v}×4回`,
    use: (b, u, t, v) => { for (let i = 0; i < 4; i++) { const es = b.alive(b.foes(u)); if (!es.length) break; b.hit(u, b.pick(es), v, true); } } },
  cleave:    { name: "一刀両断", cost: 7, val: 120, up: { val: 150 }, tgt: "enemy", heavy: 1, d: v => `敵単体に${v}、装甲無視。次のターン、このキャラは動けない`,
    use: (b, u, t, v) => { b.hit(u, t, v, true, false, false, { noArmor: true }); u.stunNext = true; b.say(`${u.name} は動けなくなった(次のターン)`, "warn"); } },
  // サポーター
  poisonCoat:{ name: "毒塗り", cost: 1, up: { cost: 0 }, tgt: "ally", pri: 1, d: () => "先に動く。このターン、味方単体の攻撃が当たった敵を出血させる(2ターン)",
    use: (b, u, t) => { t.coat = true; b.say(`${t.name} の刃に毒を塗った`, "skill"); } },
  alarmBell: { name: "早鐘", cost: 3, up: { cost: 2 }, tgt: "none", allyFirst: 1, d: () => "このターン、味方全員が敵より先に動く",
    use: b => b.say("早鐘が鳴った", "skill") },
  setAside:  { name: "取り置き", cost: 1, up: { cost: 0 }, tgt: "none", d: () => "このターン残ったAPを、次のターンへ上限を超えて持ち越す",
    use: b => { b.carryAll = true; b.say("残りのAPを取り置く", "skill"); } },
  compound:  { name: "調合", cost: 3, up: { cost: 2 }, tgt: "none", d: () => "薬草を1つ作る(物資の上限まで)",
    use: b => { if (b.items.length >= itemCap(b)) { b.say("物資がいっぱいで作れない", "miss"); return; } b.items.push("medkit"); b.say("薬草を1つ調合した", "heal"); } },
  ward:      { name: "加護", cost: 2, up: { cost: 1 }, tgt: "ally", pri: 1, d: () => "先に動く。このターン、味方単体が最初に受ける単体攻撃を無効にする",
    use: (b, u, t) => { t.parry = Math.max(t.parry || 0, 1); b.say(`${t.name} に加護を与えた`, "skill"); b.fx({ k: "guard", id: t.id }); } },
  prolong:   { name: "延命", cost: 3, val: 10, up: { cost: 2 }, tgt: "ally", d: () => "味方単体のHPを最大の半分まで戻す(半分以上なら+10)",
    use: (b, u, t, v) => { const g = t.hp < t.max / 2 ? Math.ceil(t.max / 2) - t.hp : v; b.say(`${t.name} のHP+${b.heal(t, g)}`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); } },
  holyWater: { name: "清めの水", cost: 3, val: 8, up: { cost: 2, val: 12 }, tgt: "none", d: v => `味方全員の出血・骨折を治し、HP+${v}`,
    use: (b, u, t, v) => { for (const x of b.alive(b.friends(u))) { x.bleed = x.fract = false; b.heal(x, v); b.fx({ k: "heal", id: x.id, hp: x.hp }); } b.say(`全員の傷を清めた(HP+${v})`, "heal"); } },
  bloodOath: { name: "血の誓い", cost: 1, up: { cost: 0 }, tgt: "ally", pri: 1, d: () => "先に動く。味方単体がHPを15失い、このターンと次のターンの与ダメ1.5倍",
    use: (b, u, t) => { t.hp = Math.max(1, t.hp - 15); b.fx({ k: "hit", id: t.id, d: 15, hp: t.hp }); addBuff(t, 1.5); addBuffNext(t, 1.5); b.say(`${t.name} は血で誓った(×1.5)`, "skill"); } },
  appraise:  { name: "見立て", cost: 2, up: { cost: 1 }, tgt: "enemy", d: () => "敵単体に印(+20%)。2ターンの間、その敵に攻撃を当てた味方はHP+4",
    use: (b, u, t) => { t.mark = Math.max(t.mark || 0, 2); t.markV = Math.max(t.markV || 0, 20); t.markHeal = 2; b.say(`${t.name} の急所を見立てた`, "skill"); } },
  miracle:   { name: "奇跡", cost: 8, up: { cost: 7 }, tgt: "none", heavy: 1, d: () => "味方全員のHPを全回復し、倒れた味方も立ち上がらせる。1戦闘に1回",
    useful: b => !b.stats.miracle && b.party.some(x => x.hp < x.max),
    use: b => { if (b.stats.miracle) { b.say("奇跡は二度は起きない", "miss"); return; } b.stats.miracle = 1;
      for (const x of b.party) { x.hp = x.max; for (const k in STATUSES) x[k] = false; b.fx({ k: "heal", id: x.id, hp: x.hp }); } b.say("奇跡が起きた。全員が立ち上がった", "heal"); } },
  // タンク
  endure:    { name: "耐え忍び", cost: 1, up: { cost: 0 }, tgt: "none", pri: 1, d: () => "ガードと同じ。このターン単体攻撃を受けるたび、次のターンの与ダメ+25%(3回まで)",
    use: (b, u) => { u.guard = true; u.endure = true; b.stats.guards++; b.say(`${u.name} は耐え忍ぶ構え`); b.fx({ k: "guard", id: u.id }); } },
  thornMail: { name: "棘鎧", cost: 2, up: { cost: 1 }, tgt: "none", pri: 1, d: () => "先に動く。このターン、自分を攻撃した敵を出血させる(2ターン)",
    use: (b, u) => { u.thorns = true; b.say(`${u.name} の鎧に棘が立った`); } },
  glare:     { name: "睨み", cost: 1, up: { cost: 0 }, tgt: "enemy", pri: 1, d: () => "先に動く。敵単体に印(+20%)。このターン、その敵の単体攻撃は自分に向く",
    use: (b, u, t) => { t.mark = Math.max(t.mark || 0, 2); t.markV = Math.max(t.markV || 0, 20); t.tauntTo = u; b.say(`${u.name} が ${t.name} を睨んだ`); } },
  niou:      { name: "仁王立ち", cost: 2, up: { cost: 1 }, tgt: "none", pri: 1, d: () => "先に動く。このターン被ダメ-40%。次のターン、自分の与ダメ2倍",
    use: (b, u) => { addCut(u, 0.4); addBuffNext(u, 2); b.say(`${u.name} は仁王立ちになった`); } },
  intercept: { name: "割り込み", cost: 2, up: { cost: 1 }, tgt: "none", pri: 1, d: () => "先に動く。このターン、味方への最初の単体攻撃を無効にする",
    use: (b, u) => { b.intercept = Math.max(b.intercept || 0, 1); b.interceptBy = u.name; b.say(`${u.name} は割り込む構え`); } },
  clench:    { name: "食いしばり", cost: 1, val: 20, up: { val: 30 }, tgt: "none", d: v => `自分のHP+${v}、出血・骨折を治す`,
    use: (b, u, t, v) => { u.bleed = u.fract = false; b.say(`${u.name} のHP+${b.heal(u, v)}`, "heal"); b.fx({ k: "heal", id: u.id, hp: u.hp }); } },
  crush:     { name: "圧し潰し", cost: 3, val: 20, up: { val: 26 }, tgt: "enemy", d: v => `敵単体に「自分の最大HPの${v}%」ダメージ`,
    use: (b, u, t, v) => { b.hit(u, t, Math.round(u.max * v / 100), true); } },
  sacrifice: { name: "捨て石", cost: 2, val: 15, up: { val: 22 }, tgt: "none", d: v => `自分のHPを30失い、ほかの味方全員のHP+${v}`,
    use: (b, u, t, v) => { u.hp = Math.max(1, u.hp - 30); b.fx({ k: "hit", id: u.id, d: 30, hp: u.hp }); for (const x of b.alive(b.friends(u))) if (x !== u) { b.heal(x, v); b.fx({ k: "heal", id: x.id, hp: x.hp }); } b.say(`${u.name} が身を削った(ほかの全員HP+${v})`, "heal"); } },
  steadfast: { name: "不動", cost: 2, up: { cost: 1 }, tgt: "none", pri: 1, d: () => "先に動く。このターン、味方全員が出血・骨折を受けず、被ダメ-15%",
    use: (b, u) => { b.steadfast = true; for (const x of b.alive(b.friends(u))) addCut(x, 0.15); b.say(`${u.name} が踏みとどまらせた`); } },
  bastion:   { name: "城壁", cost: 6, up: { cost: 5 }, tgt: "none", pri: 1, heavy: 1, d: () => "先に動く。2ターンの間、味方全員への攻撃(全体攻撃も)をすべて自分が受け、被ダメ-60%",
    use: (b, u) => { u.bastion = 2; b.say(`${u.name} が城壁になった`, "skill"); b.fx({ k: "guard", id: u.id }); } },
  // リコン
  bloodScent:{ name: "血の匂い", cost: 1, up: { cost: 0 }, tgt: "none", d: () => "出血・毒の敵全員に印(+25%、2ターン)",
    useful: b => b.alive(b.enemies).some(e => e.lacer > 0 || e.poison > 0),
    use: b => { const es = b.alive(b.enemies).filter(e => e.lacer > 0 || e.poison > 0); for (const e of es) { e.mark = Math.max(e.mark || 0, 2); e.markV = Math.max(e.markV || 0, 25); } b.say(es.length ? `血の匂いを辿った(${es.length}体に印)` : "血の匂いはしない", es.length ? "skill" : "miss"); } },
  eyeAll:    { name: "目付け", cost: 3, up: { cost: 2 }, tgt: "none", d: () => "敵全体に印(+15%、2ターン)",
    use: b => { for (const e of b.alive(b.enemies)) { e.mark = Math.max(e.mark || 0, 2); e.markV = Math.max(e.markV || 0, 15); } b.say("敵全員に目を付けた", "skill"); } },
  initiative:{ name: "機先", cost: 2, up: { cost: 1 }, tgt: "enemy", allyFirst: 1, d: () => "このターン、味方全員が敵より先に動き、敵単体の行動を最後に回す",
    use: (b, u, t) => { t.suppressed = true; b.say(`${t.name} の機先を制した`, "skill"); } },
  stakeout:  { name: "張り込み", cost: 0, val: 2, up: { val: 3 }, tgt: "none", d: v => `このキャラは何もしない。次のターンのAP+${v}、敵の動きが見える`,
    use: (b, u, t, v) => { b.apNext = (b.apNext || 0) + v; b.scoutLeft = Math.max(b.scoutLeft || 0, 1); b.say(`${u.name} は息を潜めた(次AP+${v})`); } },
  pilfer:    { name: "抜き取り", cost: 2, val: 10, up: { val: 14 }, tgt: "enemy", d: v => `敵単体に${v}。半々で消耗品を1つ奪う`,
    use: (b, u, t, v) => { b.hit(u, t, v, true); if (b.rand() < 0.5 && b.items.length < itemCap(b)) { const k = b.pick(Object.keys(ITEMS)); b.items.push(k); b.say(`${ITEMS[k].name}を抜き取った`, "skill"); } } },
  bewilder:  { name: "惑わし", cost: 2, up: { cost: 1 }, tgt: "none", pri: 1, d: () => "先に動く。2ターンの間、敵の単体攻撃が20%で外れる",
    use: b => { b.confuse = Math.max(b.confuse || 0, 2); b.say("敵の目を惑わせた", "skill"); } },
  poisonMist:{ name: "毒霧", cost: 3, val: 8, up: { val: 11 }, tgt: "none", d: v => `敵全体に毒(3ターン、${v}ずつ・装甲無視)`,
    use: (b, u, t, v) => { for (const e of b.alive(b.enemies)) { e.poison = Math.max(e.poison || 0, 3); e.poisonV = Math.max(e.poisonV || 0, v); e.poisonBy = u.name; } b.say("毒の霧が広がった", "skill"); } },
  snare:     { name: "吊り罠", cost: 2, val: 20, up: { val: 28 }, tgt: "none", d: v => `次に動いた敵2体に${v}ずつ(ターンをまたいで残る)`,
    use: (b, u, t, v) => { b.trapN = 2; b.trapV = v; b.say("吊り罠を二つ仕掛けた"); } },
  binding:   { name: "金縛り", cost: 7, up: { cost: 6 }, tgt: "none", heavy: 1, d: () => "次のターン、敵は誰も動けない(ボスは動けるが、行動が最後に回り威力半減)",
    use: b => { b.freezeNext = true; b.say("見えない糸が敵を縛った", "skill"); } },
  forestall: { name: "出鼻挫き", cost: 2, val: 16, up: { val: 22 }, tgt: "enemy", pri: 1, d: v => `先に動く。敵単体に${v}。その敵がこのターンに攻撃するつもりなら${v * 2}、行動を最後に回す`,
    use: (b, u, t, v) => { const atk = b.intents.some(a => a.actor === t && ((a.target && a.target.side === "ally") || (a.targets && a.targets.length))); b.hit(u, t, atk ? v * 2 : v, true); if (t.hp > 0) t.suppressed = true; } },
};

// ---- キャラ固有の特性(解放キャラが持つ)。self.* はそのキャラ自身にだけ効く: dmgOut/dmgIn(倍率) / dodge(回避) / afterHit
// mod.* / on.* はレリックと同じ(生きている間だけ効く)。第4/第3引数がそのキャラ
const TRAITS = {
  deadeye:    { name: "狩りの目", desc: "印の付いた敵への通常攻撃が1.5倍", self: { dmgOut: (v, b, u, c) => c.basic && c.target.mark > 0 ? v * 1.5 : v } },
  triage:     { name: "看病", desc: "ターン終了時、HPが最も低い味方のHP+6", on: { turnEnd: (b, c, u) => { const al = b.alive(b.party).filter(x => x.hp < x.max); if (!al.length) return; const t = al.sort((a, z) => a.hp / a.max - z.hp / z.max)[0]; const h = b.heal(t, 6); if (h > 0) { b.say(`${u.name} の処置: ${t.name} のHP+${h}`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); } } } },
  juggernaut: { name: "重装", desc: "受けるダメージ-15%", self: { dmgIn: v => v * 0.85 } },
  ghost:      { name: "身軽", desc: "敵の単体攻撃を25%でかわす", self: { dodge: (v, b, u, c) => c.single && b.rand() < 0.25 } },
  berserk:    { name: "捨て身", desc: "HPが半分以下のとき与ダメージ1.35倍", self: { dmgOut: (v, b, u) => u.hp <= u.max / 2 ? v * 1.35 : v } },
  perch:      { name: "止まり木", desc: "単体攻撃で受けるダメージ-30%", self: { dmgIn: (v, b, u, c) => c.single ? v * 0.7 : v } },
  vampire:    { name: "吸血", desc: "与えたダメージの35%だけ自分を回復", self: { afterHit: (b, u, t, d) => { const h = b.heal(u, Math.floor(d * 0.35)); if (h > 0) { b.say(`${u.name} のHP+${h}(吸血)`, "heal"); b.fx({ k: "heal", id: u.id, hp: u.hp }); } } } },
  command:    { name: "采配", desc: "戦闘の1ターン目、AP+3", mod: { turnAp: (v, b, c) => c.turn === 1 ? v + 3 : v } },
  laststand:  { name: "しぶとさ", desc: "1戦闘に1回、倒れるダメージを受けてもHP1で踏みとどまる", self: { lethal: true } },
  plated:     { name: "重ね鎧", desc: "受けるダメージ-15%", self: { dmgIn: v => v * 0.85 } },
};

// ---- ロールごとの汎用スキル(セッション中に覚える候補)。各キャラは「自分のスキル + 自分のロールの候補」から覚える ----
const ROLE_POOL = {
  assault: ["shot", "headshot", "burst", "scatter", "double", "launcher", "ricochet", "focus", "lacerate", "markShot", "pinDown", "gouge", "chainSickle", "huntEnd", "desperate", "vanguard", "anything", "goNoSen", "frenzy", "cleave"],
  support: ["aid", "cure", "stim", "ammo", "stimAtk", "bandage", "vestAll", "adrenaline", "drone", "morphine", "poisonCoat", "alarmBell", "setAside", "compound", "ward", "prolong", "holyWater", "bloodOath", "appraise", "miracle"],
  tank:    ["cover", "shield", "counter", "taunt", "bash", "fortify", "vengeance", "shieldBash", "formation", "parry", "endure", "thornMail", "glare", "niou", "intercept", "clench", "crush", "sacrifice", "steadfast", "bastion"],
  recon:   ["mark", "scout", "suppress", "smoke", "flash", "trap", "disrupt", "analyze", "decoy", "spotter", "bloodScent", "eyeAll", "initiative", "stakeout", "pilfer", "bewilder", "poisonMist", "snare", "binding", "forestall"],
};

// ---- ターン終了時の題材側の処理(core の endTurn から呼ぶ): 持続治療・毒・味方の砲撃 ----
function TURN_END(b) {
  if (b.confuse > 0) b.confuse--;
  for (const e of b.enemies) if (e.markHeal > 0) e.markHeal--;
  for (const u of b.party) if (u.bastion > 0) u.bastion--;
  for (const u of b.party) if (u.spotted > 0) u.spotted--;
  for (const u of b.alive(b.party)) if (u.regen > 0) { u.regen--; const h = b.heal(u, u.regenV); if (h > 0) { b.say(`${u.name} のHP+${h}(膏薬)`, "heal"); b.fx({ k: "heal", id: u.id, hp: u.hp }); } }
  for (const e of b.alive(b.enemies)) {
    const dm = b.has("anticoag") ? 1.5 : 1;
    if (e.lacer > 0) { e.lacer--; b.hit({ name: "出血", side: "ally", id: "lacer" }, e, Math.round(e.lacerV * dm) + (b.has("bloodCloth") ? 4 : 0) + ((b.vest && b.vest.bleed) || 0), false, false, false, { noArmor: true }); if (b.has("openWound")) e.lacerV += 2; if (e.hp <= 0) continue; }
    if (e.poison > 0) { e.poison--; b.hit({ name: "毒", side: "ally", id: "poison" }, e, Math.round(e.poisonV * dm), false, false, false, { noArmor: true }); }
    if (e.shellIn > 0 && e.hp > 0) { e.shellIn--; if (e.shellIn === 0) { b.say(`${e.shellBy} の狼煙に、石が降った!`, "skill"); b.fx({ k: "shake" }); b.hit({ name: "投石", side: "ally", id: "shell" }, e, e.shellV, false, false, false, { noArmor: true }); } }
  }
}

// ---- 消耗品(戦闘中はキャラの行動として0APで使う) ----
// 消耗品: 行動とは別枠で、作戦を立てている間にその場で使う(1ターンに1個まで)。auto(b) はボット用(使うなら対象 or true)
const lowAlly = b => b.alive(b.party).sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
const ITEMS = {
  tq:      { name: "止血帯", price: 35, tgt: "ally", desc: "出血を治し、HP+8", useful: (b, t) => t.bleed,
    use: (b, u, t) => { t.bleed = false; b.say(`${t.name} の出血が止まった(HP+${b.heal(t, 8, true)})`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); },
    auto: b => b.alive(b.party).find(x => x.bleed) },
  splint:  { name: "添え木", price: 35, tgt: "ally", desc: "骨折を治し、HP+8", useful: (b, t) => t.fract,
    use: (b, u, t) => { t.fract = false; b.say(`${t.name} の骨折を固定した(HP+${b.heal(t, 8, true)})`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); },
    auto: b => b.alive(b.party).find(x => x.fract) },
  medkit:  { name: "薬草", price: 50, tgt: "ally", desc: "HP+30", useful: (b, t) => t.hp < t.max - 20,
    use: (b, u, t) => { b.say(`${t.name} のHP+${b.heal(t, 30, true)}`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); },
    auto: b => { const t = lowAlly(b); return t && t.hp < t.max * 0.4 ? t : null; } },
  bigkit:  { name: "秘薬", price: 85, tgt: "ally", desc: "HP+60、出血・骨折も治す",
    use: (b, u, t) => { t.bleed = t.fract = false; b.say(`${t.name} のHP+${b.heal(t, 60, true)}`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); },
    auto: b => { const t = lowAlly(b); return t && t.hp < t.max * 0.3 ? t : null; } },
  grenade: { name: "火壺", price: 55, tgt: "none", desc: "敵全体に25ダメージ(その場で)",
    use: (b, u) => { b.fx({ k: "shake" }); for (const e of b.alive(b.enemies)) b.hit(u, e, 25, false); },
    auto: b => b.alive(b.enemies).length >= 3 || b.alive(b.enemies).some(e => e.hp <= 25 && b.alive(b.enemies).length >= 2) },
  stun:    { name: "眩み玉", price: 50, tgt: "enemy", desc: "敵単体の行動をこのターンの最後に回し、攻撃を30%弱める",
    use: (b, u, t) => { t.suppressed = true; t.dazed = true; b.say(`${t.name} は目が眩んだ`, "skill"); b.deb(t.id); },
    auto: b => b.intents.find(a => a.actor.hp > 0 && ACTIONS[a.kind] && ACTIONS[a.kind].show && ACTIONS[a.kind].show(b, a).warn >= 2) ? b.intents.find(a => a.actor.hp > 0 && ACTIONS[a.kind].show(b, a).warn >= 2).actor : null },
  vestIt:  { name: "戸板", price: 45, tgt: "ally", desc: "味方単体、このターンの被ダメージ-50%",
    use: (b, u, t) => { addCut(t, 0.5); b.say(`${t.name} が戸板を構えた`, "skill"); b.fx({ k: "guard", id: t.id }); },
    auto: b => { const t = b.alive(b.party).find(x => b.threatened(x) && x.hp < x.max * 0.35 && !x.guard); return t || null; } },
  stimIt:  { name: "黒蜜酒", price: 60, tgt: "none", desc: "AP+3(最大値まで)",
    use: (b) => { const g = Math.min(3, b.apMax() - b.ap); b.ap += g; b.say(`AP+${g}`, "skill"); },
    auto: b => b.ap <= b.apMax() - 4 && b.ap >= 2 },
  smokeIt: { name: "灰袋", price: 60, tgt: "none", desc: "このターン、敵の攻撃が50%で外れる",
    use: (b) => { b.smoke = true; b.smokeP = Math.max(b.smokeP || 0, 0.5); b.say("灰が舞った", "skill"); },
    auto: b => !b.smoke && b.intents.filter(a => a.actor.hp > 0 && a.target && a.target.side === "ally").length >= 3 },
  apRound: { name: "研ぎ石", price: 50, tgt: "ally", desc: "味方単体、このターンの与ダメージ1.4倍",
    use: (b, u, t) => { addBuff(t, 1.4); b.say(`${t.name} が刃を研いだ(×1.4)`, "skill"); },
    auto: b => { const e = b.alive(b.enemies).find(x => x.boss); return e ? b.alive(b.party).sort((x, y) => y.atk - x.atk)[0] : null; } },
  // ---- v2.4 で追加 ----
  poisonVial:{ name: "毒の小瓶", price: 45, tgt: "enemy", desc: "敵単体を出血させる(3ターン、8ずつ)",
    use: (b, u, t) => { bleedE(b, t, 3, Math.round(8 * itemPow(b))); b.deb(t.id); },
    auto: b => { const es = b.alive(b.enemies).filter(e => !(e.lacer > 0)).sort((x, y) => y.hp - x.hp); return es[0] && es[0].hp >= 60 ? es[0] : null; } },
  bengara:   { name: "紅殻", price: 60, tgt: "none", desc: "敵全員に印(被ダメ+20%、2ターン)",
    use: b => { for (const e of b.alive(b.enemies)) { e.mark = Math.max(e.mark || 0, 2); e.markV = Math.max(e.markV || 0, 20); } b.say("紅殻を撒いた(敵全員に印)", "skill"); },
    auto: b => b.alive(b.enemies).length >= 3 || b.alive(b.enemies).some(e => e.boss && !(e.mark > 0)) },
  thornBundle:{ name: "荊の束", price: 45, tgt: "ally", desc: "このターン、味方単体が単体攻撃を受けるたび、攻撃者に15ダメージ",
    use: (b, u, t) => { t.thornIt = Math.round(15 * itemPow(b)); b.say(`${t.name} が荊を巻いた`, "skill"); b.fx({ k: "guard", id: t.id }); },
    auto: b => { const ts = b.alive(b.party).filter(x => b.threatened(x) && x.hp > x.max * 0.5); return ts.length && b.intents.filter(a => a.actor.hp > 0 && a.target && a.target.side === "ally").length >= 2 ? ts.sort((x, y) => y.hp - x.hp)[0] : null; } },
  agedWine:  { name: "寝かせ酒", price: 55, tgt: "none", desc: "次のターンのAP+5(上限を超えて増える)",
    use: b => { b.bank = (b.bank || 0) + 5; b.say("寝かせ酒を開けた(次のターンAP+5)", "skill"); },
    auto: b => b.ap >= b.apMax() - 2 && !b.bank },
  whistle:   { name: "呼子笛", price: 50, tgt: "none", desc: "このターン、味方全員が敵より先に動く",
    use: b => { b.whistleT = b.turn; b.say("呼子笛が鳴った", "skill"); },
    auto: b => b.whistleT !== b.turn && b.intents.some(a => a.actor.hp > 0 && ACTIONS[a.kind] && ACTIONS[a.kind].show && ACTIONS[a.kind].show(b, a).warn >= 2) },
  salts:     { name: "気付けの塩", price: 80, tgt: "down", desc: "倒れた味方を、最大HPの30%で起こす",
    use: (b, u, t) => { t.hp = Math.min(t.max, Math.max(1, Math.round(t.max * 0.3 * itemPow(b)))); b.say(`${t.name} が目を覚ました(HP${t.hp})`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); },
    auto: b => b.party.find(x => x.hp <= 0) || null },
};
// 消耗品の効き目(銀の匙で1.5倍)。回復は healAmt、直接ダメージは dmgOut で別に効く
const itemPow = b => b.has && b.has("silverSpoon") ? 1.5 : 1;
// ボット用: 1ターンに1個、条件に合う消耗品を使う
function autoItem(b) {
  if (!b.canUseItem || !b.canUseItem() || !b.items.length) return;
  for (const k of [...new Set(b.items)]) { const it = ITEMS[k]; if (!it.auto) continue; const t = it.auto(b); if (!t) continue;
    if (b.useItemNow(k, t === true ? null : t)) return; }
}
const ITEM_MAX = 5;
const itemCap = o => ITEM_MAX + (o && o.has && o.has("leatherBag") ? 1 : 0) + (o && o.vest && o.vest.itemCapV ? 1 : 0); // 革の鞄・遺物
const FLEE_PENALTY = 30; // 逃げられた敵1体あたりの報酬減(銀片)

// ---- レリック ----
// mod.名前(v, b, ctx) で値を書き換える: apMax / apRegen / turnAp / guardRate / guardAp / basicAtk / healCapBonus
// on.名前(b, ctx) で出来事に反応する: afterPlan / priority(値を返すと優先度を上書き) / resistStatus(trueで防ぐ) / enemyDown
// mod/on を持たないものは連戦側(roguelike.js)が has() で見る
const RELICS = {
  rig:      { name: "背嚢", desc: "AP最大値+3。戦闘の終わりに余ったAPの半分を次の戦闘に持ち越す", mod: { apMax: v => v + 3 } },
  energy:   { name: "蜜の小瓶", desc: "戦闘の1ターン目、AP+3", mod: { turnAp: (v, b, c) => c.turn === 1 ? v + 3 : v } },
  hooch:     { name: "濁り酒", desc: "毎ターンのAP回復+1、ただしAP最大値-3", mod: { apMax: v => v - 3, apRegen: v => v + 1 } },
  headset:  { name: "鈴", desc: "敵の渾身の一撃が事前に分かる" },
  plate:    { name: "鉄の胸当て", desc: "ガード時の被ダメージ 50%→35%", mod: { guardRate: () => 0.35 } },
  mag:      { name: "予備の弦", desc: "狙われた攻撃をガードしたときのAP獲得 +1→+2", mod: { guardAp: () => 2 } },
  laser:    { name: "白墨", desc: "戦闘開始時、ランダムな敵1体に印(被ダメ+30%、2ターン)",
    on: { afterPlan: b => { if (b.turn !== 1) return; const e = b.pick(b.alive(b.enemies)); e.mark = 2; e.markV = 30; b.say(`白墨: ${e.name} に印`, "skill"); } } },
  pouch:    { name: "お守り袋", desc: "出血・骨折を50%の確率で防ぐ",
    on: { resistStatus: (b, v) => { if (b.rand() < 0.5) { b.say(`${v.name} はお守り袋で持ちこたえた`, "heal"); return true; } } } },
  belt:     { name: "刃の油", desc: "通常攻撃のダメージ+6", mod: { basicAtk: v => v + 6 } },
  dogtag:   { name: "結び縄", desc: "敵を倒すたびAP+2",
    on: { enemyDown: b => { const g = Math.min(2, b.apMax() - b.ap); if (g > 0) { b.ap += g; b.say(`結び縄: AP+${g}`, "skill"); } } } },
  holo:     { name: "軽い鞘", desc: "味方の通常攻撃が【先制】になる", on: { priority: (b, a) => a.actor.side === "ally" && a.kind === "attack" ? 1 : undefined } },
  radio:    { name: "火口箱", desc: "戦闘勝利後の回復 15%→30%" },
  wallet:   { name: "行商人の割符", desc: "行商人の価格が25%安くなる" },
  painkill: { name: "眠り草", desc: "スキル回復で、戦闘開始時のHP+20まで回復できる", mod: { healCapBonus: v => v + 20 } },
  armor:    { name: "重い鎖帷子", desc: "全員の最大HP+25、ただし速度-2" },
  // ---- 実績で解放されるレリック ----
  goggles:  { name: "遠眼鏡", desc: "戦闘開始時に遠見(2ターンの間、敵の行動がすべて見える)",
    on: { afterPlan: b => { if (b.turn !== 1) return; b.scoutLeft = Math.max(b.scoutLeft || 0, 2); b.reveal = true; b.say("遠眼鏡: 敵の動きを読んだ", "skill"); } } },
  adrenal:  { name: "獣の血", desc: "HPが半分以下の味方の与ダメージ1.25倍", mod: { dmgOut: (v, b, c) => c.src.hp > 0 && c.src.max && c.src.hp <= c.src.max / 2 ? v * 1.25 : v } },
  ceramic:  { name: "鎧下", desc: "味方が受けるダメージ-10%", mod: { dmgIn: v => v * 0.9 } },
  flare:    { name: "投げ松明", desc: "1ターン目、敵全員の行動を最後に回す",
    on: { afterPlan: b => { if (b.turn !== 1) return; for (const e of b.alive(b.enemies)) e.suppressed = true; b.say("投げ松明: 敵が足を止めた", "skill"); } } },
  lootbag:  { name: "麻袋", desc: "戦闘で得る銀片+30%" },
  manual:   { name: "誰かの手記", desc: "スキルを覚えるときの候補が4つになる" },
  surgeon:  { name: "施療院の鍵", desc: "層を越えたとき、全員のHPが全回復する(上位難易度の報酬)" },
  // ---- v1.7 で追加(大半は最初から出る) ----
  // よく出る
  medkitR:   { name: "薬籠", desc: "戦闘開始時、HPが最も低い味方のHP+10",
    on: { afterPlan: b => { if (b.turn !== 1) return; const t = b.alive(b.party).sort((x, y) => x.hp / x.max - y.hp / y.max)[0]; if (t && t.hp < t.max) { const h = b.heal(t, 10, true); if (h) { b.say(`薬籠: ${t.name} のHP+${h}`, "heal"); b.fx({ k: "heal", id: t.id, hp: t.hp }); } } } } },
  tracer:    { name: "赤い紐", desc: "印の付いた敵への与ダメージ+10%", mod: { dmgOut: (v, b, c) => c.victim.mark > 0 ? v * 1.1 : v } },
  barbed:    { name: "棘の盾", desc: "ガード中に単体攻撃を受けると、攻撃してきた敵に8ダメージ",
    on: { guardedHit: (b, c) => { b.say("棘の盾!", "skill"); b.hit({ name: "棘の盾", side: "ally", id: "barbed" }, c.src, b.mod("counterDmg", 8), false); } } },
  canteen:   { name: "水筒", desc: "戦闘勝利後の回復+5%" },
  coins:     { name: "小銭入れ", desc: "戦闘で得る銀片+15" },
  bandRoll:  { name: "包帯の束", desc: "スキルによる回復量+5", mod: { healAmt: (v, b, c) => c.fromItem ? v : v + 5 } },
  helmet:    { name: "兜", desc: "1ターン目、味方全員の被ダメージ-30%",
    on: { afterPlan: b => { if (b.turn !== 1) return; for (const u of b.alive(b.party)) addCut(u, 0.3); } } },
  ration:    { name: "干し肉", desc: "安息地での回復+15%" },
  compass:   { name: "古い地図", desc: "行き先の候補が1つ増える(4つ)" },
  binocular: { name: "小さな鏡", desc: "敵の射手の狙いを、半分のダメージで外せる", mod: { breakAt: v => Math.ceil(v / 2) } },
  patch:     { name: "蜜蝋", desc: "出血のダメージを5→2に減らす" },
  sknife:    { name: "骨のナイフ", desc: "通常攻撃で敵を倒すと、その味方のHP+8",
    on: { enemyDown: (b, c) => { if (c && c.basic && c.src && c.src.side === "ally" && c.src.hp > 0 && c.src.max) { const h = b.heal(c.src, 8, true); if (h) { b.say(`骨のナイフ: ${c.src.name} のHP+${h}`, "heal"); b.fx({ k: "heal", id: c.src.id, hp: c.src.hp }); } } } } },
  relay:     { name: "小盾", desc: "各ターン最初のガードでAP+1",
    on: { afterGuard: (b, u) => { if (b.relayT === b.turn) return; b.relayT = b.turn; if (b.ap < b.apMax()) { b.ap++; b.say("小盾: AP+1", "skill"); } } } },
  luckcoin:  { name: "穴あき銭", desc: "敵の攻撃が5%の確率で外れる", mod: { enemyMiss: v => v + 0.05 } },
  // ときどき出る
  anticoag:  { name: "蛇の牙", desc: "敵の出血・毒の継続ダメージ+50%" },
  hunter:    { name: "獲物帳", desc: "印の付いた敵を倒すと、次のターンのAP+2",
    on: { enemyDown: (b, c) => { if (c && c.victim && c.victim.mark > 0) { b.apNext = (b.apNext || 0) + 2; b.say("獲物帳: 次のターンのAP+2", "skill"); } } } },
  ram:       { name: "鉄の縁", desc: "タンクの与ダメージ+30%", mod: { dmgOut: (v, b, c) => c.src.cls === "tank" ? v * 1.3 : v } },
  scope2:    { name: "業物", desc: "アタッカーの単体スキルの与ダメージ+20%", mod: { dmgOut: (v, b, c) => c.src.cls === "assault" && c.single && !c.basic ? v * 1.2 : v } },
  medbag:    { name: "薬師の鞄", desc: "サポーターが生きている間、回復量+25%", mod: { healAmt: (v, b, c) => !c.fromItem && b.alive(b.party).some(u => u.cls === "support") ? v * 1.25 : v } },
  spotDrone: { name: "伝書鳩", desc: "リコンがスキルを使うと、次のターンのAP+1",
    on: { afterSkill: (b, c) => { if (c.u.cls === "recon") { b.apNext = (b.apNext || 0) + 1; } } } },
  riposte:   { name: "返しの型", desc: "ガードした味方は、次のターン与ダメージ1.3倍", on: { afterGuard: (b, u) => { addBuffNext(u, 1.3); } } },
  thrift:    { name: "数珠", desc: "ターン終了時にAPが4以上残っていれば、味方全員のHP+4",
    on: { turnEnd: b => { if (b.ap < 4) return; for (const u of b.alive(b.party)) { const h = b.heal(u, 4, true); if (h) b.fx({ k: "heal", id: u.id, hp: u.hp }); } b.say("数珠: 全員のHP+4", "heal"); } } },
  executioner:{ name: "首斬り斧", desc: "HP30%以下の敵への与ダメージ+30%", mod: { dmgOut: (v, b, c) => c.victim.hp <= c.victim.max * 0.3 ? v * 1.3 : v } },
  demo:      { name: "油樽", desc: "全体攻撃の与ダメージ+20%", mod: { dmgOut: (v, b, c) => !c.single && c.src.side === "ally" && c.src.max ? v * 1.2 : v } },
  fieldManual:{ name: "担架", desc: "戦闘中に倒れた味方が、戦闘後にHP1ではなく最大HPの25%で復帰する" },
  bug:       { name: "壁の耳", desc: "戦闘開始時、1ターンの間だけ敵の行動がすべて見える",
    on: { afterPlan: b => { if (b.turn === 1) b.reveal = true; } } },
  // まれに出る
  deadshot:  { name: "錐", desc: "味方の通常攻撃が装甲を無視する", mod: { basicNoArmor: () => true } },
  autoload:  { name: "砂時計", desc: "スキルを使うたび、25%の確率で使ったAPの半分が戻る",
    on: { afterSkill: (b, c) => { if (c.s.cost >= 2 && b.rand() < 0.25) { const g = Math.min(Math.floor(c.s.cost / 2), b.apMax() - b.ap); if (g > 0) { b.ap += g; b.say(`砂時計: AP+${g}`, "skill"); } } } } },
  linkRadio: { name: "合図の笛", desc: "同じターンに同じ敵を2回目以降に攻撃すると、与ダメージ+25%",
    mod: { dmgOut: (v, b, c) => { const hit = c.victim.hitT === b.turn; c.victim.hitT = b.turn; return hit ? v * 1.25 : v; } } },
  phoenix:   { name: "灰の羽根", desc: "1戦闘に1回、味方が倒れたときHP30%で立ち上がる",
    on: { allyDown: (b, u) => { if (b.stats.phoenix) return; b.stats.phoenix = 1; u.hp = Math.max(1, Math.round(u.max * 0.3)); b.say(`灰の羽根: ${u.name} が立ち上がった(HP${u.hp})`, "heal"); b.fx({ k: "heal", id: u.id, hp: u.hp }); } } },
  kevlar:    { name: "厚い外套", desc: "全員の最大HP+15" },
  warmap:    { name: "書き付け", desc: "ボス戦の開始時、ボスのHP-15%",
    on: { afterPlan: b => { if (b.turn !== 1) return; for (const e of b.alive(b.enemies)) if (e.boss) { e.hp = Math.round(e.hp * 0.85); b.say(`書き付け: ${e.name} のHP-15%`, "skill"); b.fx({ k: "hit", id: e.id, d: 0, hp: e.hp }); } } } },
  // ボス撃破の報酬(3つから選ぶ)。強い代わりに欠点がある
  handload:  { name: "なまくら", desc: "毎ターンのAP回復+1、ただし通常攻撃のダメージ-6", mod: { apRegen: v => v + 1, basicAtk: v => v - 6 } },
  combatDrug:{ name: "黒い丸薬", desc: "味方の与ダメージ+20%、ただし戦闘勝利後の回復がなくなる", mod: { dmgOut: (v, b, c) => c.src.side === "ally" && c.src.max ? v * 1.2 : v } },
  hmgMount:  { name: "長柄", desc: "全体攻撃の与ダメージ+40%、ただし単体攻撃は-15%", mod: { dmgOut: (v, b, c) => !(c.src.side === "ally" && c.src.max) ? v : c.single ? v * 0.85 : v * 1.4 } },
  serum:     { name: "鈍い血", desc: "出血・骨折を受けない、ただし回復量-25%",
    on: { resistStatus: () => true }, mod: { healAmt: (v, b, c) => c.fromItem ? v : v * 0.75 } },
  blackbox:  { name: "黒い写本", desc: "スキルを覚えるたび、ランダムなスキル1つも強化される、ただしAP最大値-1", mod: { apMax: v => v - 1 } },
  contract:  { name: "血判状", desc: "戦闘で得る銀片2倍、ただし行商人の価格+50%" },
  // ---- v2.3 で追加(40個) ----
  // よく出る
  rustBlade:  { name: "錆びた刃", desc: "通常攻撃が当たった敵を出血させる(1ターン、7ダメージ)",
    on: { afterHit: (b, c) => { if (c.basic && c.src.side === "ally" && c.src.max && c.victim.side === "enemy" && c.victim.hp > 0) bleedE(b, c.victim, 1, 7); } } },
  bloodBowl:  { name: "瀉血の器", desc: "出血している敵が倒れると、味方全員のHP+8",
    on: { enemyDown: (b, c) => { if (!(c.victim.lacer > 0 || (c.src && c.src.id === "lacer"))) return; for (const u of b.alive(b.party)) { const h = b.heal(u, 8, true); if (h) b.fx({ k: "heal", id: u.id, hp: u.hp }); } b.say("瀉血の器: 全員のHP+8", "heal"); } } },
  inkpot:     { name: "墨壺", desc: "印の効果+15%", mod: { markV: v => v + 15 } },
  banner:     { name: "標旗", desc: "ボス戦の開始時、ボスに印(被ダメ+30%、2ターン)",
    on: { afterPlan: b => { if (b.turn !== 1) return; for (const e of b.alive(b.enemies)) if (e.boss) { e.mark = Math.max(e.mark || 0, 2); e.markV = Math.max(e.markV || 0, 30); b.say(`標旗: ${e.name} に印`, "skill"); } } } },
  studGlove:  { name: "鉄鋲の籠手", desc: "反撃(返し刃・棘の盾・報いの鐘)のダメージ+10", mod: { counterDmg: v => v + 10 } },
  oldShield:  { name: "古い盾", desc: "ガードしたキャラは、次のターンの被ダメ-20%", on: { afterGuard: (b, u) => { addCutNext(u, 0.2); } } },
  waterJar:   { name: "水瓶", desc: "AP最大値+1", mod: { apMax: v => v + 1 } },
  swiftShoes: { name: "早足の靴", desc: "1ターン目は、味方全員が敵より先に動く", mod: { allyFirst: (v, b, c) => v || c.turn === 1 } },
  leatherBag: { name: "革の鞄", desc: "消耗品を持てる数+1" },
  wornPurse:  { name: "擦り切れた財布", desc: "行商人の消耗品が30%安くなる" },
  prayer:     { name: "祈りの言葉", desc: "戦闘開始時、全員のHP+8",
    on: { afterPlan: b => { if (b.turn !== 1) return; let n = 0; for (const u of b.alive(b.party)) { const h = b.heal(u, 8, true); if (h) { n++; b.fx({ k: "heal", id: u.id, hp: u.hp }); } } if (n) b.say("祈りの言葉: 全員のHP+8", "heal"); } } },
  beastFang:  { name: "獣の牙", desc: "敵を倒した味方のHP+5",
    on: { enemyDown: (b, c) => { const u = c.src; if (u && u.side === "ally" && u.max && u.hp > 0) { const h = b.heal(u, 5, true); if (h) { b.say(`獣の牙: ${u.name} のHP+${h}`, "heal"); b.fx({ k: "heal", id: u.id, hp: u.hp }); } } } } },
  lamp:       { name: "灯明", desc: "敵の動きがすべて見えているターンは、与ダメ+15%", mod: { dmgOut: (v, b, c) => b.reveal && c.src.side === "ally" && c.src.max ? v * 1.15 : v } },
  foundCoin:  { name: "拾った銀貨", desc: "戦闘で得る銀片+20%" },
  // ときどき出る
  bloodPool:  { name: "血溜まり", desc: "出血している敵への与ダメ+20%", mod: { dmgOut: (v, b, c) => c.src.max && c.victim.lacer > 0 ? v * 1.2 : v } },
  bloodCloth: { name: "血染めの布", desc: "敵の出血ダメージ+4" },
  huntMark:   { name: "狩人の目印", desc: "付けた印が1ターン長く続く",
    mod: { markDec: (v, b, c) => { if (c.e.markX) return v; c.e.markX = 1; return 0; } } },
  saucer:     { name: "受け皿", desc: "庇う・盾・城壁で攻撃を肩代わりすると、AP+1(1ターンに1回)",
    on: { covered: b => { if (b.saucerT === b.turn) return; b.saucerT = b.turn; if (b.ap < b.apMax()) { b.ap++; b.say("受け皿: AP+1", "skill"); } } } },
  patchMail:  { name: "継ぎ当ての鎧", desc: "タンクの最大HP+30" },
  leadWeight: { name: "鉛の重り", desc: "5AP以上のスキルの与ダメ+30%", mod: { dmgOut: (v, b, c) => b.curSkill && b.curSkill.cost >= 5 && c.src.max ? v * 1.3 : v } },
  chargeStone:{ name: "溜め石", desc: "ターンの始めにAPが5以上あれば、そのターンの最初のスキルの与ダメ+30%",
    on: { afterPlan: b => { b.stoneOn = b.ap >= 5; }, afterSkill: b => { b.stoneOn = false; } },
    mod: { dmgOut: (v, b, c) => b.stoneOn && b.curSkill && c.src.max ? v * 1.3 : v } },
  hawkFeather:{ name: "鷹の羽", desc: "【先制】のスキルの与ダメ+25%", mod: { dmgOut: (v, b, c) => b.curSkill && b.curSkill.pri > 0 && c.src.max ? v * 1.25 : v } },
  shadowCloak:{ name: "影の外套", desc: "敵より先に動いた味方は、そのターンの被ダメ-25%",
    on: { allyEarly: (b, u) => { u.earlyT = b.turn; } }, mod: { dmgIn: (v, b, c) => c.victim.earlyT === b.turn ? v * 0.75 : v } },
  silverSpoon:{ name: "銀の匙", desc: "消耗品の回復量とダメージ+50%",
    mod: { healAmt: (v, b, c) => c.fromItem ? v * 1.5 : v, dmgOut: (v, b, c) => c.src.id === "item" ? v * 1.5 : v } },
  foreignBook:{ name: "異国の書", desc: "他ロールのスキルのAP-1(最低1)" },
  motley:     { name: "寄せ集めの旗", desc: "3つ以上のロールがそろっていると、全員の被ダメ-12%",
    mod: { dmgIn: (v, b) => new Set(b.alive(b.party).map(u => u.cls)).size >= 3 ? v * 0.88 : v } },
  ironWedge:  { name: "鉄の楔", desc: "通常攻撃で削る装甲+8", mod: { armorRed: v => v + 8 } },
  shroud:     { name: "死に装束", desc: "HPが25%以下の味方は、被ダメ-30%", mod: { dmgIn: (v, b, c) => c.victim.max && c.victim.hp <= c.victim.max * 0.25 ? v * 0.7 : v } },
  // まれに出る
  openWound:  { name: "開いた傷口", desc: "敵の出血は、ターンを重ねるごとに2ずつ強くなる" },
  scent:      { name: "移り香", desc: "印の付いた敵を倒すと、別の敵1体に同じ印が移る",
    on: { enemyDown: (b, c) => { const v = c.victim; if (!(v.mark > 0)) return; const es = b.alive(b.enemies).filter(e => !(e.mark >= v.mark && e.markV >= v.markV)); if (!es.length) return; const e = b.pick(es); e.mark = v.mark; e.markV = Math.max(e.markV || 0, v.markV); b.say(`移り香: ${e.name} に印が移った`, "skill"); } } },
  vengeBell:  { name: "報いの鐘", desc: "味方が単体攻撃を受けるたび、ランダムな敵に5ダメージ",
    on: { afterHit: (b, c) => { if (!(c.single && c.victim.side === "ally" && c.src.side === "enemy")) return; const es = b.alive(b.enemies); if (!es.length || b.result) return; b.hit({ name: "報いの鐘", side: "ally", id: "vengeBell" }, b.pick(es), b.mod("counterDmg", 5), false); } } },
  firstCock:  { name: "一番鶏", desc: "各ターンで最初に動いた味方の与ダメ×1.5", mod: { dmgOut: (v, b, c) => b.allyActed === 0 && b.by === c.src.id && c.src.max ? v * 1.5 : v } },
  alchemyPot: { name: "錬金の釜", desc: "戦闘に勝つたび、消耗品を1つ得る" },
  thinGloves: { name: "薄手の手袋", desc: "消耗品を1ターンに2個まで使える", mod: { itemPerTurn: v => Math.max(v, 2) } },
  threeSwords:{ name: "三振りの剣", desc: "アタッカーが2人以上いると、アタッカーの与ダメ+15%",
    mod: { dmgOut: (v, b, c) => c.src.cls === "assault" && b.alive(b.party).filter(u => u.cls === "assault").length >= 2 ? v * 1.15 : v } },
  twinBells:  { name: "双子の鈴", desc: "スキル強化の候補が4つになる" },
  // ボス撃破の報酬
  altarAsh:   { name: "祭壇の灰", desc: "AP最大値+4、ただし毎ターンのAP回復-1", mod: { apMax: v => v + 4, apRegen: v => v - 1 } },
  cursedRing: { name: "呪われた指輪", desc: "味方の与ダメ+25%、ただし戦闘開始時に全員のHP-5",
    mod: { dmgOut: (v, b, c) => c.src.side === "ally" && c.src.max ? v * 1.25 : v },
    on: { afterPlan: b => { if (b.turn !== 1) return; for (const u of b.alive(b.party)) { u.hp = Math.max(1, u.hp - 5); b.fx({ k: "hit", id: u.id, d: 5, hp: u.hp }); } b.say("呪われた指輪: 全員のHP-5", "hurt"); } } },
  emptyCrown: { name: "空の王冠", desc: "ボスへの与ダメ+40%、ただし全員の最大HP-20", mod: { dmgOut: (v, b, c) => c.victim.boss && c.src.side === "ally" ? v * 1.4 : v } },
  ashIncense: { name: "灰の香", desc: "戦闘開始時、敵全員を出血させる(3ターン)、ただし味方全員も出血する",
    on: { afterPlan: b => { if (b.turn !== 1) return; b.say("灰の香が立ちこめた", "skill"); for (const e of b.alive(b.enemies)) bleedE(b, e, 3, 7); for (const u of b.alive(b.party)) b.inflict(u, "bleed"); } } },
};
// レア度: c=よく出る / u=ときどき / r=まれ / b=ボス撃破の報酬(3択)
const RELIC_TIER = {
  energy: "c", headset: "c", plate: "c", mag: "c", laser: "c", pouch: "c", belt: "c", radio: "c", painkill: "c", lootbag: "c",
  medkitR: "c", tracer: "c", barbed: "c", canteen: "c", coins: "c", bandRoll: "c", helmet: "c", ration: "c", compass: "c", binocular: "c", patch: "c", sknife: "c", relay: "c", luckcoin: "c",
  dogtag: "u", holo: "u", wallet: "u", adrenal: "u", ceramic: "u", goggles: "u", flare: "u", manual: "u",
  anticoag: "u", hunter: "u", ram: "u", scope2: "u", medbag: "u", spotDrone: "u", riposte: "u", thrift: "u", executioner: "u", demo: "u", fieldManual: "u", bug: "u",
  surgeon: "r", deadshot: "r", autoload: "r", linkRadio: "r", phoenix: "r", kevlar: "r", warmap: "r",
  rig: "b", hooch: "b", armor: "b", handload: "b", combatDrug: "b", hmgMount: "b", serum: "b", blackbox: "b", contract: "b",
  rustBlade: "c", bloodBowl: "c", inkpot: "c", banner: "c", studGlove: "c", oldShield: "c", waterJar: "c", swiftShoes: "c", leatherBag: "c", wornPurse: "c", prayer: "c", beastFang: "c", lamp: "c", foundCoin: "c",
  bloodPool: "u", bloodCloth: "u", huntMark: "u", saucer: "u", patchMail: "u", leadWeight: "u", chargeStone: "u", hawkFeather: "u", shadowCloak: "u", silverSpoon: "u", foreignBook: "u", motley: "u", ironWedge: "u", shroud: "u",
  openWound: "r", scent: "r", vengeBell: "r", firstCock: "r", alchemyPot: "r", thinGloves: "r", threeSwords: "r", twinBells: "r",
  altarAsh: "b", cursedRing: "b", emptyCrown: "b", ashIncense: "b",
};
for (const k in RELICS) RELICS[k].tier = RELIC_TIER[k] || "c";
const TIER_NAME = { c: "よく出る", u: "ときどき", r: "まれ", b: "ボス報酬" };

// ---- 味方キャラ(skillsの先頭が初期スキル、残りは道中で覚える候補) ----
const PARTY_ALL = [
  { key: "ARGUS Assault", name: "首狩り", look: "刃こぼれのない、細い長剣を佩いている。", cls: "assault", fac: "", role: "アタッカー", hp: 100, spd: 9, atk: 22, skills: ["shot", "headshot", "burst"], note: "単体を確実に仕留める" },
  { key: "ARGUS Support", name: "香炉", look: "鎖の付いた香炉を提げている。", cls: "support", fac: "", role: "サポーター", hp: 80, spd: 13, atk: 15, skills: ["aid", "cure", "stim"], note: "回復と治療" },
  { key: "ARGUS Tank", name: "墓標", look: "盾の裏に、名前がびっしり刻まれている。", cls: "tank", fac: "", role: "タンク", hp: 135, spd: 6, atk: 17, skills: ["cover", "shield", "counter"], note: "かばって耐える" },
  { key: "ARGUS Recon", name: "羅針", look: "首から、針の震える羅針盤を提げている。", cls: "recon", fac: "", role: "リコン", hp: 85, spd: 12, atk: 17, skills: ["mark", "scout", "suppress", "smoke"], note: "情報と弱点" },
  { key: "VOLK Assault", name: "大鎌", look: "背丈より長い鎌を担いでいる。", cls: "assault", fac: "", role: "アタッカー", hp: 110, spd: 8, atk: 21, skills: ["scatter", "double", "launcher"], note: "まとめて薙ぎ払う" },
  { key: "VOLK Support", name: "弔旗", look: "黒い布を結んだ旗竿を持っている。", cls: "support", fac: "", role: "サポーター", hp: 90, spd: 12, atk: 17, skills: ["ammo", "stimAtk", "aid"], note: "APと火力を配る" },
  { key: "VOLK Tank", name: "破鐘", look: "腰に、ひびの入った鐘を提げている。", cls: "tank", fac: "", role: "タンク", hp: 145, spd: 5, atk: 19, skills: ["taunt", "bash", "shield"], note: "攻撃を引きつける" },
  { key: "VOLK Recon", name: "鉄菱", look: "腰袋から、鉄の菱がこぼれている。", cls: "recon", fac: "", role: "リコン", hp: 95, spd: 11, atk: 18, skills: ["flash", "trap", "mark"], note: "敵の手順を崩す" },
  // ---- 解放キャラ(実績で使えるようになる)。trait = TRAITS のキー ----
  { key: "Hawke", name: "遠雷", look: "背丈ほどもある長弓を持っている。", cls: "assault", fac: "", role: "アタッカー", hp: 80, spd: 10, atk: 24, trait: "deadeye", skills: ["snipe", "mark", "execute"], note: "マークした獲物を撃ち抜く", named: true },
  { key: "Noor", name: "白布", look: "両腕に、白い布を何重にも巻いている。", cls: "support", fac: "", role: "サポーター", hp: 78, spd: 14, atk: 13, trait: "triage", skills: ["regen", "aid", "revive"], note: "倒れた仲間も立たせる", named: true },
  { key: "Kodiak", name: "錨", look: "錆びた錨を、鎖で背負っている。", cls: "tank", fac: "", role: "タンク", hp: 170, spd: 4, atk: 18, trait: "juggernaut", skills: ["sweep", "brace", "taunt"], note: "遅いが崩れない", named: true },
  { key: "Vesna", name: "錆釘", look: "指の間に、錆びた釘を挟んでいる。", cls: "recon", fac: "", role: "リコン", hp: 88, spd: 15, atk: 16, trait: "ghost", skills: ["knife", "sabotage", "trap"], note: "崩して刺す", named: true },
  { key: "Hammerhead", name: "金床", look: "柄の短い大槌を、両手で握っている。", cls: "tank", fac: "", role: "タンク", hp: 150, spd: 9, atk: 21, trait: "berserk", skills: ["swing", "bash", "quake"], note: "傷つくほど重くなる", named: true },
  { key: "Mirash", name: "梟", look: "灰色の外套。目だけが暗がりで光る。", cls: "recon", fac: "", role: "リコン", hp: 92, spd: 9, atk: 22, trait: "perch", skills: ["silent", "snipe", "smoke"], note: "遠くから確実に削る", named: true },
  { key: "Doktor Ven", name: "蛭", look: "硝子の瓶の中で、何かが動いている。", cls: "support", fac: "", role: "サポーター", hp: 115, spd: 11, atk: 18, trait: "vampire", skills: ["toxin", "transfuse", "aid"], note: "毒と血で戦う", named: true },
  { key: "Commander Vorne", name: "角笛", look: "腰に、獣の角の笛を提げている。", cls: "support", fac: "", role: "サポーター", hp: 120, spd: 10, atk: 20, trait: "command", skills: ["order", "rally", "barrage"], note: "味方を動かし、砲撃を呼ぶ", named: true },
  { key: "Sable", name: "燃え殻", look: "外套の裾が、焼け焦げている。", cls: "assault", fac: "", role: "アタッカー", hp: 95, spd: 13, atk: 22, trait: "laststand", skills: ["blitz", "feint", "reaper"], note: "先に動き、倒れない", named: true },
  { key: "OBS Operator", name: "黒鉄", look: "黒い鎧の、紋章だけが削られている。", cls: "assault", fac: "", role: "アタッカー", hp: 115, spd: 12, atk: 20, trait: "plated", skills: ["apShot", "entry", "double"], note: "護衛も装甲も抜く", named: true },
];
const SKILL_CAP = 3;
const capOf = u => SKILL_CAP + (u.capPlus || 0); // スキル枠(遺物の極で+1)

// ---- 敵 ----
// ai: ENEMY_AI のキー / aim: random|lowhp|attacker / boss: true でステージ補正を受けない
// 標準メカニクス用の値: armor+armorRed(装甲) / far(遠距離: 通常攻撃半減) / guardOf(このaiの味方をかばう) / breakAt(照準崩しの閾値)
const AIMS = { random: "ランダム", lowhp: "HPが低い相手", attacker: "攻撃力の高い相手" };
const ENEMIES = {
  stray:   { name: "巡礼者", look: "擦り切れた巡礼服。杖の先が錆びている。", hp: 200, spd: 10, atk: 22, ai: "stray", aim: "random" },
  strayS:  { name: "巡礼者", look: "擦り切れた巡礼服。杖の先が錆びている。", hp: 120, spd: 10, atk: 18, ai: "stray", aim: "random" },
  strayW:  { name: "巡礼者", look: "擦り切れた巡礼服。杖の先が錆びている。", hp: 80, spd: 10, atk: 14, ai: "stray", aim: "random" },
  strayT:  { name: "巡礼者", look: "擦り切れた巡礼服。杖の先が錆びている。", hp: 65, spd: 10, atk: 13, ai: "stray", aim: "random" },
  vet:    { name: "老巡礼", look: "背が曲がっている。数珠の玉が足りない。", hp: 120, spd: 11, atk: 16, ai: "buffer", aim: "random" },
  sniper: { name: "弓持ち", look: "粗い木の弓。矢羽根が黒い。", hp: 70, spd: 7, atk: 14, ai: "sniper", aim: "random", snipe: 46 },
  argus:   { name: "白鴉", look: "白い羽根を兜に挿した傭兵。", hp: 105, spd: 12, atk: 17, ai: "pmc", aim: "lowhp", nade: 22 },
  argusH:  { name: "鉄の白鴉", look: "全身を鉄で覆っている。羽根は折れている。", hp: 200, spd: 9, atk: 23, ai: "pmc", aim: "lowhp", nade: 26, armor: 90, armorRed: 12 },
  zarev:  { name: "巡礼者の長", look: "誰よりも古い巡礼服を着ている。", title: "最初の巡礼者", hp: 260, spd: 8, atk: 22, ai: "zarev", aim: "attacker", gp: 48, boss: true },
  escort: { name: "付き人", look: "顔を布で覆っている。", hp: 80, spd: 11, atk: 15, ai: "basic", aim: "random", guardOf: "zarev" },
  volk:    { name: "山の民", look: "狼の毛皮を頭から被っている。", hp: 115, spd: 11, atk: 18, ai: "volk", aim: "attacker" },
  zealot: { name: "白衣", look: "白い衣の裾が、赤く染まっている。", hp: 95, spd: 13, atk: 22, ai: "zealot", aim: "random" },
  garrison:  { name: "番兵", look: "兜の下は暗くて見えない。錆びた槍。", hp: 140, spd: 11, atk: 20, ai: "garrison", aim: "lowhp", armor: 50, armorRed: 8 },
  deserter:   { name: "脱走兵", look: "番兵の鎧から、紋章が削られている。", hp: 130, spd: 10, atk: 21, ai: "deserter", aim: "random", nade: 30 },
  gguard:  { name: "古参兵", look: "鎧に、繕った跡が幾つもある。", hp: 90, spd: 11, atk: 16, ai: "gguard", aim: "random" },
  borov:    { name: "ヘイム", look: "門の上に、大弩を据えて座っている。", title: "留守居のヘイム", hp: 300, spd: 6, atk: 20, ai: "borov", aim: "random", boss: true, mg: 15 },
  strak:{ name: "シオン", look: "柄の黒ずんだ箒を持っている。", title: "眠らぬシオン", hp: 280, spd: 10, atk: 22, ai: "strak", aim: "attacker", boss: true, baton: 30 },
  mirash: { name: "イェナ", look: "霧の奥に、白い裾だけが見える。", title: "霧の花嫁イェナ", hp: 330, spd: 9, atk: 22, ai: "sniper", aim: "random", boss: true, snipe: 68, far: true, breakAt: 30, coverAfter: true },
  hammerhead:  { name: "ドルヴ", look: "赤く焼けた槌を、片手で提げている。", title: "鐘鋳りドルヴ", hp: 520, spd: 12, atk: 26, ai: "hammerhead", aim: "lowhp", boss: true, hammer: 60 },
  rex:    { name: "歩哨", look: "鎧の胸に「十二」と刻まれている。", title: "十二番目の歩哨", hp: 380, spd: 10, atk: 23, ai: "rex", aim: "random", boss: true, armor: 170, armorRed: 14, nade: 30 },
  grom:  { name: "隊長", look: "古い名簿を開き、名を読み上げている。", title: "最後の隊長", hp: 420, spd: 9, atk: 26, ai: "grom", aim: "lowhp", boss: true },
  ven:  { name: "モルガ", look: "前掛けが、胸まで赤い。", title: "院長モルガ", hp: 440, spd: 11, atk: 26, ai: "ven", aim: "random", boss: true },
  // ---- v1.7 で追加した通常の敵(18種) ----
  // ステージ1
  looter:   { name: "盗人", look: "指という指に、指輪をはめている。", hp: 70, spd: 13, atk: 10, ai: "looter", aim: "random" },          // APを盗んで逃げる
  smedic:   { name: "縫い師", look: "指先が、黒い糸で汚れている。", hp: 75, spd: 10, atk: 11, ai: "smedic", aim: "random" },     // 仲間を治療する
  dog:      { name: "痩せ犬", look: "骨の浮いた犬。片耳がない。", hp: 45, spd: 16, atk: 8, ai: "dog", aim: "lowhp" },            // 2回噛みつく(出血)
  thrower:  { name: "油売り", look: "背負った樽から、油が滴っている。", hp: 70, spd: 8, atk: 12, ai: "thrower", aim: "random", nade: 16 }, // 火炎瓶(予告→全体)
  lookout:  { name: "鐘鳴らし", look: "首から、小さな鐘を提げている。", hp: 60, spd: 12, atk: 10, ai: "lookout", aim: "random" },        // 放っておくと仲間を呼ぶ
  brute:    { name: "荷運び", look: "大きな背負子を背負っている。", hp: 150, spd: 6, atk: 13, ai: "brute", aim: "attacker" },    // 仲間の盾になる
  // ステージ2
  preacher: { name: "先達", look: "錫杖を鳴らしながら、先を歩く。", hp: 100, spd: 9, atk: 14, ai: "preacher", aim: "random" }, // 説教で仲間の攻撃+
  grenadier:{ name: "壺投げ", look: "腰に、封をした壺を幾つも提げている。", hp: 110, spd: 9, atk: 16, ai: "grenadier", aim: "random", nade: 22 },
  trapper:  { name: "罠掛け", look: "鉄の顎を、幾つも引きずっている。", hp: 85, spd: 12, atk: 13, ai: "trapper", aim: "random", etrapV: 24 }, // 次に動いた味方に罠
  jammer:   { name: "まじない師", look: "骨を繋いだ首飾りを鳴らしている。", hp: 90, spd: 11, atk: 13, ai: "jammer", aim: "random" },     // 次のターンのAPを減らす
  bomber:   { name: "火抱き", look: "胸に、火の点いた壺を抱えている。", hp: 70, spd: 7, atk: 10, ai: "bomber", aim: "random", boom: 34 }, // 予告して自爆
  smuggler: { name: "担ぎ屋", look: "背の荷が、本人より大きい。", hp: 95, spd: 12, atk: 12, ai: "smuggler", aim: "random", loot: 60 },  // 倒せばクレジット、放っておくと逃げる
  // ステージ3
  gmedic:   { name: "薬番", look: "鎧の上から、薬瓶を巻き付けている。", hp: 120, spd: 10, atk: 16, ai: "gmedic", aim: "random", armor: 40, armorRed: 8 },
  sapper:   { name: "穴掘り", look: "爪の間に、土が詰まっている。", hp: 115, spd: 12, atk: 17, ai: "trapper", aim: "random", etrapV: 34 },
  riot:     { name: "鉄扉", look: "扉そのものを、盾にして持っている。", hp: 170, spd: 7, atk: 17, ai: "riot", aim: "attacker", armor: 80, armorRed: 12 },
  hunter:   { name: "追っ手", look: "鼻を鳴らして、こちらの匂いを嗅ぐ。", hp: 110, spd: 13, atk: 18, ai: "hunterE", aim: "lowhp" },  // 狙った相手を「捕捉」(被ダメ+30%)
  // ステージ4
  obsCtrl:  { name: "封蝋", look: "籠手に、赤い封蝋が垂れている。", obs: true, hp: 120, spd: 11, atk: 16, ai: "obsCtrl", aim: "random", armor: 40, armorRed: 8 },
  sentry:   { name: "動く石像", look: "衛士の形をした石。目の穴が光る。", obs: true, hp: 170, spd: 3, atk: 18, ai: "sentry", aim: "random", armor: 90, armorRed: 12 },
  // OBSIDIAN: 封鎖部隊の精鋭(Exodus Port)。装甲つき。それぞれ新しい手を1つ持つ
  obsOp:   { name: "黒衛士", look: "黒い鎧。継ぎ目の奥に、何も見えない。", obs: true, hp: 130, spd: 12, atk: 17, ai: "obsOp", aim: "lowhp", armor: 60, armorRed: 10 },
  obsBr:   { name: "松明持ち", look: "青白い松明を、高く掲げている。", obs: true, hp: 120, spd: 13, atk: 15, ai: "obsBr", aim: "random", armor: 40, armorRed: 8 },
  obsMk:   { name: "弩持ち", look: "黒い弩を構えたまま、微動だにしない。", obs: true, hp: 110, spd: 9, atk: 16, ai: "sniper", aim: "random", snipe: 50, breakAt: 35, armor: 40, armorRed: 8 },
  // Commander Vorne: 封鎖部隊の司令官。部下(盾持ち・機関銃手)がいる間は指揮、全滅すると前に出る
  vorne:     { name: "アウレル", look: "白い髪が、足元まで伸びている。", title: "頂のアウレル", hp: 520, spd: 10, atk: 26, ai: "vorne", aim: "attacker", boss: true, art: 85, armor: 80, armorRed: 12 },
  shieldman: { name: "盾持ち", look: "黒い大盾に、無数の傷がある。", obs: true, hp: 220, spd: 7, atk: 18, ai: "shieldman", aim: "random", guardOf: "vorne", armor: 70, armorRed: 12 },
  gunner:    { name: "据え弩", look: "地に据えた大弩。巻き上げの音がする。", obs: true, hp: 180, spd: 11, atk: 20, ai: "gunner", aim: "random" },
  // The Hounds: 3人組のボス。squad が同じ仲間が倒れると、残りが激昂する
  rook:    { name: "セト", look: "揃いの喪服。顔に灰を塗っている。", title: "三人の弔い人", hp: 180, spd: 11, atk: 18, ai: "rook", aim: "lowhp", boss: true, squad: "hounds" },
  mortar:  { name: "ボズ", look: "揃いの喪服。顔に灰を塗っている。", title: "三人の弔い人", hp: 140, spd: 8, atk: 18, ai: "mortar", aim: "random", boss: true, squad: "hounds", nade: 26 },
  // ---- v2.8 で追加したボス(断罪の4体目・ラスボス候補、贖罪のラスボス) ----
  lisel:    { name: "リセル", look: "白い聖歌服。口元だけが動いている。", title: "聖歌隊のリセル", hp: 300, spd: 9, atk: 22, ai: "lisel", aim: "random", boss: true },
  choir:    { name: "聖歌隊員", look: "目を閉じたまま歌っている。", hp: 60, spd: 12, atk: 9, ai: "choir", aim: "random" },
  eric:     { name: "エリク", look: "縄の先で、ゆっくり揺れている。", title: "吊るされたエリク", hp: 600, spd: 11, atk: 28, ai: "eric", aim: "random", boss: true },
  burner:   { name: "焚書官", look: "煤けた手袋で、本を火にくべている。", title: "焚書官", hp: 450, spd: 9, atk: 24, ai: "burner", aim: "random", boss: true, armor: 40, armorRed: 10 },
  scribe:   { name: "写字生", look: "焼ける前の頁を、震える手で写している。", hp: 110, spd: 13, atk: 10, ai: "scribe", aim: "random" },
  sinEater: { name: "罪食い", look: "口の周りが、灰で黒い。", title: "罪食い", hp: 760, spd: 9, atk: 28, ai: "sinEater", aim: "random", boss: true },
  usurper:  { name: "アウレル", look: "白い髪の上に、誰のものでもない冠。", title: "白き簒奪者アウレル", hp: 520, spd: 11, atk: 26, ai: "usurper", aim: "attacker", boss: true, art: 90, armor: 90, armorRed: 12 },
  shieldW:  { name: "近衛", look: "白い大盾に、冠の紋が刻まれている。", obs: true, hp: 230, spd: 7, atk: 19, ai: "shieldman", aim: "random", guardOf: "usurper", armor: 70, armorRed: 12 },
  gunnerW:  { name: "白い弩", look: "白く塗られた大弩。", obs: true, hp: 180, spd: 11, atk: 21, ai: "gunner", aim: "random" },
  giant:    { name: "巨人", look: "天梯の一段目が、その背に載っている。", title: "礎の巨人", hp: 1000, spd: 2, atk: 30, ai: "giant", aim: "random", boss: true, armor: 110, armorRed: 15 },
  lucaW:    { name: "白いルカ", look: "黒いルカと、同じ顔をしている。", title: "玉座の継ぎ手、双子のルカ", hp: 300, spd: 12, atk: 24, ai: "luca", aim: "random", boss: true, twin: "lucaB" },
  lucaB:    { name: "黒いルカ", look: "白いルカと、同じ顔をしている。", title: "玉座の継ぎ手、双子のルカ", hp: 300, spd: 10, atk: 24, ai: "luca", aim: "lowhp", boss: true, twin: "lucaW" },
  agata:    { name: "アガタ", look: "肩にも頭にも、鳥が止まっている。", title: "鳥葬のアガタ", hp: 480, spd: 10, atk: 25, ai: "agata", aim: "random", boss: true },
  crow:     { name: "啄み鳥", look: "目が、こちらを数えている。", hp: 45, spd: 15, atk: 9, ai: "crow", aim: "lowhp" },
  kestrel: { name: "キリ", look: "揃いの喪服。顔に灰を塗っている。", title: "三人の弔い人", hp: 120, spd: 9, atk: 18, ai: "sniper", aim: "random", boss: true, squad: "hounds", snipe: 48, far: true, breakAt: 25 },
};
// ステージ補正(連戦で雑魚を強くする)。敵の値のうち攻撃力に比例するものも一緒に伸ばす
function scaleEnemy(d0, sc) {
  return { ...d0, hp: Math.round(d0.hp * sc.hp), atk: Math.round(d0.atk * sc.atk), nade: d0.nade && Math.round(d0.nade * sc.atk), snipe: d0.snipe && Math.round(d0.snipe * sc.atk) };
}
// 敵や戦闘が覚えている「誰か」への参照。複製・保存のときに付け替える
const ENEMY_REFS = ["gpT", "aimT", "batT", "rushT", "artT", "tauntTo", "reviveOf"];
const BATTLE_REFS = ["orderT", "raidT"];

// 同じ squad の仲間が倒れたら激昂する(攻撃+5、グレネードの威力+4)
function houndRage(b, e, victim) {
  if (!e.squad || victim.squad !== e.squad || victim === e) return;
  e.rage = (e.rage || 0) + 1; e.bonus += 5; if (e.nade) e.nade += 4;
  b.say(`${e.name} が ${victim.name} の死に激昂した(攻撃+5)`, "warn");
}

// ---- 敵の行動決定 ----
// plan(b, e, target, h): 今ターンの予定を返す(配列で複数可)。target は aim で選ばれた相手
// h.shoot(t) = 通常射撃(3割で集中射撃) / h.two() = 相手を2人選ぶ
// endTurn(b, e): ターン終了時の処理(任意)
const ENEMY_AI = {
  basic: { plan: (b, e, t, h) => h.shoot() },
  buffer: { plan: (b, e, t, h) => {
    const others = b.alive(b.enemies).filter(x => x !== e);
    if (others.length && b.rand() < 0.4) return { actor: e, kind: "buff", target: b.pick(others) };
    return h.shoot();
  } },
  stray: { plan: (b, e, t, h) => {
    if (!e.fled && e.hp < e.max * 0.5 && b.rand() < 0.5) { e.fled = true; e.fleeing = true; return { actor: e, kind: "flee" }; }
    return h.shoot();
  } },
  sniper: { onFriendDown: (b, e, v) => houndRage(b, e, v), plan: (b, e, t) => {
    if (e.coverAfter && e.justSniped) { e.justSniped = false; return { actor: e, kind: "cover" }; }
    if (e.aimT && e.aimT.hp > 0) return { actor: e, kind: "snipe", target: e.aimT };
    e.aimT = null; return { actor: e, kind: "aim", target: t };
  } },
  pmc: { plan: (b, e, t, h) => {
    if (e.nadeNext) { e.nadeNext = false; return { actor: e, kind: "nade" }; }
    if (!e.healed && e.hp < e.max * 0.4 && b.rand() < 0.7) { e.healed = true; return { actor: e, kind: "medkit" }; }
    const r = b.rand();
    if (r < 0.15) { e.nadeNext = true; return { actor: e, kind: "nade_prep" }; }
    if (r < 0.33) return { actor: e, kind: "cover" };
    return h.shoot();
  } },
  zarev: { // Zarev: 護衛がかばう(guardOf) / 拳銃照準→発砲 / HP半分で乱射 / 護衛全滅で増援
    plan: (b, e, t, h) => {
      e.cycle++;
      const c = e.cycle % 3, p2 = e.hp < e.max * 0.5;
      if (c === 2) { e.gpT = t; return { actor: e, kind: "gp_aim", target: t }; }
      if (c === 0) { const x = e.gpT && e.gpT.hp > 0 ? e.gpT : t; return { actor: e, kind: "gp_fire", target: x }; }
      if (p2) { const al = b.alive(b.foes(e)); const a = b.pick(al), rest = al.filter(x => x !== a); return { actor: e, kind: "spray", targets: rest.length ? [a, b.pick(rest)] : [a] }; }
      return h.shoot();
    },
    endTurn: (b, e) => {
      if (b.alive(b.enemies).some(x => x.guardOf === "zarev")) { e.reinfT = 0; return; }
      if ((e.reinfN || 0) >= 2) return;
      e.reinfT = (e.reinfT || 0) + 1;
      if (e.reinfT === 1) b.say(`${e.name} が付き人を呼んだ`, "warn");
      if (e.reinfT >= 3) {
        e.reinfT = 0; e.reinfN = (e.reinfN || 0) + 1;
        const d = ENEMIES.escort, id = "e" + b.enemies.length;
        b.enemies.push({ ...d, id, side: "enemy", max: d.hp, bonus: 0, cycle: 0, mark: 0, markV: 0, armorMax: 0, name: `付き人${"一二三"[e.reinfN - 1] || e.reinfN}` });
        b.say(`付き人が駆けつけた`, "warn");
      }
    } },
  volk: { plan: (b, e, t, h) => b.rand() < 0.35 ? { actor: e, kind: "dtap", target: t } : h.shoot() },
  // ---- v1.7 で追加した敵の行動 ----
  looter: { plan: (b, e, t, h) => {
    if (e.stole) { e.fleeing = true; return { actor: e, kind: "flee" }; } // 盗んだら逃げる
    return b.rand() < 0.55 ? { actor: e, kind: "steal", target: t } : h.shoot();
  } },
  smedic: { plan: (b, e, t, h) => {
    const hurt = b.alive(b.enemies).filter(x => x !== e && x.hp < x.max * 0.6).sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
    return hurt && b.rand() < 0.75 ? { actor: e, kind: "mend", target: hurt } : h.shoot();
  } },
  dog: { plan: (b, e, t) => ({ actor: e, kind: "bite", target: t }) },
  thrower: { plan: (b, e, t, h) => {
    if (e.nadeNext) { e.nadeNext = false; return { actor: e, kind: "molotov" }; }
    if (b.rand() < 0.4) { e.nadeNext = true; return { actor: e, kind: "molotov_prep" }; }
    return h.shoot();
  } },
  lookout: { plan: (b, e, t, h) => {
    if ((e.calls || 0) < 1 && e.cycle >= 1) { e.cycle++; return { actor: e, kind: "callHelp" }; }
    e.cycle++; return h.shoot();
  } },
  brute: { plan: (b, e, t, h) => b.alive(b.enemies).length > 1 && b.rand() < 0.45 ? { actor: e, kind: "bodyblock" } : h.shoot() },
  preacher: { plan: (b, e, t, h) => { e.cycle++; return e.cycle % 2 === 1 && b.alive(b.enemies).length > 1 ? { actor: e, kind: "sermon" } : h.shoot(); } },
  grenadier: { plan: (b, e, t, h) => {
    if (e.nadeNext) { e.nadeNext = false; return { actor: e, kind: "nade" }; }
    if (b.rand() < 0.35) { e.nadeNext = true; return { actor: e, kind: "nade_prep" }; }
    return h.shoot();
  } },
  trapper: { plan: (b, e, t, h) => !b.etrap && b.rand() < 0.45 ? { actor: e, kind: "setTrap" } : h.shoot() },
  jammer: { plan: (b, e, t, h) => b.rand() < 0.4 ? { actor: e, kind: "jamAP" } : h.shoot() },
  bomber: { plan: (b, e, t) => {
    if (e.armed) return { actor: e, kind: "boom", target: e.boomT && e.boomT.hp > 0 ? e.boomT : t };
    e.armed = true; e.boomT = t; return { actor: e, kind: "arm", target: t };
  } },
  smuggler: { plan: (b, e, t, h) => {
    e.cycle++;
    if (e.cycle >= 3) { e.fleeing = true; return { actor: e, kind: "flee" }; }
    return b.rand() < 0.5 ? { actor: e, kind: "cover" } : h.shoot();
  } },
  gmedic: { plan: (b, e, t, h) => {
    const hurt = b.alive(b.enemies).filter(x => x.hp < x.max * 0.6).sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
    return hurt && b.rand() < 0.7 ? { actor: e, kind: "mend", target: hurt, big: 1 } : h.shoot();
  } },
  riot: { plan: (b, e, t, h) => {
    if (b.alive(b.enemies).length > 1 && b.rand() < 0.3) return { actor: e, kind: "shieldwall" };
    return b.rand() < 0.35 ? { actor: e, kind: "shove", target: t } : h.shoot();
  } },
  hunterE: { plan: (b, e, t, h) => {
    const sp = b.alive(b.foes(e)).find(x => x.spotted > 0);
    if (!sp && b.rand() < 0.5) return { actor: e, kind: "spot", target: t };
    return h.shoot(sp || t);
  } },
  obsCtrl: { plan: (b, e, t, h) => {
    const al = b.alive(b.foes(e)).filter(u => !u.lockNext && u.skills && u.skills.length);
    return al.length && b.rand() < 0.4 ? { actor: e, kind: "jam", target: b.pick(al) } : h.shoot();
  } },
  sentry: { plan: (b, e, t, h) => { e.cycle++; return e.cycle % 3 === 0 ? { actor: e, kind: "reload" } : { actor: e, kind: "lmg", targets: h.two() }; } },
  // OBSIDIAN Operator: 4割で貫通射撃(援護防御・盾・挑発を無視)
  obsOp: { plan: (b, e, t, h) => b.rand() < 0.4 ? { actor: e, kind: "pshot", target: t } : h.shoot() },
  // OBSIDIAN Breacher: 35%で閃光弾(相手のガードを崩し、次のターンもガード不能に)
  obsBr: { plan: (b, e, t, h) => b.rand() < 0.35 ? { actor: e, kind: "breach", target: t } : h.shoot() },
  // OBSIDIAN Shield: 司令官をかばう(guardOf)。3割で遮蔽
  shieldman: { plan: (b, e, t, h) => { if (e.empowered) { e.empowered = false; return { ...h.shoot(), boost: 2 }; } return b.rand() < 0.3 ? { actor: e, kind: "cover" } : h.shoot(); } },
  // OBSIDIAN Gunner: 制圧掃射か射撃。司令官に強化されたターンは威力2倍(予告される)
  gunner: { plan: (b, e, t, h) => {
    const boost = e.empowered ? 2 : 1; e.empowered = false;
    return b.rand() < 0.45 ? { actor: e, kind: "lmg", targets: h.two(), boost } : { ...h.shoot(), boost };
  } },
  // Commander Vorne
  vorne: { plan: (b, e, t, h) => {
    const subs = b.alive(b.enemies).filter(x => x.ai === "shieldman" || x.ai === "gunner");
    if (subs.length) { // 第1段階: 1ターンおきに部下へ強化命令
      e.cycle++;
      if (e.cycle % 2 === 1) { const g = subs.find(x => x.ai === "gunner") || subs[0]; return { actor: e, kind: "empower", target: g }; }
      return h.shoot();
    }
    if (!e.p2) { e.p2 = true; e.artIn = 0; } // 第2段階: 砲撃要請(2ターン後)→通信妨害→砲撃、を繰り返す
    if (e.artIn === 1) { e.artIn = 0; const x = e.artT; e.artT = null; return { actor: e, kind: "art_strike", target: x && x.hp > 0 ? x : t }; }
    if (e.artIn === 2) { e.artIn = 1; const al = b.alive(b.foes(e)).filter(u => !u.lockNext); return b.rand() < 0.6 && al.length ? { actor: e, kind: "jam", target: b.pick(al) } : h.shoot(); }
    e.artT = t; e.artIn = 2; return { actor: e, kind: "art_call", target: t };
  } },
  // The Hounds の隊長: 1ターンおきに2連射で突撃。激昂すると毎ターン2連射しやすくなる
  rook: { onFriendDown: (b, e, v) => houndRage(b, e, v), plan: (b, e, t, h) => {
    e.cycle++;
    if (e.cycle % 2 === 0 || (e.rage && b.rand() < 0.6)) return { actor: e, kind: "dtap", target: t };
    return h.shoot();
  } },
  // The Hounds の砲手: グレネードランチャーを装填(予告)して全体攻撃
  mortar: { onFriendDown: (b, e, v) => houndRage(b, e, v), plan: (b, e, t, h) => {
    if (e.nadeNext) { e.nadeNext = false; return { actor: e, kind: "nade" }; }
    if (b.rand() < (e.rage ? 0.55 : 0.35)) { e.nadeNext = true; return { actor: e, kind: "nade_prep", gl: true }; }
    return h.shoot();
  } },
  zealot: { plan: (b, e, t) => ({ actor: e, kind: "stab", target: t }) },
  garrison: { plan: (b, e, t, h) => { if (!b.raidT || b.raidT.hp <= 0) b.raidT = t; return h.shoot(b.raidT); } },
  deserter: { plan: (b, e, t, h) => {
    if (e.nadeNext) { e.nadeNext = false; return { actor: e, kind: "nade" }; }
    if (b.rand() < 0.25) { e.nadeNext = true; return { actor: e, kind: "nade_prep", gl: true }; }
    return { ...h.shoot(), heavy: CFG.enemyHeavy && b.rand() < 0.4 };
  } },
  gguard: { plan: (b, e, t, h) => b.orderT && b.orderT.hp > 0 ? { ...h.shoot(b.orderT), boost: 1.3 } : h.shoot() },
  borov: { plan: (b, e, t, h) => { e.cycle++; return e.cycle % 2 === 0 ? { actor: e, kind: "mg" } : h.shoot(); } },
  strak: { plan: (b, e, t, h) => {
    e.cycle++; const c = e.cycle % 3;
    if (c === 2) { e.batT = t; return { actor: e, kind: "baton_prep", target: t }; }
    if (c === 0) return { actor: e, kind: "baton", target: e.batT && e.batT.hp > 0 ? e.batT : t };
    return h.shoot();
  } },
  hammerhead: { plan: (b, e, t) => {
    if (e.hp < e.max * 0.5) { if (!e.rage) { e.rage = true; } return { actor: e, kind: "hammer", target: t, rage: true }; }
    e.cycle++;
    if (e.cycle % 2 === 1) { e.rushT = t; e.exposed = true; return { actor: e, kind: "rush", target: t }; }
    e.exposed = false; return { actor: e, kind: "hammer", target: e.rushT && e.rushT.hp > 0 ? e.rushT : t };
  } },
  rex: { plan: (b, e, t, h) => {
    if (e.nadeNext) { e.nadeNext = false; return { actor: e, kind: "nade" }; }
    const r = b.rand();
    if (r < 0.45) return { actor: e, kind: "lmg", targets: h.two() };
    if (r < 0.65) { e.nadeNext = true; return { actor: e, kind: "nade_prep" }; }
    return h.shoot();
  } },
  grom: { plan: (b, e, t, h) => {
    e.cycle++;
    const guards = b.alive(b.enemies).filter(x => x.ai === "gguard");
    if (e.cycle % 2 === 1 && guards.length) { b.orderT = t; return { actor: e, kind: "order", target: t }; }
    return guards.length ? h.shoot() : (b.rand() < 0.4 ? { actor: e, kind: "cover" } : h.shoot());
  } },
  ven: { plan: (b, e, t, h) => {
    if (!e.selfStim && e.hp < e.max * 0.4) { e.selfStim = true; return { actor: e, kind: "selfstim" }; }
    const hurt = b.alive(b.enemies).filter(x => x.hp < x.max - 40).sort((p, q) => p.hp / p.max - q.hp / q.max)[0];
    const r = b.rand();
    if (hurt && r < 0.45) return { actor: e, kind: "patch", target: hurt };
    if (r < 0.6 && b.alive(b.enemies).some(x => x !== e)) return { actor: e, kind: "stimG" };
    return h.shoot();
  } },
  // ---- v2.8 のボス ----
  // 聖歌隊のリセル: 聖歌隊員が歌うたびに「讃歌」が溜まり、3ターンごとの高い声(全体)が強くなる。隊員がいなくなると自分で歌う
  choir: { plan: (b, e) => ({ actor: e, kind: "sing" }) },
  lisel: { plan: (b, e, t, h) => {
    e.cycle++; const solo = !b.alive(b.enemies).some(x => x.ai === "choir");
    if (e.cycle % 3 === 0) return { actor: e, kind: "highNote" };
    if (solo) return { actor: e, kind: "sing", self: true };
    return h.shoot();
  }, endTurn: (b, e) => { if (!e.recalled && e.hp < e.max * 0.5) { e.recalled = true; spawnE(b, "choir", "聖歌隊員(戻)"); b.say("聖歌隊員が戻ってきた", "warn"); } } },
  // 吊るされたエリク: 縄で揺れて、近づくターン(被ダメ+25%・蹴り)と遠ざかるターン(被ダメ半減・縄で封じる)を繰り返す。HPが4割を切ると縄が切れて落ちる
  eric: { plan: (b, e, t, h) => {
    e.exposed = false;
    if (!e.fallen && e.hp < e.max * 0.5) { e.fallen = true; return { actor: e, kind: "ropeSnap" }; }
    if (e.fallen) { e.exposed = true; return { actor: e, kind: "dtap", target: t }; }
    e.cycle++;
    if (e.cycle % 2 === 1) return [{ actor: e, kind: "swingFar" }, { actor: e, kind: "noose", target: t }];
    e.exposed = true; return { actor: e, kind: "kick", target: t };
  } },
  // 焚書官: 本を焼いてスキルを封じ、火を広げる。4ターン目から書庫に火が回り、毎ターン全員が焼かれる。写字生は焚書官の傷を写して直す
  scribe: { plan: (b, e, t, h) => { const bo = b.alive(b.enemies).find(x => x.ai === "burner"); return bo && bo.hp < bo.max - 30 && b.rand() < 0.7 ? { actor: e, kind: "copy", target: bo } : h.shoot(); } },
  burner: { plan: (b, e, t, h) => {
    if (!e.allBurnt && e.hp < e.max * 0.5) { e.allBurnt = true; e.burnNext = true; return { actor: e, kind: "burnAll_prep" }; }
    if (e.burnNext) { e.burnNext = false; return { actor: e, kind: "burnAll" }; }
    e.cycle++;
    const al = b.alive(b.foes(e)).filter(u => !u.lockNext);
    if (e.cycle % 2 === 1 && al.length) return { actor: e, kind: "burnBook", target: b.pick(al) };
    return h.shoot();
  }, endTurn: (b, e) => {
    if (b.turn < 4) { if (b.turn === 3) b.say("書庫の奥で、火が棚を移り始めた", "warn"); return; }
    const d = 4 + 2 * (b.turn - 4); b.say(`書庫の火が回る(全員に${d})`, "warn");
    for (const u of b.alive(b.party)) b.hit({ name: "火", side: "enemy", id: "fire" }, u, d, false, false, false, { noArmor: true });
  } },
  // 罪食い: 味方がスキルを使うたびに罪が溜まる。3ターンごとの贖い(全体)は罪の数だけ重くなり、罪は消える。ほかのターンは噛みついて血を啜る
  sinEater: { plan: (b, e, t, h) => {
    e.cycle++;
    if (e.cycle % 3 === 0) return { actor: e, kind: "atone" };
    return b.rand() < 0.7 ? { actor: e, kind: "devour", target: t } : h.shoot();
  }, endTurn: (b, e) => { const n = b.stats.skills - (e.skSeen || 0); e.skSeen = b.stats.skills; if (n > 0) { e.sins = (e.sins || 0) + n * (e.hp < e.max * 0.5 ? 2 : 1); b.say(`罪食いの罪が溜まる(${e.sins})`, "warn"); } } },
  // 白き簒奪者アウレル: 近衛と白い弩を従える。2ターンおきに味方の強化と守りを奪って自分の力にする。部下が倒れると前に出て、投石の合図と冠の一撃
  usurper: { plan: (b, e, t, h) => {
    e.cycle++;
    const subs = b.alive(b.enemies).filter(x => x !== e);
    if (e.cycle % 3 === 0) return { actor: e, kind: "usurp" };
    if (subs.length) { if (e.cycle % 2 === 1) { const g = subs.find(x => x.ai === "gunner") || subs[0]; return { actor: e, kind: "empower", target: g }; } return h.shoot(); }
    if (e.artIn === 1) { e.artIn = 0; const x = e.artT; e.artT = null; return { actor: e, kind: "art_strike", target: x && x.hp > 0 ? x : t }; }
    if (!e.artIn) { e.artT = t; e.artIn = 1; return [{ actor: e, kind: "art_call", target: t }, { ...h.shoot(), heavy: true }]; }
    return h.shoot();
  } },
  // 礎の巨人: 遅いが重い。踏みしめる→段を持ち上げる→天梯を叩く(全体・次のターンAP-2)の3拍子。叩いた後は膝をついて隙だらけ。HPが半分を切ると2拍子になる
  giant: { plan: (b, e, t, h) => {
    e.exposed = false;
    if (e.knee) { e.knee = false; e.exposed = true; return { actor: e, kind: "kneel" }; }
    e.cycle++; const fast = e.hp < e.max * 0.5, c = fast ? e.cycle % 2 : e.cycle % 3;
    if (c === 0) { e.knee = true; return { actor: e, kind: "stairSmash" }; }
    if ((fast && c === 1) || (!fast && c === 2)) return { actor: e, kind: "stairLift" };
    return { actor: e, kind: "stomp", target: t };
  } },
  // 双子のルカ: 片方が守り、片方が攻めるのを毎ターン入れ替える。片方が倒れると、残った方が2ターンかけて呼び戻す
  luca: { onFriendDown: (b, e, v) => { if (v.ai === "luca" && v !== e && !v.revived) { e.reviveT = 2; e.reviveOf = v; b.say(`${e.name} が ${v.name} の名を呼んだ`, "warn"); } },
    plan: (b, e, t, h) => {
      if (e.reviveOf && e.reviveOf.hp <= 0) { e.reviveT--; if (e.reviveT <= 0) { const v = e.reviveOf; e.reviveOf = null; return { actor: e, kind: "inherit", target: v }; } return { actor: e, kind: "callName", n: e.reviveT }; }
      e.reviveOf = null;
      const pair = b.alive(b.enemies).find(x => x.ai === "luca" && x !== e);
      const atk = !pair || (b.turn % 2 === 0) === (e.twin === "lucaB");
      if (!atk) return b.rand() < 0.6 ? { actor: e, kind: "twinGuard", target: pair } : h.shoot();
      return b.rand() < 0.5 ? { actor: e, kind: "dtap", target: t } : { ...h.shoot(), heavy: true };
    } },
  // 鳥葬のアガタ: 啄み鳥を呼び、いちばん弱った味方を鳥葬にする(HPが3割以下なら倒れる。ガードで防げる)
  crow: { plan: (b, e, t) => ({ actor: e, kind: "peck", target: t }) },
  agata: { plan: (b, e, t, h) => {
    e.cycle++;
    const crows = b.alive(b.enemies).filter(x => x.ai === "crow").length;
    if (e.cycle % 4 === 1 && crows < 3) return { actor: e, kind: "callCrows" };
    if (e.cycle % 4 === 3 || (e.hp < e.max * 0.5 && b.rand() < 0.3)) { const w = b.alive(b.foes(e)).sort((x, y) => x.hp / x.max - y.hp / y.max)[0]; return { actor: e, kind: "skyBurial", target: w }; }
    return h.shoot();
  } },
};
// 戦闘の途中で敵を1体呼ぶ
function spawnE(b, id, name) {
  const d = ENEMIES[id], nid = "e" + b.enemies.length;
  const e = { ...d, id: nid, side: "enemy", max: d.hp, bonus: 0, cycle: 0, mark: 0, markV: 0, armorMax: d.armor || 0, name: name || d.name };
  b.enemies.push(e); return e;
}

// ---- 敵の行動(kind ごと) ----
// act(b, u, a): 実行 / show(b, a): 表示 {t:短い, l:ログ説明, warn:0/1/2} / threat(b, a, u): 味方uが狙われているか
// pri(b, a): 優先度の上書き(-1で最後、2で最初) / text(b, a): 詳しい表示(PC版)
// 使い手 u が味方でも動くよう、相手側は b.foes(u)、自分側は b.friends(u) で取る(傀儡などに転用できる)
const ACTIONS = {
  // ---- v2.8 のボスの行動 ----
  sing: {
    act: (b, u, a) => { b.hymn = (b.hymn || 0) + (a.self ? 2 : 1); b.say(`${u.name} が歌う(讃歌${b.hymn})`, "warn"); },
    show: (b, a) => ({ t: `歌う(讃歌+${a.self ? 2 : 1})`, l: `歌う。讃歌が溜まるほど、リセルの高い声が強くなる(今${b.hymn || 0})`, warn: 1 }),
  },
  highNote: {
    act: (b, u) => { const n = b.hymn || 0; b.hymn = 0; b.say(`${u.name} の高い声!`, "warn"); b.fx({ k: "shake" }); for (const t of b.alive(b.foes(u))) b.hit(u, t, 14 + 6 * n + u.bonus, false); },
    show: (b, a) => ({ t: `高い声!全体`, l: `高い声が響く!全体に${14 + 6 * (b.hymn || 0)}。聖歌隊員を倒すと弱まる`, warn: 2 }),
  },
  swingFar: {
    pri: () => 2,
    act: (b, u) => { u.inCover = true; b.say(`${u.name} が揺れて遠ざかる`); },
    show: () => ({ t: "遠ざかる(被ダメ半減)", l: "縄で揺れて遠ざかる。このターンは被ダメ半減", warn: 0 }),
  },
  noose: {
    act: (b, u, a) => { if (a.target.hp > 0 && !a.target.guard) { a.target.lockNext = true; b.say(`${u.name} の縄が ${a.target.name} に絡んだ(次はスキル不可)`, "warn"); b.deb(a.target.id); } else b.say(`${u.name} の縄は払われた`, "miss"); },
    show: (b, a) => ({ t: `縄→${a.target.name}`, l: `${a.target.name}に縄を投げる。次のターン、スキルが使えない。ガードで払える`, warn: 1 }),
    threat: (b, a, u) => a.target === u,
  },
  kick: {
    act: (b, u, a) => { if (a.target.hp <= 0) { b.say(`${u.name} の蹴りは空を切った`, "miss"); return; } b.say(`${u.name} が揺れ戻って蹴った!`, "warn"); b.hit(u, a.target, Math.round((u.atk + u.bonus) * 2), true); },
    show: (b, a) => ({ t: `蹴り→${a.target.name}(隙)`, l: `揺れ戻って${a.target.name}を蹴る(${Math.round(a.actor.atk * 2)})。近づくので被ダメ+25%`, warn: 1 }),
    threat: (b, a, u) => a.target === u,
  },
  ropeSnap: {
    act: (b, u) => { u.bonus += 10; u.exposed = true; b.say(`縄が切れ、${u.name} が落ちてきた(攻撃+10)`, "warn"); b.fx({ k: "shake" }); },
    show: () => ({ t: "縄が切れる", l: "縄が切れる。落ちてからは、毎ターン二連撃。隙だらけ(被ダメ+25%)", warn: 2 }),
  },
  copy: {
    act: (b, u, a) => { if (a.target.hp > 0) { const hh = Math.min(30, a.target.max - a.target.hp); a.target.hp += hh; b.say(`${u.name} が頁を写した(${a.target.name} HP+${hh})`, "warn"); b.fx({ k: "heal", id: a.target.id, hp: a.target.hp }); } },
    show: (b, a) => ({ t: `写す→${a.target.name}`, l: `${a.target.name}の傷を写して直す(HP+30)`, warn: 1 }),
  },
  burnBook: {
    act: (b, u, a) => { const t = a.target; if (t.hp <= 0) { b.say(`${u.name} の火は届かなかった`, "miss"); return; } b.say(`${u.name} が ${t.name} の本を焼いた!`, "warn"); const v = b.hit(u, t, u.atk + u.bonus, true); if (v && v.hp > 0) { v.lockNext = true; b.inflict(v, "bleed"); b.deb(v.id); } },
    show: (b, a) => ({ t: `焚書→${a.target.name}`, l: `${a.target.name}の本を焼く。当たると出血、次のターンはスキル不可`, warn: 1 }),
    threat: (b, a, u) => a.target === u,
  },
  burnAll_prep: {
    act: (b, u) => b.say(`${u.name} が棚ごと火を放とうとしている`, "warn"),
    show: () => ({ t: "棚に火を放つ構え", l: "書庫ごと焼く構え。次のターンに全体へ大きな火", warn: 1 }),
  },
  burnAll: {
    act: (b, u) => { b.say(`${u.name} が書庫に火を放った!`, "warn"); b.fx({ k: "shake" }); for (const t of b.alive(b.foes(u))) { const v = b.hit(u, t, 40 + u.bonus, false); if (v && v.hp > 0) b.inflict(v, "bleed"); } },
    show: () => ({ t: "書庫を焼く!全体", l: "書庫に火が放たれる!全体に40+出血。ガードで半減", warn: 2 }),
  },
  atone: {
    act: (b, u) => { const n = u.sins || 0; u.sins = 0; b.say(`${u.name} の贖い!(罪${n})`, "warn"); b.fx({ k: "shake" }); for (const t of b.alive(b.foes(u))) b.hit(u, t, 12 + 5 * Math.min(n, 30) + u.bonus, false); },
    show: (b, a) => ({ t: `贖い!全体(罪${a.actor.sins || 0})`, l: `罪の数だけ重い贖い。全体に${12 + 5 * Math.min(a.actor.sins || 0, 30)}。スキルを使うと罪が溜まる`, warn: 2 }),
  },
  devour: {
    act: (b, u, a) => { if (a.target.hp <= 0) { b.say(`${u.name} は空を噛んだ`, "miss"); return; } b.say(`${u.name} が噛みついた!`, "warn"); const h0 = a.target.hp; b.hit(u, a.target, u.atk + u.bonus, true); const d = Math.max(0, h0 - a.target.hp), hh = Math.min(d, u.max - u.hp); if (hh > 0) { u.hp += hh; b.say(`${u.name} が血を啜った(HP+${hh})`, "warn"); b.fx({ k: "heal", id: u.id, hp: u.hp }); } },
    show: (b, a) => ({ t: `噛みつき→${a.target.name}`, l: `${a.target.name}に噛みつき、与えた分だけHPを戻す`, warn: 1 }),
    threat: (b, a, u) => a.target === u,
  },
  usurp: {
    pri: () => 2,
    act: (b, u) => { let n = 0; for (const x of b.alive(b.foes(u))) { if ((x.buff && x.buff > 1) || x.buffNext) { n++; x.buff = 0; x.buffNext = 0; } if (x.cut > 0 || x.cutNext) { n++; x.cut = 0; x.cutNext = 0; } }
      if (n) { u.bonus += 3 * n; b.say(`${u.name} が強化と守りを奪った(攻撃+${3 * n})`, "warn"); } else b.say(`${u.name} は奪うものがなかった`, "miss"); },
    show: () => ({ t: "簒奪(強化を奪う)", l: "先に動く。味方の与ダメ強化と被ダメ減を消し、1つにつき攻撃+3", warn: 2 }),
  },
  kneel: {
    act: (b, u) => b.say(`${u.name} が膝をついている`),
    show: () => ({ t: "膝をつく(被ダメ+25%)", l: "叩いた反動で膝をついている。攻撃してこない。隙だらけ", warn: 0 }),
  },
  stomp: {
    act: (b, u, a) => { if (a.target.hp <= 0) { b.say(`${u.name} の足は段を踏んだ`, "miss"); return; } b.say(`${u.name} が踏みしめた!`, "warn"); const v = b.hit(u, a.target, Math.round((u.atk + u.bonus) * 1.5), true); if (v && v.hp > 0 && b.rand() < 0.4) b.inflict(v, "fract"); },
    show: (b, a) => ({ t: `踏みしめる→${a.target.name}`, l: `${a.target.name}を踏みしめる(${Math.round(a.actor.atk * 1.5)})。骨折することがある`, warn: 1 }),
    threat: (b, a, u) => a.target === u,
  },
  stairLift: {
    act: (b, u) => b.say(`${u.name} が段を持ち上げた`, "warn"),
    show: () => ({ t: "段を持ち上げる", l: "段を持ち上げる。次のターン、天梯を叩く(全体)", warn: 1 }),
  },
  stairSmash: {
    act: (b, u) => { b.say(`${u.name} が天梯を叩いた!`, "warn"); b.fx({ k: "shake" }); for (const t of b.alive(b.foes(u))) b.hit(u, t, 54 + u.bonus, false); b.apNext = (b.apNext || 0) - 2; b.say("段が揺れる(次のターンAP-2)", "warn"); },
    show: () => ({ t: "天梯を叩く!全体", l: "天梯を叩く!全体に54、次のターンAP-2。ガードで半減", warn: 2 }),
  },
  twinGuard: {
    pri: () => 2,
    act: (b, u, a) => { if (a.target && a.target.hp > 0) { addCut(a.target, 0.5); b.say(`${u.name} が ${a.target.name} の前に立った`, "warn"); b.fx({ k: "guard", id: a.target.id }); } },
    show: (b, a) => ({ t: `${a.target.name}を守る`, l: `先に動く。このターン、${a.target.name}の被ダメ半減`, warn: 0 }),
  },
  callName: {
    act: (b, u, a) => b.say(`${u.name} が名を呼んでいる(あと${a.n})`, "warn"),
    show: (b, a) => ({ t: `名を呼ぶ(あと${a.n})`, l: `倒れた片割れの名を呼んでいる。あと${a.n}ターンで呼び戻す`, warn: 1 }),
  },
  inherit: {
    act: (b, u, a) => { const v = a.target; if (!v || v.hp > 0) return; v.hp = Math.round(v.max * 0.4); v.revived = true; v.escaped = false; b.say(`${v.name} が呼び戻された(HP${v.hp})`, "warn"); b.fx({ k: "heal", id: v.id, hp: v.hp }); },
    show: (b, a) => ({ t: `呼び戻す→${a.target.name}`, l: `${a.target.name}をHP4割で呼び戻す(一度だけ)。先に倒せば止められる`, warn: 2 }),
  },
  callCrows: {
    act: (b, u) => { for (let k = 0; k < 2 && b.alive(b.enemies).filter(x => x.ai === "crow").length < 3; k++) spawnE(b, "crow", "啄み鳥" + "一二三四五六七八"[b.enemies.filter(x => x.ai === "crow").length % 8]); b.say(`${u.name} が鳥を呼んだ`, "warn"); },
    show: () => ({ t: "鳥を呼ぶ", l: "啄み鳥を2羽呼ぶ(3羽まで)", warn: 1 }),
  },
  peck: {
    act: (b, u, a) => { if (a.target.hp <= 0) { b.say(`${u.name} は獲物を見失った`, "miss"); return; } const v = b.hit(u, a.target, u.atk + u.bonus, true); if (v && v.hp > 0 && b.rand() < 0.3) b.inflict(v, "bleed"); },
    show: (b, a) => ({ t: `啄む→${a.target.name}`, l: `いちばん弱った${a.target.name}を啄む`, warn: 0 }),
    threat: (b, a, u) => a.target === u,
  },
  skyBurial: {
    act: (b, u, a) => { const t = a.target; if (!t || t.hp <= 0) { b.say(`${u.name} は空を見上げた`, "miss"); return; }
      if (!t.guard && t.hp <= t.max * 0.25) { b.say(`${u.name} の鳥葬!${t.name} は鳥に運ばれた`, "warn"); b.fx({ k: "shake" }); b.hit(u, t, t.hp + 999, true, false, true, { noArmor: true }); return; }
      b.say(`${u.name} の鳥葬!`, "warn"); b.hit(u, t, Math.round((u.atk + u.bonus) * 1.4), true); },
    show: (b, a) => ({ t: `鳥葬→${a.target.name}`, l: `${a.target.name}を鳥葬にする。HPが25%以下なら倒れる。ガードで防げる`, warn: 2 }),
    threat: (b, a, u) => a.target === u,
  },
  shoot: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} の攻撃は空振り`, "miss"); return; }
      if (a.heavy) b.say(`${u.name} の渾身の一撃!`, "warn");
      const v = b.hit(u, a.target, Math.round((u.atk + u.bonus) * (a.heavy ? 2 : 1) * (a.boost || 1)), true);
      if (v && a.heavy) b.inflict(v, "bleed");
    },
    show: (b, a) => { const hs = b.reveal || b.has("headset"); return { t: `→${a.target.name}${hs && a.heavy ? " 集中" : ""}${a.boost >= 2 ? " ×2" : ""}`, warn: (hs && a.heavy) || a.boost >= 2 ? 1 : 0 }; },
    text: (b, a) => b.reveal ? `→ ${a.target.name} に${a.heavy ? "【渾身】" : "通常攻撃"} ${(a.actor.atk + a.actor.bonus) * (a.heavy ? 2 : 1)}` : "→ " + b.intentShort(a).t,
    threat: (b, a, u) => a.target === u,
  },
  buff: {
    act: (b, u, a) => { if (a.target.hp > 0) { a.target.bonus += 6; b.say(`${u.name} が ${a.target.name} を励ました(+6)`, "warn"); } },
    show: (b, a) => ({ t: b.reveal ? `→${a.target.name}を支援` : "???", warn: 0 }),
  },
  charge: { act: (b, u) => b.say(`${u.name} は狙いを定めている……`, "warn"), show: () => ({ t: "何か準備中…", warn: 1 }) },
  flee: {
    pri: () => -1, // 逃走は全員の行動が終わってから
    act: (b, u) => { u.hp = 0; u.escaped = true; b.stats.escaped = (b.stats.escaped || 0) + 1; b.say(`${u.name} は逃げ出した(戦利品が減る)`, "miss"); b.fx({ k: "down", id: u.id, hp: 0 }); },
    show: () => ({ t: "逃走(被ダメ半減)", l: `逃げようとしている。攻撃はしてこないが、物陰を伝うので被ダメージ半減。ターンの最後までに倒さないと逃げられ、報酬-${FLEE_PENALTY}銀片`, warn: 1 }),
  },
  cover: {
    pri: (b, a) => a.actor.side === "enemy" ? 2 : undefined,
    act: (b, u) => { u.inCover = true; b.say(`${u.name} は物陰に入った`); b.fx({ k: "guard", id: u.id }); },
    show: () => ({ t: "物陰(被ダメ半減)", l: "物陰に入る。このターンは被ダメージ半減", warn: 0 }),
  },
  medkit: {
    act: (b, u) => { const h = Math.min(35, u.max - u.hp); u.hp += h; b.say(`${u.name} は自分を治療した(HP+${h})`, "warn"); b.fx({ k: "heal", id: u.id, hp: u.hp }); },
    show: () => ({ t: "自己治療", l: "自分を治療しようとしている(HP+35)", warn: 1 }),
  },
  nade_prep: {
    act: (b, u) => b.say(`${u.name} が火壺に火を移した!`, "warn"),
    show: (b, a) => ({ t: a.gl ? "焙烙を構える" : "火壺に点火", l: a.gl ? "焙烙を構えた。次のターンに全体攻撃" : "火壺に火を移した。次のターンに全体攻撃", warn: 1 }),
  },
  nade: {
    act: (b, u) => { b.say(`${u.name} の火壺!`, "warn"); b.fx({ k: "shake" }); for (const t of b.alive(b.foes(u))) { const v = b.hit(u, t, u.nade, false); if (v && b.rand() < 0.25) b.inflict(v, "fract"); } },
    show: (b, a) => ({ t: `火壺!全体`, l: `火壺が飛んでくる!全体に${a.actor.nade}`, warn: 2 }),
  },
  aim: {
    act: (b, u, a) => { u.aimT = a.target; u.aimDmg = 0; b.say(`${u.name} は弓を引き絞っている…`, "warn"); },
    show: (b, a) => ({ t: b.reveal ? `狙い→${a.target.name}` : "狙い中(相手不明)", l: `弓を引き絞っている。次のターンに射る(${b.reveal ? "狙いは" + a.target.name : "狙いは不明"})。${a.actor.breakAt || 15}ダメージで狙いが外れる`, warn: 1 }),
  },
  snipe: {
    act: (b, u) => {
      if (!u.aimT) { b.say(`${u.name} は狙いを外され、射てなかった`, "miss"); return; }
      const t = u.aimT; u.aimT = null; u.justSniped = true;
      if (t.hp <= 0) { b.say(`${u.name} の矢は空を切った`, "miss"); return; }
      b.say(`${u.name} の一矢!`, "warn");
      const v = b.hit(u, t, u.snipe + u.bonus, true); if (v) b.inflict(v, "bleed");
    },
    show: (b, a) => ({ t: b.reveal ? `一矢!→${a.target.name}` : "一矢!(相手不明)", l: `矢が来る!${a.actor.snipe}ダメージ(${b.reveal ? a.target.name : "狙いは不明"})`, warn: 2 }),
    threat: (b, a, u) => b.reveal && a.target === u,
  },
  gp_aim: {
    act: (b, u, a) => b.say(`${u.name} が杖を ${a.target.name} へ振り上げた`, "warn"),
    show: (b, a) => ({ t: `杖→${a.target.name}`, l: `杖を${a.target.name}へ振り上げた。次のターンに${a.actor.gp}ダメージ`, warn: 1 }),
  },
  gp_fire: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} の杖は空を切った`, "miss"); return; }
      b.say(`${u.name} の杖が振り下ろされた!`, "warn"); b.fx({ k: "shake" });
      const v = b.hit(u, a.target, u.gp + u.bonus, true); if (v) b.inflict(v, "bleed");
    },
    show: (b, a) => ({ t: `杖!→${a.target.name}`, l: `杖が${a.target.name}を打ち据える!${a.actor.gp}ダメージ`, warn: 2 }),
    threat: (b, a, u) => a.target === u,
  },
  wait: { act: () => {} },
  dtap: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} の攻撃は空振り`, "miss"); return; }
      b.say(`${u.name} の二連撃!`, "warn");
      for (let k = 0; k < 2 && a.target.hp > 0; k++) b.hit(u, a.target, u.atk + u.bonus, true);
    },
    show: (b, a) => ({ t: `二連撃→${a.target.name}`, l: `${a.target.name}に二連撃(${a.actor.atk}×2)`, warn: 1 }),
    threat: (b, a, u) => a.target === u,
  },
  stab: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} は獲物を見失った`, "miss"); return; }
      b.say(`${u.name} が闇から飛び出した!`, "warn");
      const v = b.hit(u, a.target, u.atk + u.bonus, true); if (v) b.inflict(v, "bleed");
    },
    show: (b, a) => ({ t: b.reveal ? `刃→${a.target.name}` : "???(忍び寄る)", l: b.reveal ? `刃で${a.target.name}を刺す(出血)` : "闇に紛れて忍び寄っている(狙い不明、刺されると出血)", warn: b.reveal ? 1 : 0 }),
    threat: (b, a, u) => b.reveal && a.target === u,
  },
  mg: {
    act: (b, u) => {
      const jam = u.suppressed || u.staggered || u.dazed;
      b.say(`${u.name} の大弩!${jam ? "(足止めで乱れた)" : ""}`, "warn"); b.fx({ k: "shake" });
      for (const t of b.alive(b.foes(u))) b.hit(u, t, Math.round((u.mg + u.bonus) * (jam ? 0.5 : 1)), false);
    },
    show: (b, a) => ({ t: "大弩!全体", l: `据えた大弩で全体に${a.actor.mg}。足止め・体当たり・目潰しで半減できる`, warn: 2 }),
  },
  baton_prep: {
    act: (b, u) => b.say(`${u.name} が箒を構えた`, "warn"),
    show: (b, a) => ({ t: `箒→${a.target.name}`, l: `箒を構えて${a.target.name}に迫る。次のターン、${a.actor.baton}ダメージ+気絶(ガードで気絶を防げる)`, warn: 1 }),
  },
  baton: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} の箒は空を切った`, "miss"); return; }
      b.say(`${u.name} の箒!`, "warn");
      const v = b.hit(u, a.target, u.baton + u.bonus, true);
      if (v && v.side === "ally" && v.hp > 0 && !v.guard) { v.stunNext = true; b.say(`${v.name} は気絶した(次は動けない)`, "warn"); b.deb(v.id); }
    },
    show: (b, a) => ({ t: `箒!→${a.target.name}`, l: `箒が${a.target.name}を打つ!${a.actor.baton}+気絶(ガードで防げる)`, warn: 2 }),
    threat: (b, a, u) => a.target === u,
  },
  rush: {
    act: (b, u, a) => b.say(`${u.name} が ${a.target.name} へ突進!`, "warn"),
    show: (b, a) => ({ t: `突進→${a.target.name}`, l: `${a.target.name}に向かって突進してくる。次のターンに槌。突進中は隙だらけ(被ダメ+25%)`, warn: 1 }),
  },
  hammer: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} の槌は床を砕いた`, "miss"); return; }
      b.say(`${u.name} の槌!`, "warn"); b.fx({ k: "shake" });
      const v = b.hit(u, a.target, u.hammer + u.bonus, true); if (v && b.rand() < 0.5) b.inflict(v, "fract");
    },
    show: (b, a) => ({ t: `槌!→${a.target.name}`, l: `槌が${a.target.name}に振り下ろされる!${a.actor.hammer}${a.rage ? "(激昂して毎ターン振り回す)" : ""}`, warn: 2 }),
    threat: (b, a, u) => a.target === u,
  },
  lmg: {
    act: (b, u, a) => {
      b.say(`${u.name} の薙ぎ撃ち!`, "warn");
      for (const t of a.targets) if (t.hp > 0) { const v = b.hit(u, t, (18 + u.bonus) * (a.boost || 1), true); if (v && v.side === "ally" && !v.guard && v.hp > 0) { v.supNext = true; b.say(`${v.name} は足止めされた`, "warn"); b.deb(v.id); } }
    },
    show: (b, a) => ({ t: `薙ぎ撃ち${a.boost > 1 ? "×2" : ""}→${a.targets.map(t => t.name).join("・")}`, l: `連弩で${a.targets.map(t => t.name).join("・")}を薙ぎ撃つ。当たると次のターンの行動が最後に回る(ガードで防げる)`, warn: 1 }),
    threat: (b, a, u) => a.targets.includes(u),
  },
  order: {
    act: (b, u, a) => b.say(`${u.name}「${a.target.name}を討て」`, "warn"),
    show: (b, a) => ({ t: `号令→${a.target.name}`, l: `号令。このターン、護衛全員が${a.target.name}を狙う(威力+30%)`, warn: 2 }),
  },
  patch: {
    act: (b, u, a) => { if (a.target.hp > 0) { const h = Math.min(50, a.target.max - a.target.hp); a.target.hp += h; b.say(`${u.name} が ${a.target.name} を治療(HP+${h})`, "warn"); b.fx({ k: "heal", id: a.target.id, hp: a.target.hp }); } },
    show: (b, a) => ({ t: `治療→${a.target.name}`, l: `${a.target.name}を治療しようとしている(HP+50)`, warn: 1 }),
  },
  stimG: {
    act: (b, u) => { for (const x of b.alive(b.friends(u))) if (x !== u) x.bonus += 8; b.say(`${u.name} が仲間に投薬(攻撃+8)`, "warn"); },
    show: () => ({ t: "仲間に投薬", l: "仲間に薬を飲ませようとしている(攻撃+8)", warn: 1 }),
  },
  selfstim: {
    act: (b, u) => { const h = Math.min(80, u.max - u.hp); u.hp += h; b.say(`${u.name} が自分に投薬(HP+${h})`, "warn"); b.fx({ k: "heal", id: u.id, hp: u.hp }); },
    show: () => ({ t: "自分に投薬", l: "自分に強い薬を打とうとしている(HP+80)", warn: 1 }),
  },
  // ---- v1.7 で追加した敵の行動 ----
  steal: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} は空振りした`, "miss"); return; }
      const v = b.hit(u, a.target, u.atk + u.bonus, true);
      if (v) { b.apNext = (b.apNext || 0) - 2; u.stole = true; b.say(`${u.name} が懐を探った(次ターンAP-2)`, "warn"); }
    },
    show: (b, a) => ({ t: `かすめ取り→${a.target.name}`, l: `${a.target.name}の懐を狙っている。当たると次のターンのAP-2。盗んだら逃げる`, warn: 1 }),
    threat: (b, a, u) => a.target === u,
  },
  mend: {
    act: (b, u, a) => { if (a.target.hp > 0) { const v = a.big ? 55 : 30, hh = Math.min(v, a.target.max - a.target.hp); a.target.hp += hh; b.say(`${u.name} が ${a.target.name} を縫った(HP+${hh})`, "warn"); b.fx({ k: "heal", id: a.target.id, hp: a.target.hp }); } },
    show: (b, a) => ({ t: `治療→${a.target.name}`, l: `${a.target.name}を手当てしようとしている(HP+${a.big ? 55 : 30})`, warn: 1 }),
  },
  bite: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} は獲物を見失った`, "miss"); return; }
      b.say(`${u.name} が飛びかかった!`, "warn");
      const v = b.hit(u, a.target, u.atk + u.bonus, true); if (v && v.hp > 0) { const w = b.hit(u, v, u.atk + u.bonus, true); if (w && b.rand() < 0.35) b.inflict(w, "bleed"); }
    },
    show: (b, a) => ({ t: `噛みつき×2→${a.target.name}`, l: `${a.target.name}に2回噛みつく(出血することがある)`, warn: 0 }),
    threat: (b, a, u) => a.target === u,
  },
  molotov_prep: {
    act: (b, u) => b.say(`${u.name} が油に火をつけた!`, "warn"),
    show: () => ({ t: "油に点火", l: "油に火をつけた。次のターンに全体攻撃(出血することがある)", warn: 1 }),
  },
  molotov: {
    act: (b, u) => { b.say(`${u.name} の火の油!`, "warn"); b.fx({ k: "shake" }); for (const t of b.alive(b.foes(u))) { const v = b.hit(u, t, u.nade + u.bonus, false); if (v && b.rand() < 0.3) b.inflict(v, "bleed"); } },
    show: (b, a) => ({ t: "火の油!全体", l: `火の油が浴びせられる!全体に${a.actor.nade}`, warn: 2 }),
  },
  callHelp: {
    act: (b, u) => {
      u.calls = (u.calls || 0) + 1;
      const d = ENEMIES.strayW, id = "e" + b.enemies.length;
      b.enemies.push({ ...d, id, side: "enemy", max: d.hp, bonus: 0, cycle: 0, mark: 0, markV: 0, armorMax: 0, name: "巡礼者(呼)" });
      b.say(`${u.name} の鐘で、巡礼者が来た`, "warn");
    },
    show: () => ({ t: "仲間を呼ぶ", l: "このターンの行動で仲間(巡礼者)を1体呼ぶ。行動する前に倒せば呼ばれない", warn: 1 }),
  },
  bodyblock: {
    pri: (b, a) => a.actor.side === "enemy" ? 2 : undefined,
    act: (b, u) => { for (const x of b.alive(b.enemies)) if (x !== u) addCut(x, 0.3); b.say(`${u.name} が仲間の盾になった(-30%)`, "warn"); b.fx({ k: "guard", id: u.id }); },
    show: () => ({ t: "仲間をかばう", l: "このターン、仲間の被ダメ-30%。先に動く", warn: 1 }),
  },
  sermon: {
    act: (b, u) => { for (const x of b.alive(b.enemies)) if (x !== u) x.bonus += 5; b.say(`${u.name} の錫杖が鳴る(仲間+5)`, "warn"); },
    show: () => ({ t: "錫杖(仲間の攻撃+)", l: "錫杖を鳴らして仲間を奮い立たせる。自分以外の敵の攻撃+5(戦闘中ずっと)", warn: 1 }),
  },
  setTrap: {
    act: (b, u) => { b.etrap = Math.max(b.etrap || 0, u.etrapV + u.bonus); b.say(`${u.name} が足元に罠を仕掛けた`, "warn"); },
    show: (b, a) => ({ t: "罠を仕掛ける", l: `罠を仕掛ける。このあと最初に動いた味方(ガード以外)が${a.actor.etrapV}ダメージ`, warn: 1 }),
  },
  jamAP: {
    act: (b, u) => { b.apNext = (b.apNext || 0) - 2; b.say(`${u.name} のまじない!次ターンAP-2`, "warn"); },
    show: () => ({ t: "まじない(AP-2)", l: "まじないをかける。次のターン、こちらのAPが2減る", warn: 1 }),
  },
  arm: {
    act: (b, u, a) => b.say(`${u.name} が壺を抱えて走り出した`, "warn"),
    show: (b, a) => ({ t: `自爆準備→${a.target.name}`, l: `次のターンに${a.target.name}めがけて自爆する(${a.actor.boom}ダメージ+周りにも)。先に倒せば止められる`, warn: 2 }),
  },
  boom: {
    act: (b, u, a) => {
      b.say(`${u.name} が自爆した!`, "warn"); b.fx({ k: "shake" });
      if (a.target.hp > 0) b.hit(u, a.target, u.boom + u.bonus, true);
      for (const x of b.alive(b.foes(u))) if (x !== a.target) b.hit(u, x, Math.round((u.boom + u.bonus) * 0.3), false);
      u.hp = 0; b.say(`${u.name} は跡形もなく吹き飛んだ`, "down"); b.fx({ k: "down", id: u.id, hp: 0 });
    },
    show: (b, a) => ({ t: `自爆!→${a.target.name}`, l: `${a.target.name}めがけて自爆する!`, warn: 2 }),
    threat: (b, a, u) => a.target === u,
  },
  shieldwall: {
    pri: (b, a) => a.actor.side === "enemy" ? 2 : undefined,
    act: (b, u) => { for (const x of b.alive(b.enemies)) addCut(x, x === u ? 0.2 : 0.4); b.say(`${u.name} が扉を立てた(仲間-40%)`, "warn"); b.fx({ k: "guard", id: u.id }); },
    show: () => ({ t: "扉の壁", l: "このターン、敵全員の被ダメージを減らす(仲間-40%・自分-20%)。先に動く", warn: 1 }),
  },
  shove: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} の突き飛ばしは空を切った`, "miss"); return; }
      const t = a.target; if (t.guard) { t.guard = false; b.say(`${t.name} のガードが崩された`, "warn"); }
      b.hit(u, t, u.atk + u.bonus, true);
    },
    show: (b, a) => ({ t: `突き飛ばし→${a.target.name}`, l: `${a.target.name}を扉で突き飛ばす。ガードしていても崩される`, warn: 1 }),
    threat: (b, a, u) => a.target === u,
  },
  spot: {
    act: (b, u, a) => { if (a.target.hp > 0) { a.target.spotted = 2; b.say(`${u.name} が ${a.target.name} を嗅ぎ付けた`, "warn"); b.deb(a.target.id); } },
    show: (b, a) => ({ t: `嗅ぎ付け→${a.target.name}`, l: `${a.target.name}を嗅ぎ付ける。2ターンの間、敵から受けるダメージ+30%`, warn: 1 }),
  },
  reload: {
    act: (b, u) => b.say(`${u.name} は弦を巻き上げている`),
    show: () => ({ t: "巻き上げ中", l: "弦を巻き上げていて攻撃してこない", warn: 0 }),
  },
  pshot: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} の攻撃は空振り`, "miss"); return; }
      b.say(`${u.name} の貫く一撃!`, "warn");
      b.hit(u, a.target, Math.round((u.atk + u.bonus) * 1.2), true, false, true);
    },
    show: (b, a) => ({ t: `貫く一撃→${a.target.name}`, l: `${a.target.name}を貫く一撃で狙う。庇う・大盾・名乗りでは守れない(ガードは効く)`, warn: 1 }),
    threat: (b, a, u) => a.target === u,
  },
  breach: {
    act: (b, u, a) => {
      if (a.target.hp <= 0) { b.say(`${u.name} の松明は空を切った`, "miss"); return; }
      b.say(`${u.name} が松明を振りかざした!`, "warn"); b.fx({ k: "shake" });
      const t = a.target;
      if (t.guard) { t.guard = false; b.say(`${t.name} のガードが崩された`, "warn"); }
      b.hit(u, t, 10, true);
      if (t.side === "ally" && t.hp > 0) { t.noGuardNext = true; b.say(`${t.name} は次のターンもガードできない`, "warn"); b.deb(t.id); }
    },
    show: (b, a) => ({ t: `松明→${a.target.name}`, l: `${a.target.name}に松明の光。ガードしていても崩され、次のターンもガードできなくなる`, warn: 1 }),
    threat: (b, a, u) => a.target === u,
  },
  empower: {
    act: (b, u, a) => { if (a.target.hp > 0) { a.target.empowered = true; b.say(`${u.name} の命。${a.target.name} 次は×2`, "warn"); } },
    show: (b, a) => ({ t: `命令→${a.target.name}`, l: `${a.target.name}に命令。次のターン、その攻撃は威力2倍になる`, warn: 1 }),
  },
  art_call: {
    act: (b, u, a) => b.say(`${u.name} が投石の合図をした`, "warn"),
    show: (b, a) => ({ t: `投石の合図→${a.target.name}`, l: `${a.target.name}へ投石の合図。2ターン後に${a.actor.art}ダメージの石が降る`, warn: 1 }),
  },
  art_strike: {
    act: (b, u, a) => {
      if (!a.target || a.target.hp <= 0) { b.say("石は誰もいない所に落ちた", "miss"); return; }
      b.say(`石が ${a.target.name} に降り注いだ!`, "warn"); b.fx({ k: "shake" });
      const v = b.hit(u, a.target, u.art + u.bonus, true); if (v && b.rand() < 0.5) b.inflict(v, "fract");
    },
    show: (b, a) => ({ t: `投石!→${a.target.name}`, l: `石が${a.target.name}に降り注ぐ!${a.actor.art}ダメージ`, warn: 2 }),
    threat: (b, a, u) => a.target === u,
  },
  jam: {
    act: (b, u, a) => { if (a.target.hp > 0) { a.target.lockNext = true; b.say(`${u.name} の封蝋!${a.target.name} 次はスキル不可`, "warn"); b.deb(a.target.id); } },
    show: (b, a) => ({ t: `封印→${a.target.name}`, l: `${a.target.name}に封蝋を押す。次のターン、そのキャラはスキルが使えない`, warn: 1 }),
  },
  spray: {
    act: (b, u, a) => { b.say(`${u.name} が前に出て暴れた!`, "warn"); for (const t of a.targets) if (t.hp > 0) b.hit(u, t, Math.round((u.atk + u.bonus) * 0.8), true); },
    show: (b, a) => ({ t: `乱撃→${a.targets.map(t => t.name).join("・")}`, warn: 1 }),
    threat: (b, a, u) => a.targets.includes(u),
  },
  blast: {
    act: (b, u) => {
      b.say(`${u.name} の大技!`, "warn"); b.fx({ k: "shake" });
      for (const t of b.alive(b.foes(u))) { const v = b.hit(u, t, u.blast + u.bonus, false); if (v && b.rand() < 0.35) b.inflict(v, "fract"); }
    },
    show: () => ({ t: "大技!全体", warn: 2 }),
  },
};

const ENCOUNTERS = [
  { name: "Stray 1体", ids: ["stray"] },
  { name: "Stray 2体(片方が非公開の支援)", ids: ["strayS", "vet"] },
  { name: "Stray 3体(弱ると逃げる)", ids: ["strayT", "strayT", "strayT"] },
  { name: "ARGUS 2体(弱った相手を狙う)", ids: ["argus", "argus"] },
  { name: "Stray Sniper + Stray(照準→狙撃)", ids: ["sniper", "strayW"] },
  { name: "ARGUS Heavy(装甲)", ids: ["argusH"] },
  { name: "ボス Zarev + 護衛2(Harbor Yard)", ids: ["zarev", "escort", "escort"] },
  { name: "ボス Borov(Main Street)", ids: ["borov", "escort", "sniper"] },
  { name: "ボス Warden Strak(Old Town)", ids: ["strak", "escort", "escort"] },
  { name: "ボス Mirash(North Woods)", ids: ["mirash", "escort", "escort"] },
  { name: "ボス Hammerhead(Plant No.7)", ids: ["hammerhead"] },
  { name: "ボス Rex(Ring Mall)", ids: ["rex"] },
  { name: "ボス The Hounds(North Cape)", ids: ["rook", "mortar", "kestrel"] },
  { name: "ボス Colonel Grom(Old Base)", ids: ["grom", "gguard", "gguard", "gguard"] },
  { name: "ボス Doktor Ven(Lakeside Resort)", ids: ["ven", "escort", "escort"] },
  { name: "VOLK 2体(2連射)", ids: ["volk", "volk"] },
  { name: "Zealot 3体(狙い不明・出血)", ids: ["zealot", "zealot", "zealot"] },
  { name: "Garrison 2体(装甲・同じ相手を狙う)", ids: ["garrison", "garrison"] },
  { name: "Deserter 2体(GL予告)", ids: ["deserter", "deserter"] },
  { name: "ボス Commander Vorne(Exodus Port)", ids: ["vorne", "shieldman", "gunner"] },
  { name: "OBSIDIAN 3人(貫通・閃光・狙撃)", ids: ["obsOp", "obsBr", "obsMk"] },
  { name: "S1新顔: Looter・Dog・Lookout", ids: ["looter", "dog", "lookout"] },
  { name: "S1新顔: Thrower・Brute・Medic", ids: ["thrower", "brute", "smedic"] },
  { name: "S2新顔: Preacher・Grenadier・Trapper", ids: ["preacher", "grenadier", "trapper"] },
  { name: "S2新顔: Jammer・Bomber・Smuggler", ids: ["jammer", "bomber", "smuggler"] },
  { name: "S3新顔: Medic・Sapper・Riot・Hunter", ids: ["gmedic", "sapper", "riot", "hunter"] },
  { name: "S4新顔: Controller・Sentry", ids: ["obsCtrl", "sentry", "obsOp"] },
];

// ---- 簡易ボット(決め打ちの戦い方。先読みボットの数手先の読みにも使う) ----
const Bots = (() => {
  const tg = b => new Set(b.party.filter(u => b.threatened(u)));
  const blast = b => b.intents.some(a => ["blast", "nade", "mg"].includes(a.kind));
  const weak = b => b.alive(b.enemies).reduce((m, e) => e.hp < m.hp ? e : m);
  const has = (u, s) => u.skills.includes(s);
  const atk = (u, b) => ({ actor: u, kind: "attack", target: weak(b) });
  const sk = (u, s, target) => ({ actor: u, kind: "skill", skill: s, target });
  const c = (u, s) => skOf(u, s).cost;
  const lowest = al => al.reduce((m, x) => x.hp / x.max < m.hp / m.max ? x : m);
  return {
    "全員攻撃": b => b.alive(b.party).map(u => atk(u, b)),
    "軽いスキル連打": b => {
      let ap = b.ap; const al = b.alive(b.party);
      return al.map(u => {
        if (has(u, "shot") && ap >= c(u, "shot")) { ap -= c(u, "shot"); return sk(u, "shot", weak(b)); }
        if (has(u, "aid") && ap >= 2) { const low = lowest(al); if (low.hp <= low.max * 0.7) { ap -= 2; return sk(u, "aid", low); } }
        if (has(u, "mark") && ap >= 1) { ap -= 1; return sk(u, "mark", weak(b)); }
        return atk(u, b);
      });
    },
    "守り重視": b => {
      const T = tg(b), bl = blast(b); let ap = b.ap;
      const al = b.alive(b.party);
      const tank = al.find(u => has(u, "cover"));
      let covered = null;
      if (tank && !bl && ap >= c(tank, "cover")) covered = [...T].find(u => u !== tank) || null;
      return al.map(u => {
        if (bl) return { actor: u, kind: "guard" };
        if (u === tank && covered) { ap -= c(u, "cover"); return sk(u, "cover", covered); }
        if (T.has(u)) return { actor: u, kind: "guard" };
        if (has(u, "cure") && ap >= c(u, "cure")) { const bad = al.find(x => x.bleed || x.fract); if (bad) { ap -= c(u, "cure"); return sk(u, "cure", bad); } }
        if (has(u, "aid") && ap >= 2) { const low = lowest(al); if (low.hp <= low.max * 0.55) { ap -= 2; return sk(u, "aid", low); } }
        if (has(u, "shot") && ap >= 2) { ap -= 2; return sk(u, "shot", weak(b)); }
        return atk(u, b);
      });
    },
    "溜めて大技": b => {
      const T = tg(b), bl = blast(b); let ap = b.ap;
      const al = b.alive(b.party);
      const acts = new Map();
      const tank = al.find(u => has(u, "shield")), rec = al.find(u => has(u, "smoke"));
      if (bl && tank && ap >= c(tank, "shield")) { acts.set(tank, sk(tank, "shield")); ap -= c(tank, "shield"); }
      else if (bl && rec && ap >= c(rec, "smoke")) { acts.set(rec, sk(rec, "smoke")); ap -= c(rec, "smoke"); }
      const sup = al.find(u => has(u, "stim") || has(u, "cure") || has(u, "aid"));
      const missing = al.reduce((s, x) => s + x.max - x.hp, 0);
      if (sup && has(sup, "stim") && missing >= 90 && ap >= 4) { acts.set(sup, sk(sup, "stim")); ap -= 4; }
      else if (sup && has(sup, "cure") && ap >= c(sup, "cure")) { const bad = al.find(x => x.bleed || x.fract); if (bad) { acts.set(sup, sk(sup, "cure", bad)); ap -= c(sup, "cure"); } }
      if (sup && !acts.has(sup) && has(sup, "aid") && ap >= 2) { const low = lowest(al); if (low.hp <= low.max * 0.45) { acts.set(sup, sk(sup, "aid", low)); ap -= 2; } }
      const as = al.find(u => has(u, "burst"));
      if (as && !acts.has(as) && ap >= 5 && !(bl && !acts.size)) { acts.set(as, sk(as, "burst", weak(b))); ap -= 5; }
      else if (as && !acts.has(as) && !has(as, "burst") && has(as, "shot") && ap >= 2) { acts.set(as, sk(as, "shot", weak(b))); ap -= 2; }
      if (rec && !acts.has(rec) && has(rec, "mark") && ap >= 1 && acts.has(as)) { acts.set(rec, sk(rec, "mark", weak(b))); ap -= 1; }
      const safe = [...acts.values()].some(a => a.skill === "shield" || a.skill === "smoke");
      return al.map(u => acts.get(u) || (!safe && (T.has(u) || bl) ? { actor: u, kind: "guard" } : atk(u, b)));
    },
  };
})();
Bots["先読み"] = b => Smart.decide(b);
// どのボットも、作戦を立てる前に消耗品を(条件に合えば)その場で使う
// ボット用: 行動を使わないスキル(狙い澄まし)は、APに余裕があれば作戦の前に使う
function autoFree(b) {
  for (const u of b.alive(b.party)) for (const id of u.skills) {
    if (!SKILLS[id].free || !b.canFree(u, id)) continue;
    const c = skOf(u, id).cost; if (c === 0 || b.ap - c >= 2) b.useFree(u, id);
  }
}
for (const k of Object.keys(Bots)) { const f = Bots[k]; Bots[k] = b => { autoItem(b); autoFree(b); return b.result ? [] : f(b); }; }

// ---- 先読みボットの設定 ----
Smart.OPT.rollout = "溜めて大技";
// 見えていない情報を、世界ごとに仮定し直す
Smart.OPT.resample = c => {
  if (c.reveal) return;
  for (const a of c.intents) {
    if (a.kind === "shoot" && !c.has("headset")) a.heavy = CFG.enemyHeavy && c.rand() < 0.3;
    if (a.kind === "aim" || a.kind === "snipe") { const t = c.pick(c.alive(c.party)); a.target = t; if (a.kind === "snipe") a.actor.aimT = t; }
    if (a.kind === "stab") a.target = c.pick(c.alive(c.party));
    if (a.kind === "buff" || (a.actor.ai === "buffer" && a.kind === "shoot")) {
      const others = c.alive(c.enemies).filter(x => x !== a.actor);
      if (others.length && c.rand() < 0.4) { a.kind = "buff"; a.target = c.pick(others); }
      else { a.kind = "shoot"; a.target = c.pick(c.alive(c.party)); a.heavy = CFG.enemyHeavy && c.rand() < 0.3; }
    }
  }
};
Smart.OPT.scoreExtra = c => -((c.stats.escaped || 0) * FLEE_PENALTY * 1.2);

// 画面用: この味方が砲撃の目標になっているか(要請から着弾までずっと見せる)
function artilleryOn(b, u) { return b.enemies.some(e => e.hp > 0 && e.artT === u && e.artIn > 0); }

const CFG_DEFAULT = { ...CFG, party: [...CFG.party] };
