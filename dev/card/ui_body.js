// ---------- 状態 ----------
const SAVE = "thr-card-save";
let R = null, screen = "title", logIdx = 0;
const persist = () => { if (!R) return; try { if (!["over", "clear"].includes(R.phase)) localStorage.setItem(SAVE, JSON.stringify(R)); else localStorage.removeItem(SAVE); } catch (e) {} };
function loadSave() { try { const r = JSON.parse(localStorage.getItem(SAVE) || "null"); if (r && r.battle) r.battle.hero = r.hero; return r; } catch (e) { return null; } }
const B = () => R && R.battle;
const TIER = { c: "コモン", u: "アンコモン", r: "レア", s: "初期", x: "呪い" };

// ---------- HUD ----------
const bar = (hp, max) => `<span class="bar"><i style="width:calc(${Math.max(0, hp) / max * 100}% - 2px)"></i></span>`;
function hud() {
  const h = $("hud");
  if (!R) { h.innerHTML = `<div class="ttl"><b>THRONELESS</b><span>カード版 試作・第一層のみ・数値は仮</span></div>`; return; }
  const H = R.hero, b = B();
  const top = `<div class="hl"><span class="loc"><span class="lay">第一層</span><span class="map">${esc(R.boss.map)}</span></span><span class="gold">${R.step >= C.STEPS ? "ボス" : `${Math.min(R.step + 1, C.STEPS)}/${C.STEPS}`}　銀片 ${H.gold}</span></div>`;
  const me = `<div class="u"><div class="n"><b>あなた</b><span>${H.hp}/${H.max}</span></div>${bar(H.hp, H.max)}<div class="x">${b
    ? `<span class="yl">AP ${b.ap}</span> <span class="cy">守り ${b.block}</span>${b.thorns ? ` <span class=cy>返し${b.thorns}</span>` : ""}<br><span class="dim">山札${b.draw.length} 捨て札${b.discard.length}${b.exhausted.length ? ` 廃棄${b.exhausted.length}` : ""}</span>`
    : `<span class="dim">山札${H.deck.length}枚・物資${H.items.length}/${C.ITEM_CAP}</span>`}</div></div>`;
  let right = "";
  if (b) right = b.enemies.map(e => {
    const it = b.intents.find(a => a.e === e.id), dead = e.hp <= 0;
    const tags = [e.block > 0 ? `<span class=dim>守り${e.block}</span>` : "", e.bleed > 0 ? `<span class=red>出血${e.bleed}</span>` : "", e.mark > 0 ? `<span class=yl>印${e.mark}</span>` : "", e.atkB ? `<span class=red>攻+${e.atkB}</span>` : ""].filter(Boolean).join(" ");
    const itx = !dead && it && !b.result ? `<span class="${it.k === "atk" ? "red" : "yl"}">${esc(C.intentText(b, it))}</span>` : dead ? (e.fled ? "逃げた" : "") : "";
    return `<div class="u en ${dead ? "dead" : ""}"><div class="n"><b>${esc(e.name)}</b><span>${Math.max(0, e.hp)}</span></div>${bar(e.hp, e.max)}<div class="x">${itx}${tags ? " " + tags : ""}</div></div>`;
  }).join("");
  else right = `<div class="rl"><span class="dim">ボス: ${esc(R.boss.name)}</span><br>${H.relics.map(r => `<span class="cy">◇${esc(C.RELICS[r].name)}</span>`).join("<br>") || "<span class=dim>レリックなし</span>"}<br>${H.items.map(k => esc(C.ITEMS[k].name)).join("<br>")}</div>`;
  h.innerHTML = top + `<div class="cols"><div>${me}</div><div>${right}</div></div>`;
}

// ---------- メニュー ----------
let ops = [];
function menu(title, list) {
  ops = list; persist();
  // 並べ方: card=2列の手札、mini=横一列の小さいボタン、ほかは今までどおり1列
  const btn = (o, i) => `<button class="op ${o.cls || ""} ${o.lay || ""}" data-i="${i}" ${o.dis ? "disabled" : ""}><b>${o.ap != null ? `<span class="ap">${o.ap}</span>` : ""}${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ""}</button>`;
  let html = "", grp = null, buf = "";
  const close = () => { if (buf) html += grp ? `<div class="${grp}">${buf}</div>` : buf; buf = ""; };
  list.forEach((o, i) => { const g = o.lay === "card" ? "hand" : o.lay === "mini" ? "row" : null; if (g !== grp) { close(); grp = g; } buf += btn(o, i); });
  close();
  $("menu").innerHTML = `<div class="mt">${esc(title)}</div><div class="ops">${html}</div>`;
  menuS.bottom(); logS.bottom();
}
let lock = false;
$("menu").addEventListener("click", e => {
  const b = e.target.closest(".op"); if (!b || b.disabled || lock) return;
  const o = ops[+b.dataset.i]; flush();
  if (!PREF.fx) return o.go();
  lock = true; b.classList.add("pressed"); setTimeout(() => { lock = false; o.go(); }, 70);
});
document.addEventListener("keydown", e => { if (e.key === " ") { e.preventDefault(); flush(); } });

// ---------- タイトル ----------
function title() {
  R = null; screen = "title"; hud();
  const sv = loadSave();
  menu("", [
    { label: "遊び方", sub: "カードと言葉", go: howto },
    { label: "設定", sub: `画面効果 ${PREF.fx ? "あり" : "なし"}・文字送り ${PREF.speed ? "あり" : "なし"}`, go: settings },
    { label: "登る", sub: sv ? "新しく始める(保存中の続きは消える)" : "首狩りで第一層に挑む", cls: sv ? "" : "main", go: start },
    ...(sv ? [{ label: "続きから", sub: `第一層 ${sv.step}/${C.STEPS} HP${sv.hero.hp}`, cls: "main", go: () => { R = sv; ageLog(); print("続きから", "head"); if (R.battle) logIdx = R.battle.log.length; route(); } }] : []),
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
  print("毎ターン、AP3で始まり、山札から5枚引く。");
  print("APが足りる限り、カードを何枚でも使える。");
  print("使わなかった手札は、ターンの終わりに捨て札へ。守りもターンの終わりに消える。");
  print("山札が尽きたら、捨て札を混ぜて山札に戻す。");
  print("廃棄: 使うと、その戦闘のあいだ消える。", "dim");
  print("保持: ターンを終えても手札に残る。", "dim");
  print("先制: そのターン最初に使うと、追加の効果。", "dim");
  print("溜め: 手札に残り、ターンごとに強くなる。", "dim");
  print("戦闘に勝つとカードを1枚選んで山札に加える。焚き火ではカードを強化、行商人ではカードを捨てられる。");
  menu("遊び方", [{ label: "戻る", go: title }]);
}
function start() {
  R = C.newRun((Math.random() * 1e9) | 0);
  ageLog(); print("第一層", "head"); print(`この層の主は、${R.boss.name}だという。`);
  route();
}
function route() {
  hud();
  if (!R) return title();
  ({ map, battle: battleView, reward, rest, trader, over: end, clear: end })[R.phase]();
}

// ---------- 状態を見る ----------
const statusOp = () => ({ label: "状態を見る", sub: "山札・レリック・物資", go: () => { showStatus(); route(); } });
function deckLines(list) {
  const g = {};
  for (const c of list) { const k = c.id + (c.up ? "+" : ""); (g[k] = g[k] || { c, n: 0 }).n++; }
  return Object.values(g).sort((a, b) => C.cardCost(a.c) - C.cardCost(b.c)).map(({ c, n }) => { const x = C.cardInfo(c); return `[${x.cost < 0 ? "-" : x.cost}]${x.name}${n > 1 ? `×${n}` : ""}: ${x.desc}`; });
}
function showStatus() {
  const H = R.hero, b = B();
  print("状態", "head");
  print(`首狩り HP${H.hp}/${H.max}  銀片${H.gold}`);
  print(`山札 ${H.deck.length}枚`, "sys");
  for (const l of deckLines(H.deck)) print(l, "dim");
  if (b) {
    print(`今の山札 ${b.draw.length}枚(順は伏せる)`, "sys"); for (const l of deckLines(b.draw)) print(l, "dim");
    print(`捨て札 ${b.discard.length}枚`, "sys"); for (const l of deckLines(b.discard)) print(l, "dim");
    if (b.exhausted.length) { print(`廃棄 ${b.exhausted.length}枚`, "sys"); for (const l of deckLines(b.exhausted)) print(l, "dim"); }
  }
  for (const r of H.relics) print(`◇${C.RELICS[r].name}: ${C.RELICS[r].t}`, "heal");
  for (const k of H.items) print(`${C.ITEMS[k].name}: ${C.ITEMS[k].t}`, "dim");
}

// ---------- 地図 ----------
function map() {
  screen = "map"; hud();
  print(`${R.step + 1}/${C.STEPS} 次の行き先を選ぶ。`, "dim");
  menu("行き先", [statusOp(), ...R.nodes.map((n, i) => ({ label: n.t === "boss" ? `ボス: ${R.boss.name}` : C.NODE_NAME[n.t], sub: ({ battle: "カードを1枚得る", elite: "レリック2択+カード", rest: "HP+30%かカードの強化", trader: "銀片で買う・カードを捨てる", boss: "第一層の主" })[n.t], cls: n.t === "boss" ? "main" : "",
    go: () => { const t = n.t; C.choose(R, i); print(`> ${C.NODE_NAME[t]}`, "sys"); if (R.phase === "battle") { ageLog(); logIdx = 0; } route(); } }))]);
}

// ---------- 戦闘 ----------
function drain() { const b = B(); if (!b) return; while (logIdx < b.log.length) { const l = b.log[logIdx++]; print(l.t, LOGCLS[l.cls] ?? ""); } }
function battleView() {
  screen = "battle"; const b = B(); drain(); hud();
  if (b.result) return menu("戦闘終了", [{ label: b.result === "win" ? "戦利品へ" : "結果へ", cls: "main", go: () => { C.endBattle(R); route(); } }]);
  handMenu();
}
function itemOps() {
  const H = R.hero, b = B();
  return H.items.length ? [{ lay: "mini", label: `消耗品${H.items.length}`, go: () => menu("消耗品", [{ label: "戻る", go: handMenu },
    ...H.items.map((k, i) => ({ label: C.ITEMS[k].name, sub: C.ITEMS[k].t, go: () => { C.useItem(b, i); drain(); hud(); battleView(); } }))]) }] : [];
}
function handMenu() {
  const b = B(); hud();
  const cards = b.hand.map((c, i) => { const x = C.cardInfo(c);
    return { lay: "card", ap: x.cost < 0 ? "-" : x.cost, label: x.name, sub: x.short, dis: !C.canPlay(b, i), cls: x.type === "curse" ? "curse" : "", go: () => pickCard(i) }; });
  const keep = b.hand.filter(c => { const k = C.CARDS[c.id].kw || []; return k.includes("retain") || k.includes("charge"); }).length;
  menu(`手札 ${b.hand.length}枚 AP${b.ap}${keep ? `・${keep}枚は残る` : ""}`, [...cards, { ...statusOp(), lay: "mini", label: "状態", sub: "" }, ...itemOps(),
    { lay: "mini", label: "ターンを終える", cls: "main end", go: () => { C.endTurn(b); drain(); hud(); battleView(); } }]);
}
function pickCard(i) {
  const b = B(), c = b.hand[i], d = C.CARDS[c.id], al = C.alive(b);
  if (d.tgt === "enemy" && al.length > 1)
    return menu(`${d.name}の相手`, [{ label: "戻る", go: handMenu }, ...al.map(e => ({ label: e.name, sub: `HP${e.hp}${e.block ? ` 守り${e.block}` : ""}${e.bleed ? ` 出血${e.bleed}` : ""}${e.mark ? ` 印${e.mark}` : ""}`, go: () => doPlay(i, e.id) }))]);
  doPlay(i, al[0] && al[0].id);
}
function doPlay(i, tid) { const b = B(); C.play(b, i, tid); drain(); hud(); if (b.result) return battleView(); handMenu(); }

// ---------- 戦利品 ----------
const cardOp = (id, up, extra = {}) => { const x = C.cardInfo({ id, up }); return { ap: x.cost, label: `${x.name}【${TIER[x.r]}】`, sub: x.desc, ...extra }; };
function reward() {
  screen = "reward"; hud(); const rw = R.reward, H = R.hero;
  if (!rw.shown) { rw.shown = true; print(`銀片+${rw.gold}`, "sys"); if (rw.item) print(`${C.ITEMS[rw.item].name}を拾った。`, "sys"); }
  if (rw.relics && rw.relics.length) return menu("レリックを1つ選ぶ", [statusOp(), { label: "受け取らない", go: () => { rw.relics = null; reward(); } },
    ...rw.relics.map(r => ({ label: `◇${C.RELICS[r].name}【${TIER[C.RELICS[r].tier]}】`, sub: C.RELICS[r].t, go: () => { H.relics.push(r); print(`◇${C.RELICS[r].name}を手に入れた。`, "heal"); rw.relics = null; reward(); } }))]);
  menu("カードを1枚選ぶ", [statusOp(), { label: "見送る", sub: "山札を薄く保つ", go: () => { C.finishReward(R); route(); } },
    ...rw.cards.map(id => cardOp(id, 0, { go: () => { C.addCard(R, id); print(`> ${C.CARDS[id].name}を山札に加えた`, "sys"); C.finishReward(R); route(); } }))]);
}

// ---------- 焚き火 ----------
function rest() {
  screen = "rest"; hud();
  print("焚き火の跡がある。", "dim");
  const H = R.hero;
  menu("焚き火", [statusOp(), { label: `休む(HP+${Math.ceil(H.max * 0.3)})`, go: () => { const n = C.restHeal(R); print(`HP+${n}`, "heal"); route(); } },
    { label: "刃を研ぐ", sub: "カードを1枚強化する", dis: !H.deck.some(c => !c.up), go: upgradeMenu }]);
}
function upgradeMenu() {
  const H = R.hero, seen = new Set(), list = [];
  H.deck.forEach((c, i) => { if (c.up || seen.has(c.id)) return; seen.add(c.id); const a = C.cardInfo(c), b2 = C.cardInfo({ id: c.id, up: 1 });
    list.push({ ap: b2.cost, label: `${a.name}→${b2.name}`, sub: b2.desc, go: () => { C.upgrade(R, i); print(`${a.name}を研いだ。`, "sys"); C.finishReward(R); route(); } }); });
  menu("強化するカード", [{ label: "戻る", go: rest }, ...list]);
}

// ---------- 行商人 ----------
function trader() {
  screen = "trader"; hud(); const H = R.hero, g = R.shop.goods;
  const lab = x => x.k === "relic" ? { label: `◇${C.RELICS[x.id].name}`, sub: C.RELICS[x.id].t } : x.k === "item" ? { label: C.ITEMS[x.id].name, sub: C.ITEMS[x.id].t }
    : x.k === "remove" ? { label: "カードを捨てる", sub: "山札から1枚取り除く" } : cardOp(x.id, 0);
  menu(`行商人 銀片${H.gold}`, [statusOp(), { label: "立ち去る", go: () => { C.finishReward(R); route(); } },
    ...g.map((x, i) => { const l = lab(x), price = x.k === "remove" ? C.removePrice(R) : x.price;
      return { ...l, label: `${l.label} ${x.sold ? "(売り切れ)" : price}`, dis: x.sold || H.gold < price || (x.k === "item" && H.items.length >= C.ITEM_CAP) || (x.k === "remove" && H.deck.length <= 5),
        go: () => { if (x.k === "remove") return removeMenu(i); C.buy(R, i); print(`> ${l.label.replace(/【.*】/, "")}を買った`, "sys"); hud(); trader(); } }; })]);
}
function removeMenu(gi) {
  const H = R.hero, seen = new Set(), list = [];
  H.deck.forEach((c, i) => { const k = c.id + c.up; if (seen.has(k)) return; seen.add(k); const x = C.cardInfo(c);
    list.push({ ap: x.cost, label: x.name, sub: x.desc, go: () => { C.buy(R, gi, i); print(`> ${x.name}を捨てた`, "sys"); hud(); trader(); } }); });
  menu("捨てるカード", [{ label: "戻る", go: trader }, ...list]);
}

// ---------- 終わり ----------
function end() {
  const ok = R.phase === "clear";
  print(ok ? `${R.boss.name}を倒した。第一層を越えた。` : "あなたは倒れた。", ok ? "head" : "warn");
  print(`戦闘${R.stats.battles}回・強敵${R.stats.elites}回・山札${R.hero.deck.length}枚`, "dim");
  R.phase = ok ? "clear" : "over"; persist();
  menu("終わり", [{ label: "タイトルへ", cls: "main", go: title }]);
}

window.__d = { get R() { return R; }, route, C };
title();
}
