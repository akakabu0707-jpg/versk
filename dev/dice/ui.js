{
// ===== THRONELESS ダイス版 試作: 画面 =====
const D = globalThis.DICE;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const textW = s => [...String(s)].reduce((w, c) => w + (c.charCodeAt(0) < 0x80 ? 0.5 : 1), 0);
const PREF = { fx: true, speed: 14 };
try { Object.assign(PREF, JSON.parse(localStorage.getItem("thr-dice-pref") || "{}")); } catch (e) {}
const savePref = () => { try { localStorage.setItem("thr-dice-pref", JSON.stringify(PREF)); } catch (e) {} };
$("dev").classList.toggle("fx", !!PREF.fx);

// ---------- スクロール ----------
function scroller(outer) {
  const max = () => Math.max(0, outer.scrollHeight - outer.clientHeight);
  const mark = () => outer.classList.toggle("more", max() - outer.scrollTop > 2);
  outer.addEventListener("scroll", mark, { passive: true });
  new ResizeObserver(mark).observe(outer); new ResizeObserver(mark).observe(outer.firstElementChild);
  return { get y() { return outer.scrollTop; }, set y(n) { outer.scrollTop = n; mark(); }, bottom() { outer.scrollTop = outer.scrollHeight; mark(); }, top() { outer.scrollTop = 0; mark(); } };
}
const hudS = scroller($("hudV")), logS = scroller($("logV")), menuS = scroller($("menuV"));

// ---------- ログ(1行は全角21文字まで。句読点で区切って次の行へ) ----------
const logEl = $("log"), queue = [];
let typing = false, skip = false;
const LINE_W = 21;
function splitLine(t) {
  if (textW(t) <= LINE_W) return [t];
  const out = []; let cur = "";
  const parts = t.match(/[(（]?[^。、・/(（]+[。、・/]?/g) || [t];
  for (const p of parts) {
    if (cur && textW(cur + p) > LINE_W) { out.push(cur); cur = ""; }
    if (textW(p) > LINE_W) { let s = p; while (textW(s) > LINE_W) { let i = 0, w = 0; for (const c of s) { w += textW(c); if (w > LINE_W) break; i += c.length; } out.push(s.slice(0, i)); s = s.slice(i); } cur = s; }
    else cur += p;
  }
  if (cur) out.push(cur);
  return out;
}
function print(t, cls = "") { for (const x of splitLine(String(t))) queue.push({ t: x, cls }); if (!typing) pump(); }
function pump() {
  const it = queue.shift();
  if (!it) { typing = false; skip = false; for (const c of logEl.querySelectorAll(".cur")) c.classList.remove("cur"); const l = logEl.lastElementChild; if (l) l.classList.add("cur"); return; }
  typing = true;
  const d = document.createElement("div"); d.className = "ln " + it.cls; logEl.appendChild(d);
  while (logEl.children.length > 240) logEl.firstChild.remove();
  if (skip || !PREF.speed) { d.textContent = it.t; logS.bottom(); return pump(); }
  let i = 0; const per = Math.max(2, Math.round(50 / PREF.speed * 2));
  const step = () => { if (skip) { d.textContent = it.t; logS.bottom(); return pump(); } i += per; d.textContent = it.t.slice(0, i); logS.bottom(); if (i < it.t.length) setTimeout(step, 50); else setTimeout(pump, PREF.speed * 2); };
  step();
}
const flush = () => { if (typing || queue.length) skip = true; };
const ageLog = () => { for (const c of logEl.children) c.classList.add("old"); };
$("logV").addEventListener("click", flush);
const LOGCLS = { head2: "head", turn: "head", hit: "", hurt: "hurt", heal: "heal", dim: "dim", skill: "skill", warn: "warn", down: "down", yaku: "sys" };

// ---------- 状態 ----------
const SAVE = "thr-dice-save";
let R = null, screen = "title", logIdx = 0, pend = null; // pend: 技を置く途中の選択(技→出目→相手)
const persist = () => { try { if (R && !["over", "clear"].includes(R.phase)) localStorage.setItem(SAVE, JSON.stringify(R)); else localStorage.removeItem(SAVE); } catch (e) {} };
function loadSave() { try { const r = JSON.parse(localStorage.getItem(SAVE) || "null"); if (r && r.battle) r.battle.hero = r.hero; return r; } catch (e) { return null; } }
const B = () => R && R.battle;

// ---------- HUD ----------
const bar = (hp, max, en) => `<span class="bar"><i style="width:calc(${Math.max(0, hp) / max * 100}% - 2px)"></i></span>`;
function hud() {
  const h = $("hud");
  if (!R) { h.innerHTML = `<div class="ttl"><b>THRONELESS</b><span>ダイス版 試作・第一層のみ・数値は仮</span></div>`; return; }
  const H = R.hero, b = B();
  const top = `<div class="hl"><span class="loc"><span class="lay">第一層</span><span class="map">${esc(R.boss.map)}</span></span><span class="gold">${R.step >= D.STEPS ? "ボス" : `${Math.min(R.step + 1, D.STEPS)}/${D.STEPS}`}　銀片 ${H.gold}</span></div>`;
  const me = `<div class="u"><div class="n"><b>あなた</b><span>${H.hp}/${H.max}</span></div>${bar(H.hp, H.max)}<div class="x">${b ? `<span class="cy">守り ${b.block}</span>` : `<span class="dim">技${H.skills.length}/${D.SKILL_CAP}・物資${H.items.length}/${D.ITEM_CAP}</span>`}</div></div>`;
  let right = "";
  if (b) right = b.enemies.map(e => {
    const it = b.intents.find(a => a.e === e.id), dead = e.hp <= 0;
    const tags = [e.block > 0 ? `<span class=dim>守り${e.block}</span>` : "", e.bleedT > 0 ? `<span class=red>出血${e.bleed}</span>` : "", e.mark > 0 ? `<span class=yl>印+${e.markV}%</span>` : "", e.weak ? `<span class=cy>目潰し</span>` : ""].filter(Boolean).join(" ");
    const itx = !dead && it && !b.result ? `<span class="${it.k === "atk" ? "red" : "yl"}">${esc(D.intentText(b, it))}</span>` : dead ? (e.fled ? "逃げた" : "") : "";
    return `<div class="u en ${dead ? "dead" : ""}"><div class="n"><b>${esc(e.name)}</b><span>${Math.max(0, e.hp)}</span></div>${bar(e.hp, e.max, 1)}<div class="x">${itx}${tags ? " " + tags : ""}</div></div>`;
  }).join("");
  else right = `<div class="rl"><span class="dim">ボス: ${esc(R.boss.name)}</span><br>${H.relics.map(r => `<span class="cy">◇${esc(D.RELICS[r].name)}</span>`).join("<br>") || "<span class=dim>レリックなし</span>"}<br>${H.items.map(k => esc(D.ITEMS[k].name)).join("<br>")}</div>`;
  h.innerHTML = top + `<div class="cols"><div>${me}</div><div>${right}</div></div>`;
}

// ---------- メニュー(ダイスの列を上に出せる) ----------
let ops = [], diceTap = null;
function menu(title, list, diceHtml) {
  ops = list; persist();
  $("menu").innerHTML = (diceHtml || "") + `<div class="mt">${esc(title)}</div><div class="ops">${list.map((o, i) =>
    `<button class="op ${o.cls || ""}" data-i="${i}" ${o.dis ? "disabled" : ""}><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ""}</button>`).join("")}</div>`;
  menuS.bottom(); logS.bottom();
}
let lock = false;
$("menu").addEventListener("click", e => {
  const dd = e.target.closest("[data-die]");
  if (dd && diceTap) { diceTap(+dd.dataset.die); return; }
  const b = e.target.closest(".op"); if (!b || b.disabled || lock) return;
  const o = ops[+b.dataset.i]; flush();
  if (!PREF.fx) return o.go();
  lock = true; b.classList.add("pressed"); setTimeout(() => { lock = false; o.go(); }, 70);
});
document.addEventListener("keydown", e => { if (e.key === " ") { e.preventDefault(); flush(); } });

// ---------- タイトル ----------
function title() {
  R = null; screen = "title"; hud(); diceTap = null;
  const sv = loadSave();
  menu("", [
    { label: "遊び方", sub: "ダイスと役のしくみ", go: howto },
    { label: "設定", sub: `画面効果 ${PREF.fx ? "あり" : "なし"}・文字送り ${PREF.speed ? "あり" : "なし"}`, go: settings },
    { label: "登る", sub: sv ? "新しく始める(保存中の続きは消える)" : "第一層に挑む", cls: sv ? "" : "main", go: start },
    ...(sv ? [{ label: "続きから", sub: `第一層 ${sv.step}/${D.STEPS} HP${sv.hero.hp}`, cls: "main", go: () => { R = sv; ageLog(); print("続きから", "head"); if (R.battle) logIdx = R.battle.log.length; route(); } }] : []),
  ]);
}
function settings() {
  menu("設定", [{ label: "戻る", go: title },
    { label: `画面効果: ${PREF.fx ? "あり" : "なし"}`, go: () => { PREF.fx = !PREF.fx; savePref(); $("dev").classList.toggle("fx", !!PREF.fx); settings(); } },
    { label: `文字送り: ${PREF.speed ? "あり" : "なし"}`, go: () => { PREF.speed = PREF.speed ? 0 : 14; savePref(); settings(); } }]);
}
function howto() {
  ageLog();
  print("遊び方", "head");
  print("毎ターン、ダイスを5個振る。");
  print("残したいダイスを押して印を付け、振り直す。1回目は無料。2回目からは、ダイスを1個捧げるごとに1回振り直せる。");
  print("振り終えた出目で役が決まり、そのターンの技すべてに倍率が乗る。");
  print("対×1.2・二対×1.4・三つ子×1.6・踊り場(4つ続き)×1.6・満ち欠け(三つ子+対)×1.8・四つ子×2.0・天梯(5つ続き)×2.0・五つ子×2.5", "dim");
  print("出目を技に置くと、すぐに技が出る。技ごとに置ける出目が決まっている。");
  print("置かなかった出目は、合計×倍率だけ守りになる。");
  print("戦闘で得た技と、ダイスの面の彫り直しで、自分だけのダイスを作っていく。");
  menu("遊び方", [{ label: "戻る", go: title }]);
}
function start() {
  R = D.newRun((Math.random() * 1e9) | 0);
  ageLog(); print("第一層", "head"); print(`この層の主は、${R.boss.name}だという。`);
  route();
}
function route() {
  hud(); diceTap = null; pend = null;
  if (!R) return title();
  ({ map, battle: battleView, reward, rest, trader, over: end, clear: end })[R.phase]();
}

// ---------- 状態を見る ----------
const statusOp = () => ({ label: "状態を見る", sub: "技・ダイス・レリック", go: () => { showStatus(); route(); } });
function showStatus() {
  const H = R.hero;
  print("状態", "head");
  print(`HP${H.hp}/${H.max}  銀片${H.gold}`);
  for (const s of H.skills) print(`${D.SK[s.id].name}${s.lv ? "+" : ""}: ${D.skDesc(H, s)}`);
  H.dice.forEach((d, i) => print(`ダイス${i + 1}: ${D.dieText(d)}`, "dim"));
  for (const r of H.relics) print(`◇${D.RELICS[r].name}: ${D.RELICS[r].t}`, "heal");
  for (const k of H.items) print(`${D.ITEMS[k].name}: ${D.ITEMS[k].t}`, "dim");
}

// ---------- 地図 ----------
function map() {
  screen = "map"; hud();
  print(`${R.step + 1}/${D.STEPS} 次の行き先を選ぶ。`, "dim");
  menu("行き先", [statusOp(), ...R.nodes.map((n, i) => ({ label: n.t === "boss" ? `ボス: ${R.boss.name}` : D.NODE_NAME[n.t], sub: ({ battle: "技か彫り直し", elite: "レリック2択+技か彫り直し", rest: "HP+30%か技の強化", trader: "銀片で買う", boss: "第一層の主" })[n.t], cls: n.t === "boss" ? "main" : "",
    go: () => { const t = n.t; D.choose(R, i); print(`> ${D.NODE_NAME[t]}`, "sys"); if (R.phase === "battle") { ageLog(); logIdx = 0; } route(); } }))]);
}

// ---------- 戦闘 ----------
function drain() { const b = B(); if (!b) return; while (logIdx < b.log.length) { const l = b.log[logIdx++]; print(l.t, LOGCLS[l.cls] ?? ""); } }
function diceRow(b, mode) {
  return `<div class="dice">${b.dice.map(d => {
    const sealed = b.sealed.includes(d.v);
    const cls = [d.gone ? "gone" : "", d.used ? "used" : "", d.keep && b.phase === "roll" ? "keep" : "", sealed && !d.gone && !d.used ? "seal" : "", mode ? "tap" : ""].join(" ");
    return `<button class="die ${cls}" data-die="${d.id}" ${mode && !d.gone && !d.used ? "" : "tabindex=-1"}><b>${d.gone ? "×" : d.v}</b><small>${d.gone ? (d.stolen ? "奪" : "捧") : d.used ? "済" : d.mark ? D.MARKS[d.mark].name : d.keep && b.phase === "roll" ? "残" : ""}</small></button>`;
  }).join("")}</div>`;
}
function battleView() {
  screen = "battle"; const b = B(); drain(); hud();
  if (b.result) return menu("戦闘終了", [{ label: b.result === "win" ? "戦利品へ" : "結果へ", cls: "main", go: () => { D.endBattle(R); route(); } }]);
  return b.phase === "roll" ? rollMenu() : placeMenu();
}
function yakuLine(b) { const y = b.yaku || D.yakuOf(D.handVals(b)); return `${y.name} ×${b.phase === "roll" ? D.multOf(b) : b.mult}`; }
function itemOps(back) {
  const H = R.hero, b = B();
  return H.items.length ? [{ label: `消耗品(${H.items.length})`, sub: H.items.map(k => D.ITEMS[k].name).join("・"), go: () => menu("消耗品", [{ label: "戻る", go: back },
    ...H.items.map((k, i) => ({ label: D.ITEMS[k].name, sub: D.ITEMS[k].t, go: () => { D.useItem(b, i); drain(); hud(); if (b.result) return battleView(); back(); } }))], diceRow(b)) }] : [];
}
function rollMenu() {
  const b = B(), free = b.free, canFree = free > 0;
  diceTap = id => { const d = b.dice[id]; if (!d || d.gone) return; d.keep = !d.keep; rollMenu(); };
  const n = b.dice.filter(d => !d.gone && !d.keep).length;
  const rr = b.noReroll ? { label: "振り直せない", sub: "このターンは鐘の音で振り直せない", dis: true }
    : { label: canFree ? `振り直す(無料あと${free})` : "振り直す(ダイスを1個捧げる)", sub: n ? `残すダイスを押して選ぶ。${n}個を振る` : "すべて残している", dis: !D.canReroll(b),
      go: () => { if (canFree) { D.reroll(b); drain(); rollMenu(); } else sacrifice(); } };
  hud();
  menu(`役: ${yakuLine(b)}`, [statusOp(), ...itemOps(rollMenu), rr, { label: "この出目で決める", sub: "技に置く(もう振り直せない)", cls: "main", go: () => { D.fixYaku(b); drain(); placeMenu(); } }], diceRow(b, "keep"));
}
function sacrifice() {
  const b = B();
  diceTap = id => { const d = b.dice[id]; if (!d || d.gone) return; if (D.reroll(b, id)) { drain(); rollMenu(); } };
  menu("捧げるダイスを押す", [{ label: "やめる", go: rollMenu }], diceRow(b, "pick"));
}
function placeMenu() {
  const b = B(), H = R.hero; diceTap = null; hud();
  const rest = b.dice.filter(d => !d.gone && !d.used).reduce((s, d) => s + d.v * (d.mark === "shield" ? 2 : 1), 0);
  const skOps = H.skills.map((s, i) => { const cs = D.combos(b, s), sk = D.SK[s.id];
    return { label: `${sk.name}${s.lv ? "+" : ""}`, sub: D.skDesc(H, s), dis: !cs.length, go: () => pickCombo(i) }; });
  menu(`役: ${yakuLine(b)}`, [statusOp(), ...itemOps(placeMenu), ...skOps,
    { label: "ターンを終える", sub: `残りの出目で守り+${Math.floor(rest * b.mult)}`, cls: "main", go: () => { D.endTurn(b); drain(); hud(); battleView(); } }], diceRow(b));
}
function pickCombo(si) {
  const b = B(), s = R.hero.skills[si], sk = D.SK[s.id], cs = D.combos(b, s);
  const next = cb => sk.pickDie ? pickDie(si, cb) : sk.tgt === "enemy" && D.alive(b).length > 1 ? pickTarget(si, cb) : doPlace(si, cb);
  if (cs.length === 1) return next(cs[0]);
  menu(`${sk.name}に置く出目`, [{ label: "戻る", go: placeMenu }, ...cs.map(cb => ({ label: cb.map(i => b.dice[i].v).join("・"), go: () => next(cb) }))], diceRow(b));
}
function pickTarget(si, cb, extra) {
  const b = B(), sk = D.SK[R.hero.skills[si].id];
  menu(`${sk.name}の相手`, [{ label: "戻る", go: placeMenu }, ...D.alive(b).map(e => ({ label: e.name, sub: `HP${e.hp}${e.block ? ` 守り${e.block}` : ""}`, go: () => doPlace(si, cb, e.id, extra) }))], diceRow(b));
}
function pickDie(si, cb) {
  const b = B();
  diceTap = id => { const d = b.dice[id]; if (!d || d.gone || d.used || cb.includes(id)) return; doPlace(si, cb, null, id); };
  menu("裏返すダイスを押す", [{ label: "戻る", go: placeMenu }], diceRow(b, "pick"));
}
function doPlace(si, cb, tid, extra) {
  const b = B(); D.place(b, si, cb, tid, extra); drain(); hud();
  if (b.result) return battleView();
  placeMenu();
}

// ---------- 戦利品 ----------
function reward() {
  screen = "reward"; hud(); const rw = R.reward, H = R.hero;
  if (!rw.shown) { rw.shown = true; print(`銀片+${rw.gold}`, "sys"); if (rw.item) print(`${D.ITEMS[rw.item].name}を拾った。`, "sys"); }
  if (rw.relics && rw.relics.length) return menu("レリックを1つ選ぶ", [statusOp(), { label: "受け取らない", go: () => { rw.relics = null; reward(); } },
    ...rw.relics.map(r => ({ label: `◇${D.RELICS[r].name}【${({ c: "コモン", u: "アンコモン", r: "レア" })[D.RELICS[r].tier]}】`, sub: D.RELICS[r].t, go: () => { H.relics.push(r); print(`◇${D.RELICS[r].name}を手に入れた。`, "heal"); rw.relics = null; reward(); } }))]);
  menu("戦利品を1つ選ぶ", [statusOp(), { label: "見送る", go: () => { D.finishReward(R); route(); } },
    ...rw.picks.map(p => ({ ...D.pickText(R, p), go: () => takeIt(p, () => { D.finishReward(R); route(); }, reward) }))]);
}
function takeIt(p, done, back) {
  const H = R.hero;
  if (p.k === "skill" && H.skills.length >= D.SKILL_CAP)
    return menu(`技は${D.SKILL_CAP}つまで。手放す技を選ぶ`, [{ label: "戻る", go: back }, ...H.skills.map((s, i) => ({ label: D.SK[s.id].name, sub: D.skDesc(H, s), dis: s.id === "attack", go: () => { D.takePick(R, p, i); print(`${D.SK[p.id].name}を覚えた。`, "sys"); done(); } }))]);
  const t = D.pickText(R, p); D.takePick(R, p); print(`> ${t.label}`, "sys"); done();
}

// ---------- 焚き火 ----------
function rest() {
  screen = "rest"; hud();
  print("焚き火の跡がある。", "dim");
  const H = R.hero;
  menu("焚き火", [statusOp(), { label: `休む(HP+${Math.ceil(H.max * 0.3)})`, go: () => { const n = D.restHeal(R); print(`HP+${n}`, "heal"); route(); } },
    { label: "技を研ぐ", sub: "技を1つ強化する", dis: !H.skills.some(s => !s.lv), go: () => menu("強化する技", [{ label: "戻る", go: rest },
      ...H.skills.map((s, i) => ({ label: D.SK[s.id].name, sub: s.lv ? "強化済み" : `→ ${D.skDesc(H, { id: s.id, lv: 1 })}`, dis: !!s.lv, go: () => { D.upgrade(R, i); print(`${D.SK[s.id].name}を研いだ。`, "sys"); D.finishReward(R); route(); } }))]) }]);
}

// ---------- 行商人 ----------
function trader() {
  screen = "trader"; hud(); const H = R.hero, g = R.shop.goods;
  const lab = x => x.k === "relic" ? { label: `◇${D.RELICS[x.id].name}`, sub: D.RELICS[x.id].t } : x.k === "item" ? { label: D.ITEMS[x.id].name, sub: D.ITEMS[x.id].t } : x.k === "heal" ? { label: "手当て", sub: "HP+20" } : D.pickText(R, x);
  menu(`行商人 銀片${H.gold}`, [statusOp(), { label: "立ち去る", go: () => { D.finishReward(R); route(); } },
    ...g.map((x, i) => { const l = lab(x); return { label: `${l.label} ${x.sold ? "(売り切れ)" : x.price}`, sub: l.sub, dis: x.sold || H.gold < x.price || (x.k === "item" && H.items.length >= D.ITEM_CAP),
      go: () => { if (x.k === "skill" && H.skills.length >= D.SKILL_CAP) return takeShop(i); D.buy(R, i); print(`> ${l.label}を買った`, "sys"); hud(); trader(); } }; })]);
}
function takeShop(i) {
  const H = R.hero;
  menu(`技は${D.SKILL_CAP}つまで。手放す技を選ぶ`, [{ label: "戻る", go: trader }, ...H.skills.map((s, j) => ({ label: D.SK[s.id].name, sub: D.skDesc(H, s), dis: s.id === "attack", go: () => { D.buy(R, i, j); hud(); trader(); } }))]);
}

// ---------- 終わり ----------
function end() {
  const ok = R.phase === "clear";
  print(ok ? `${R.boss.name}を倒した。第一層を越えた。` : "あなたは倒れた。", ok ? "head" : "warn");
  print(`戦闘${R.stats.battles}回・強敵${R.stats.elites}回`, "dim");
  R.phase = ok ? "clear" : "over"; persist();
  menu("終わり", [{ label: "タイトルへ", cls: "main", go: title }]);
}

window.__d = { get R() { return R; }, route, D };
title();
}
