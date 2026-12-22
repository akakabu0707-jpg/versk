// ---------- 状態 ----------
const SAVE = "thr-kai-save";
let R = null, screen = "title", logIdx = 0;
let sel = {}, ci = -1;        // 今ターンの行動(role -> 行動)と、いま選んでいる人
let view = null, playing = false; // 解決の再生中に出す途中の状態
const persist = () => { if (!R) return; try { if (!["over", "clear"].includes(R.phase)) localStorage.setItem(SAVE, JSON.stringify(R)); else localStorage.removeItem(SAVE); } catch (e) {} };
// 保存データは戦闘とランで3人・所持品が別物になるので、つなぎ直す
function loadSave() { try { const r = JSON.parse(localStorage.getItem(SAVE) || "null"); if (!r || r.v !== 1) return null; if (r.battle) { r.battle.party = r.party; r.battle.items = r.items; r.battle.relics = r.relics; } return r; } catch (e) { return null; } }
const B = () => R && R.battle;
const TIER = { c: "コモン", u: "アンコモン", r: "レア", s: "初期" };
const member = r => R.party.find(u => u.role === r);

// 行動ボタンに出す短い説明。全文は「状態」と報酬の画面
const n = (u, s) => Math.round(u.atk * K.SK[s.id].v(s));
const g = s => K.SK[s.id].g(s);
const SHORT = {
  smash: (s, u) => `敵に${n(u, s)}`, behead: (s, u) => `敵に${n(u, s)}・HP半分以下なら3倍`, sweep: (s, u) => `敵全体に${n(u, s)}`, flurry: (s, u) => `敵に${n(u, s)}×${K.SK.flurry.n(s)}`,
  saw: (s, u) => `敵に${n(u, s)}・出血+${K.SK.saw.bl(s)}`, gouge: (s, u) => `敵に${n(u, s)}・残りの出血を今すべて`, brace: () => "次のターン与ダメ2倍", reckless: (s, u) => `敵に${n(u, s)}・自分のHP-15`,
  oath: s => `HP-12・次のターンAP+${K.SK.oath.ap(s)}`, vanguard: (s, u) => `先制・敵に${n(u, s)}`, huntMark: (s, u) => `敵に${n(u, s)}・印を付ける`, executioner: (s, u) => `敵に${n(u, s)}・印を割る`,
  lend: s => `先制・味方に守り+${g(s)}`, order: () => "次のターンAP+3", inspire: s => `先制・味方の与ダメ+${K.SK.inspire.m(s)}%`, wardAll: s => `先制・全員に守り+${g(s)}`,
  suture: s => `味方のHP+${K.SK.suture.h(s)}・出血を止める`, markS: s => `敵に印${s.up ? "・割れたとき2倍" : ""}`, blind: s => `先制・敵の与ダメ半分${s.up ? "(2ターン)" : ""}`, poison: s => `先制・味方の攻撃に出血+${K.SK.poison.bl(s)}`,
  trip: s => `先制・敵を骨折(${K.SK.trip.n(s)}ターン)`, rally: s => `倒れた味方をHP${K.SK.rally.h(s)}で起こす`, deepMark: () => "敵全員に印",
  cover: s => `先制・味方を庇う・守り+${g(s)}`, taunt: s => `先制・単体攻撃を集める・守り+${g(s)}`, bigShield: () => "先制・全攻撃を肩代わり・守り+30", riposte: s => `先制・集めて返す・守り+${g(s)}`,
  ironWall: s => `先制・守り+${g(s)}`, bash: s => `敵に、張った守り${s.up ? "の1.5倍" : "の合計"}`, grudge: s => `先制・守り+12・受けた分を次に乗せる`, stand: s => `先制・守り+${g(s)}・次も+${g(s)}`, bulwark: () => "先制・守り+25・受けた分を持ち越す",
};

// ---------- HUD(左=味方、右=敵) ----------
const bar = u => `<span class="bar"><i style="width:calc(${Math.max(0, u.hp) / u.max * 100}% - 2px)"></i></span>`;
const spent = () => Object.values(sel).reduce((s, a) => s + K.actCost(B(), a), 0);
function actText(a) {
  const b = B(), t = a.t ? K.unit(b, a.t) : null, to = t ? `→${t.name}` : "";
  return a.k === "guard" ? "ガード" : a.k === "attack" ? `攻撃${to}` : a.k === "wait" ? "動けない" : K.skName(K.unit(b, a.u).skills[a.s]) + to;
}
function hudAlly(u) {
  const b = B(), live = b && !playing && !b.result;
  const st = [];
  if (b && u.hp > 0) {
    if (playing && view.acting === u.id) st.push(`<span class="actl">行動</span>`);
    if (u.block > 0) st.push(`<span class="cy">守り${u.block}</span>`);
    if (u.bleed > 0) st.push(`<span class="red">出血${u.bleed}</span>`);
    if (u.brace) st.push(`<span class="yl">与ダメ2倍</span>`);
    if (u.grudge) st.push(`<span class="yl">返し+${u.grudge}</span>`);
    if (live && u.stun) st.push(`<span class="red">動けない</span>`);
    else if (live && sel[u.role]) st.push(`<span class="cy">${esc(actText(sel[u.role]))}</span>`);
    else if (live && b.intents.some(a => a.t === u.id && ["atk", "aim"].includes(a.k))) st.push(`<span class="red">狙われている</span>`);
  }
  if (!b) st.push(`<span class="dim">技${u.skills.length}/${K.SKILL_CAP}</span>`);
  const now = live && ci >= 0 && R.party[ci].id === u.id;
  return `<div class="u ${u.hp <= 0 ? "dead" : ""} ${now ? "now" : ""} ${playing && view.acting === u.id ? "acting" : ""}"><div class="n"><b>${esc(u.name)}</b><span>${Math.max(0, u.hp)}${b && PREF.gfx ? "" : `/${u.max}`}</span></div>${bar(u)}<div class="x">${st.join(" ")}</div></div>`;
}
function hudEnemy(e) {
  const b = B(), dead = e.hp <= 0, tg = [];
  if (!dead) {
    if (playing && view.acting === e.id) tg.push(`<span class="actl">行動</span>`);
    const it = !playing && !b.result && b.intents.find(a => a.e === e.id);
    if (it) tg.push(`<span class="${it.big || ["aim", "prep"].includes(it.k) ? "red blink" : ["atk", "atk2", "all"].includes(it.k) ? "red" : ""}">${esc(K.intentText(b, it))}</span>`);
    if (e.armor > 0) tg.push(`<span class="dim">鎧${e.armor}</span>`);
    if (e.block > 0) tg.push(`<span class="dim">守り${e.block}</span>`);
    if (e.mark) tg.push(`<span class="yl">印${e.mark.acc}/${e.mark.cap}・残り${e.mark.t}</span>`);
    if (e.bleed > 0) tg.push(`<span class="red">出血${e.bleed}</span>`);
    if (e.fract > 0) tg.push(`<span class="cy">骨折${e.fract}</span>`);
    if (e.blind > 0) tg.push(`<span class="cy">目潰し${e.blind}</span>`);
    if (e.buff > 0) tg.push(`<span class="dim">攻+${e.buff}</span>`);
  } else if (e.fled) tg.push("逃げた");
  return `<div class="u en ${dead ? "dead" : ""} ${playing && view.acting === e.id ? "acting" : ""}"><div class="n"><b>${esc(e.name)}</b><span>${Math.max(0, e.hp)}</span></div>${bar(e)}<div class="x">${tg.join(" ")}</div></div>`;
}
// 戦闘の舞台: 左に味方、右に敵。絵は中央で向き合い、文字は外側
const SPR_OF = { A: "a_atk", S: "a_sup", T: "a_tank", strayW: "e_pilgrim", strayS: "e_pilgrim", dog: "e_dog", argus: "e_crow", argusH: "e_crow", strak: "e_sion" };
function spr(k, cls) { const x = SPRITES[SPR_OF[k]]; return x ? `<img class="sp ${cls}" src="${x[0]}" style="width:${x[1] * 2}px;height:${x[2] * 2}px" alt="">` : `<span class="sp"></span>`; }
function stage(s) {
  const es = s.enemies.length > 3 ? s.enemies.filter(e => e.hp > 0) : s.enemies;
  const act = u => playing && view.acting === u.id ? "go" : "";
  return `<div class="stage"><div class="side">${s.party.map((u, i) => `<div class="st al p${i} ${act(u)}">${hudAlly(u)}${spr(u.role, u.hp <= 0 ? "fall" : "")}</div>`).join("")}</div>
    <div class="side">${es.map((e, i) => `<div class="st er p${i} ${act(e)}">${spr(e.key, e.hp <= 0 ? "gone" : "")}${hudEnemy(e)}</div>`).join("")}</div></div>`;
}
function hud() {
  const h = $("hud");
  if (!R) { h.innerHTML = `<div class="ttl"><b>THRONELESS</b><span>改修版 試作・第一層のみ・数値は仮</span></div>`; return; }
  const b = B(), loc = `<span class="loc"><span class="lay">第一層</span><span class="map">${esc(R.boss.map)}</span></span>`;
  if (b) {
    const s = playing ? view : b, ap = s.ap, free = playing ? ap : ap - spent();
    const units = PREF.gfx ? stage(s) : `<div class="cols ${s.enemies.length >= 3 ? "many" : ""}"><div><div class="colh">味方</div>${s.party.map(hudAlly).join("")}</div><div><div class="colh e">敵</div>${s.enemies.map(hudEnemy).join("")}</div></div>`;
    h.innerHTML = `<div class="hl">${loc}<span class="apl">AP <span class="tally">${"<s></s>".repeat(Math.max(0, free))}${"<s class=u></s>".repeat(Math.max(0, ap - free))}${"<s class=o></s>".repeat(Math.max(0, 9 - ap))}</span><span class="apn">${free}/9</span></span></div>${units}`;
    return;
  }
  h.innerHTML = `<div class="hl">${loc}<span class="gold">${R.step >= K.STEPS ? "ボス" : `${Math.min(R.step + 1, K.STEPS)}/${K.STEPS}`}　銀片 ${R.gold}</span></div>
    <div class="cols"><div>${R.party.map(hudAlly).join("")}</div><div class="rl"><span class="dim">ボス: ${esc(R.boss.name)}</span><br>${R.relics.map(r => `<span class="cy">◇${esc(K.RELICS[r].name)}</span>`).join("<br>") || "<span class=dim>レリックなし</span>"}<br>${R.items.map(k => esc(K.ITEMS[k].name)).join("・")}</div></div>`;
}

// ---------- メニュー ----------
let ops = [];
function menu(title, list) {
  ops = list; persist();
  // 並べ方: card=2列、mini=横一列の小さいボタン、ほかは1列
  const btn = (o, i) => `<button class="op ${o.cls || ""} ${o.lay || ""}" data-i="${i}" ${o.dis ? "disabled" : ""}><b>${o.ap != null ? `<span class="ap">${o.ap}</span>` : ""}${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ""}</button>`;
  let html = "", grp = null, buf = "";
  const close = () => { if (buf) html += grp ? `<div class="${grp}">${buf}</div>` : buf; buf = ""; };
  list.forEach((o, i) => { const w = o.lay === "card" ? "hand" : o.lay === "mini" ? "row" : null; if (w !== grp) { close(); grp = w; } buf += btn(o, i); });
  close();
  $("menu").innerHTML = `<div class="mt">${esc(title)}</div><div class="ops">${html}</div>`;
  menuS.bottom(); logS.bottom();
}
let lock = false;
$("menu").addEventListener("click", e => {
  const b = e.target.closest(".op"); if (!b || b.disabled || lock) return;
  const o = ops[+b.dataset.i]; if (!o.keep) flush();
  if (!PREF.fx) return o.go();
  lock = true; b.classList.add("pressed"); setTimeout(() => { lock = false; o.go(); }, 70);
});
document.addEventListener("keydown", e => { if (e.key === " ") { e.preventDefault(); flush(); } });

// ---------- タイトル ----------
function title() {
  R = null; screen = "title"; sel = {}; ci = -1; hud();
  const sv = loadSave();
  menu("", [
    { label: "遊び方", go: howto },
    { label: "設定", sub: `画面効果 ${PREF.fx ? "あり" : "なし"}・文字送り ${PREF.speed ? "あり" : "なし"}`, go: settings },
    { label: "登る", sub: sv ? "新しく始める(保存中の続きは消える)" : "第一層に挑む", cls: sv ? "" : "main", go: start },
    ...(sv ? [{ label: "続きから", sub: `第一層 ${Math.max(1, sv.step)}/${K.STEPS} HP${sv.party.map(u => Math.max(0, u.hp)).join("・")}`, cls: "main", go: () => { R = sv; ageLog(); print("続きから", "head"); if (R.battle) logIdx = R.battle.log.length; route(); } }] : []),
  ]);
}
function settings() {
  menu("設定", [{ label: "戻る", go: title },
    { label: `画面効果: ${PREF.fx ? "あり" : "なし"}`, go: () => { PREF.fx = !PREF.fx; savePref(); $("dev").classList.toggle("fx", !!PREF.fx); settings(); } },
    { label: `文字送り: ${PREF.speed ? "あり" : "なし"}`, go: () => { PREF.speed = PREF.speed ? 0 : 14; savePref(); settings(); } },
    { label: `戦闘の絵: ${PREF.gfx ? "あり" : "なし"}`, go: () => { PREF.gfx = !PREF.gfx; savePref(); settings(); } }]);
}
function howto() {
  ageLog();
  print("遊び方", "head");
  print("毎ターンAP+3(9まで溜まる)。3人の行動を決めると、先制、速度の順に動く。");
  print("守り: 攻撃を量で受ける。超えた分だけHPが減り、次のターンの始めに消える。");
  print("ガード: 自分に守りを張る。自分への単体攻撃を受けるとAP+1。");
  print(`印: 付けた敵が受けたダメージを溜める。最大HPの${Math.round(K.MARK_CAP * 100)}%溜まると割れて、その1.5倍を与える。3ターンで消える。`);
  print("出血: ターンの終わりに、重ねた数だけHPが減る。毎ターン1つ減る。");
  print("骨折: 最後に動く。");
  print("倒れた味方は、戦闘に勝てばHP1で起きる。");
  menu("遊び方", [{ label: "戻る", go: title }]);
}
function start() {
  R = K.newRun((Math.random() * 1e9) | 0);
  ageLog(); print("第一層", "head"); print(`この層の主は、${R.boss.name}だという。`);
  route();
}
function route() {
  if (!R) return title();
  ({ map, battle: battleView, reward, rest, trader, over: end, clear: end })[R.phase]();
}

// ---------- 状態を見る ----------
const statusOp = () => ({ label: "状態を見る", sub: "技・レリック・消耗品", go: () => { showStatus(); route(); } });
function showStatus() {
  print("状態", "head");
  for (const u of R.party) {
    print(`${u.name} HP${Math.max(0, u.hp)}/${u.max} 攻撃${u.atk} 速度${u.spd}`, "sys");
    for (const s of u.skills) print(`[${K.skCost(s)}]${K.skName(s)}: ${K.skDesc(s, u)}`, "dim");
  }
  for (const r of R.relics) print(`◇${K.RELICS[r].name}: ${K.RELICS[r].t}`, "heal");
  for (const k of R.items) print(`${K.ITEMS[k].name}: ${K.ITEMS[k].t}`, "dim");
}

// ---------- 地図 ----------
function map() {
  screen = "map"; hud();
  print(`${R.step + 1}/${K.STEPS} 次の行き先を選ぶ。`, "dim");
  menu("行き先", [statusOp(), ...R.nodes.map((x, i) => ({ label: x.t === "boss" ? `ボス: ${R.boss.name}` : K.NODE_NAME[x.t], sub: ({ battle: "技を1つ覚える", elite: "レリック2択+技", rest: "HP+30%か、技の強化", trader: "銀片で買う", boss: "第一層の主" })[x.t], cls: x.t === "boss" ? "main" : "",
    go: () => { K.choose(R, i); print(`> ${K.NODE_NAME[x.t]}`, "sys"); if (R.phase === "battle") { ageLog(); logIdx = 0; } route(); } }))]);
}

// ---------- 戦闘 ----------
function drain() { const b = B(); while (b && logIdx < b.log.length) { const l = b.log[logIdx++]; print(l.t, LOGCLS[l.cls] ?? ""); } }
const canAct = u => u.hp > 0 && !u.stun;
const nextIdx = from => { for (let i = from + 1; i < R.party.length; i++) if (canAct(R.party[i])) return i; return -1; };
const prevIdx = from => { for (let i = from - 1; i >= 0; i--) if (canAct(R.party[i])) return i; return -1; };
function battleView() {
  screen = "battle"; const b = B(); drain();
  if (b.result) { hud(); return menu("戦闘終了", [{ label: b.result === "win" ? "戦利品へ" : "結果へ", cls: "main", go: () => { K.endBattle(R); route(); } }]); }
  sel = {}; ci = nextIdx(-1);
  if (ci < 0) { hud(); return menu("動ける者がいない", [{ label: "ターンを進める", cls: "main", go: execute }]); }
  actMenu();
}
function actMenu() {
  hud();
  const b = B(), u = R.party[ci], free = b.ap - spent();
  const cards = u.skills.map((s, i) => { const d = K.SK[s.id], c = K.skCost(s), used = d.lim ? d.lim - (b.used[u.id + s.id] || 0) : null;
    return { lay: "card", ap: c, label: K.skName(s), sub: SHORT[s.id](s, u) + (used != null ? `(残り${used})` : ""), dis: c > free || !K.skillUsable(b, u, i), go: () => pickT({ u: u.id, k: "skill", s: i }, d.tgt, K.skName(s)) }; });
  const back = prevIdx(ci);
  const gd = Math.round(K.ROLES[u.role].guard * (R.relics.includes("studs") ? 1.5 : 1));
  menu(`${u.name} の行動`, [...cards,
    { lay: "card", label: "攻撃", sub: `敵に${u.atk + (R.relics.includes("whet") ? 6 : 0)}`, go: () => pickT({ u: u.id, k: "attack" }, "enemy", "攻撃") },
    { lay: "card", label: "ガード", sub: `先制・守り+${gd}`, go: () => setAct({ u: u.id, k: "guard" }) },
    { lay: "mini", label: "戻る", dis: back < 0, go: () => { ci = back; delete sel[R.party[ci].role]; actMenu(); } },
    { lay: "mini", label: "状態", go: () => { showStatus(); actMenu(); } },
    { lay: "mini", label: `消耗品${b.items.length}`, dis: !b.items.length || b.itemT === b.turn, go: itemMenu }]);
}
const tName = t => ({ label: t.name, sub: t.side === "enemy" ? `HP${t.hp}${t.armor ? ` 鎧${t.armor}` : ""}${t.mark ? ` 印${t.mark.acc}/${t.mark.cap}` : ""}${t.bleed ? ` 出血${t.bleed}` : ""}` : `HP${t.hp}/${t.max}${t.block ? ` 守り${t.block}` : ""}`, cls: t.side === "enemy" ? "warn" : "" });
function pool(tgt, u) { const b = B(); return tgt === "enemy" ? K.alive(b.enemies) : tgt === "ally" ? K.alive(b.party) : tgt === "other" ? K.alive(b.party).filter(x => x !== u) : tgt === "down" ? b.party.filter(x => x.hp <= 0) : null; }
function pickT(act, tgt, name) {
  const p = pool(tgt, R.party[ci]);
  if (!p) return setAct(act);
  if (tgt === "enemy" && p.length === 1) return setAct({ ...act, t: p[0].id });
  menu(`${name} の対象`, [...p.map(t => ({ lay: "card", ...tName(t), go: () => setAct({ ...act, t: t.id }) })), { lay: "mini", label: "戻る", go: actMenu }]);
}
function setAct(a) { sel[R.party[ci].role] = a; ci = nextIdx(ci); ci < 0 ? execute() : actMenu(); }
function itemMenu() {
  const b = B(), use = (i, t) => { if (K.useItem(b, i, t)) { drain(); hud(); b.result ? battleView() : actMenu(); } };
  menu("消耗品(1ターンに1個)", [{ label: "戻る", go: actMenu }, ...b.items.map((k, i) => { const it = K.ITEMS[k], p = pool(it.tgt);
    return { label: it.name, sub: it.t, dis: !!p && !p.length, go: () => p ? menu(`${it.name} の対象`, [...p.map(t => ({ lay: "card", ...tName(t), go: () => use(i, t.id) })), { lay: "mini", label: "戻る", go: itemMenu }]) : use(i) }; })]);
}
// 解決: 結果は一度に出し、ログを1行ずつ流しながらHPを追いつかせる
const copy = b => JSON.parse(JSON.stringify({ party: b.party, enemies: b.enemies, ap: b.ap, acting: b.acting || null }));
function execute() {
  const b = B(), acts = Object.values(sel);
  flush(); ageLog();
  view = copy(b); playing = true; hud();
  const snaps = [];
  K.onSay = (bb, l) => snaps.push([l, copy(bb)]);
  try { K.resolve(b, acts); } finally { K.onSay = null; }
  logIdx = b.log.length; sel = {}; ci = -1;
  menu("", [{ label: "早送り", go: () => {} }]);
  snaps.forEach(([l, s], i) => { const nx = snaps[i + 1]; print(l.t, LOGCLS[l.cls] ?? "", () => { view = s; hud(); }, nx && nx[1].acting !== s.acting ? 220 : 60); });
  after(() => { playing = false; view = null; battleView(); });
}

// ---------- 戦利品 ----------
const skOp = (id, extra) => { const s = { id, up: 0 }, u = member(K.SK[id].role); return { ap: K.skCost(s), label: `${K.SK[id].name}【${TIER[K.SK[id].r]}】`, sub: `${u.name}: ${K.skDesc(s, u)}`, ...extra }; };
// 覚える。4つ埋まっていれば、忘れる技を選ばせる
function learnFlow(id, back, done) {
  const u = member(K.SK[id].role);
  if (u.skills.length < K.SKILL_CAP) return done(null);
  menu(`${K.SK[id].name}の代わりに忘れる技`, [...u.skills.map((s, i) => ({ lay: "card", ap: K.skCost(s), label: K.skName(s), sub: SHORT[s.id](s, u), go: () => done(i) })), { lay: "mini", label: "戻る", go: back }]);
}
function reward() {
  screen = "reward"; hud(); const rw = R.reward;
  if (!rw.shown) { rw.shown = true; print(`銀片+${rw.gold}`, "sys"); if (rw.item) print(`${K.ITEMS[rw.item].name}を拾った。`, "sys"); }
  if (rw.relics && rw.relics.length) return menu("レリックを1つ選ぶ", [statusOp(), { label: "受け取らない", go: () => { rw.relics = null; reward(); } },
    ...rw.relics.map(r => ({ label: `◇${K.RELICS[r].name}【${TIER[K.RELICS[r].tier]}】`, sub: K.RELICS[r].t, go: () => { R.relics.push(r); print(`◇${K.RELICS[r].name}を手に入れた。`, "heal"); rw.relics = null; reward(); } }))]);
  menu("技を1つ覚える", [statusOp(), { label: "見送る", go: () => { K.finishReward(R); route(); } },
    ...rw.skills.map(id => skOp(id, { go: () => learnFlow(id, reward, i => { K.learn(R, id, i); print(`${member(K.SK[id].role).name}は${K.SK[id].name}を覚えた。`, "sys"); K.finishReward(R); route(); }) }))]);
}

// ---------- 焚き火 ----------
function rest() {
  screen = "rest"; hud();
  print("焚き火の跡がある。", "dim");
  menu("焚き火", [statusOp(), { label: "休む", sub: "全員のHP+30%", go: () => { K.restHeal(R); print("少し眠った。", "heal"); route(); } },
    { label: "技を磨く", sub: "技を1つ強化する", dis: !R.party.some(u => u.skills.some(s => !s.up)), go: upgradeMenu }]);
}
function upgradeMenu() {
  const l = [];
  for (const u of R.party) u.skills.forEach((s, i) => { if (!s.up) { const x = { id: s.id, up: 1 }; l.push({ lay: "card", ap: K.skCost(x), label: K.skName(x), sub: SHORT[s.id](x, u), go: () => { K.upgrade(R, u.role, i); print(`${u.name}の${K.skName(x)}`, "sys"); K.finishReward(R); route(); } }); } });
  menu("強化する技(強化後の数字)", [...l, { lay: "mini", label: "戻る", go: rest }]);
}

// ---------- 行商人 ----------
function trader() {
  screen = "trader"; hud(); const gs = R.shop.goods;
  menu(`行商人 銀片${R.gold}`, [statusOp(), { label: "立ち去る", go: () => { K.finishReward(R); route(); } },
    ...gs.map((x, i) => {
      const l = x.k === "relic" ? { label: `◇${K.RELICS[x.id].name}`, sub: K.RELICS[x.id].t } : x.k === "item" ? { label: K.ITEMS[x.id].name, sub: K.ITEMS[x.id].t } : x.k === "heal" ? { label: "手当て", sub: "全員のHP+20%" } : skOp(x.id);
      const ok = j => { K.buy(R, i, j); print(`${l.label.replace(/【.*】/, "")}を買った。`, "sys"); trader(); };
      return { ...l, label: `${l.label} ${x.sold ? "(売り切れ)" : x.price}`, dis: x.sold || R.gold < x.price || (x.k === "item" && R.items.length >= K.ITEM_CAP), go: () => x.k === "skill" ? learnFlow(x.id, trader, ok) : ok() };
    })]);
}

// ---------- 終わり ----------
function end() {
  const ok = R.phase === "clear"; hud();
  print(ok ? `${R.boss.name}を倒した。第一層を越えた。` : "全員、ここで倒れた。", ok ? "head" : "warn");
  print(`戦闘${R.stats.battles}回・無傷${R.stats.clean}回・強敵${R.stats.elites}回`, "dim");
  menu("終わり", [{ label: "タイトルへ", cls: "main", go: title }]);
}

window.__d = { get R() { return R; }, route, K };
title();
}
