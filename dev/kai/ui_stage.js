// ---------- 戦闘の舞台(左に味方・右に敵) ----------
// 1ドット = 1px(実機では3×3)。人物は足元の座標で置く。名札は頭上、状態は中央側
const DOT = 1, STAGE_H = 320, BOSS = ['zarev', 'strak', 'borov'];
const SPR_OF = { A: "a_atk", S: "a_sup", T: "a_tank", strayW: "e_pilgrim", strayS: "e_strong", dog: "e_dog", looter: "e_looter", sniper: "e_sniper", thrower: "e_thrower", brute: "e_brute", smedic: "e_smedic", lookout: "e_lookout", vet: "e_vet", argus: "e_argus", argusH: "e_argusH", escort: "e_escort", zarev: "e_zarev", strak: "e_sion", borov: "e_borov" };
// 頭の高さ(杖や羽根は除く。ドット)と、体の中心のずれ
const HEAD = { A: 61, S: 62, T: 62, strayW: 63, strayS: 63, dog: 46, looter: 52, sniper: 60, thrower: 58, brute: 76, smedic: 62, lookout: 58, vet: 53, argus: 68, argusH: 62, escort: 58, zarev: 84, strak: 86, borov: 84 };
const SHIFT = { A: 0, S: 6, T: -4, strayW: -8, strayS: -8, thrower: -6, lookout: -6, vet: -4, argus: -9, argusH: -9, escort: -10, zarev: -9, strak: -5 };
const BG_OF = { "墓標の石段": "bg_steps", "巡礼者の野営地": "bg_camp", "崩れ門": "bg_gate" };
const ALLY_POS = [[72, 112], [46, 210], [72, 308]];
const FOE_POS = { 1: [[286, 214]], 2: [[300, 146], [268, 280]], 3: [[304, 114], [260, 212], [304, 311]], 4: [[309, 112], [214, 138], [309, 236], [214, 290]],
  boss: [[277, 170], [212, 290], [311, 312], [196, 190], [262, 300]] };
let stg = null;
function stageOpen(b) {
  const h = $("hud");
  if (stg && stg.b === b && document.getElementById("stg")) return;
  const w = 357, boss = b.kind === "boss";
  h.innerHTML = `<div class="hl" id="stgTop"></div><div id="stg" style="height:${STAGE_H}px"><div class="bg" style="background-image:url(${SPRITES[BG_OF[R.boss.map]][0]});background-size:357px 322px"></div></div>`;
  stg = { b, el: document.getElementById("stg"), u: {}, prev: {}, slots: FOE_POS[boss ? "boss" : Math.max(b.enemies.filter(e => e.hp > 0).length, b.enemies.some(e => e.key === "lookout") ? 4 : 1)] || FOE_POS[4], used: {} };
  stg.el.addEventListener("click", ev => { const c = ev.target.closest(".ch"); if (c && tapT && tapT[c.dataset.id]) { ev.stopPropagation(); const f = tapT[c.dataset.id]; f(); } });
}
function unitEl(u, i) {
  if (stg.u[u.id]) return stg.u[u.id];
  const ally = u.side !== "enemy", key = ally ? u.role : u.key, sp = SPRITES[SPR_OF[key]];
  let pos;
  if (ally) pos = ALLY_POS[i];
  else { // 空いている場所(倒れた敵の跡も使う)
    let k = stg.slots.findIndex((_, j) => { const o = stg.used[j]; return !o || !stg.b.enemies.some(e => e.id === o && e.hp > 0); });
    if (k < 0) k = stg.slots.length - 1; const old = stg.used[k]; if (old && stg.u[old]) stg.u[old].remove(); stg.used[k] = u.id; pos = stg.slots[k];
  }
  const d = document.createElement("div"); d.className = `ch ${ally ? "ally" : "foe"}`; d.dataset.id = u.id;
  const w = sp[1] * DOT, h = sp[2] * DOT, k = BOSS.includes(key) ? 1.4 : 1.14, head = HEAD[key] * k, sh = (SHIFT[key] || 0) * k;
  const inn = Math.min(w * .5, head * .42) + 4; // 中央側の縁
  d.style.cssText = `left:${pos[0]}px;top:${pos[1]}px;z-index:${pos[1]};--in:${ally ? inn : -inn - 12}px`;
  const px = Math.max(-pos[0] + 48, Math.min(357 - 50 - pos[0], 0)); // 名札が端で切れないように寄せる
  d.innerHTML = `<i class="shd" style="width:${Math.min(w * .8, head * .72)}px"></i><div class="bd"><img src="${sp[0]}" alt="" draggable="false" style="width:${w}px;height:${h}px;left:${-w / 2 + sh}px;top:${-h}px;animation-delay:${-(i * 370 + (ally ? 0 : 200))}ms"></div>
    <div class="pl" style="bottom:${head + 3}px;left:${px}px"><div class="it"></div><div class="nm"><b></b><span></span></div><div class="hpb"><u></u><i></i></div></div><div class="ft" style="bottom:${head * .3}px;${ally ? "left" : "right"}:${inn}px"></div>`;
  stg.el.appendChild(d); stg.u[u.id] = d; return d;
}
const setH = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };
function stageDraw(s) {
  const b = B(); stageOpen(b);
  const live = !playing && !b.result, ap = s.ap, free = playing ? ap : ap - spent();
  setH($("stgTop"), `<span class="loc"><span class="lay">第一層</span><span class="map">${esc(R.boss.map)}</span></span><span class="apl">AP <span class="tally">${"<s></s>".repeat(Math.max(0, free))}${"<s class=u></s>".repeat(Math.max(0, ap - free))}${"<s class=o></s>".repeat(Math.max(0, 9 - ap))}</span><span class="apn">${free}/9</span></span>`);
  s.party.forEach((u, i) => {
    const d = unitEl(u, i), t = [], q = c => d.querySelector(c), act = live && sel[u.role];
    if (u.hp > 0) {
      if (u.block > 0) t.push(`<em class="bl">守り${u.block}</em>`);
      if (u.bleed > 0) t.push(`<em class="rd">出血${u.bleed}</em>`);
      if (u.brace) t.push(`<em class="yl">2倍</em>`);
      if (u.grudge) t.push(`<em class="yl">返し+${u.grudge}</em>`);
      if (live && u.stun) t.push(`<em class="rd">動けない</em>`);
    }
    setH(q(".it"), act ? `<span class="cy">${esc(actText(sel[u.role]))}</span>` : "");
    common(d, u, t);
    d.classList.toggle("now", !!(live && ci >= 0 && R.party[ci].id === u.id && u.hp > 0));
    d.classList.toggle("aimed", !!(live && u.hp > 0 && b.intents.some(a => a.t === u.id && ["atk", "aim"].includes(a.k) && K.unit(b, a.e).hp > 0)));
  });
  s.enemies.forEach((e, i) => {
    if (e.hp <= 0 && !stg.u[e.id]) return;
    const d = unitEl(e, i), t = [], it = live && e.hp > 0 && b.intents.find(a => a.e === e.id);
    if (e.hp > 0) {
      if (e.armor > 0) t.push(`<em>鎧${e.armor}</em>`);
      if (e.block > 0) t.push(`<em class="bl">守り${e.block}</em>`);
      if (e.mark) t.push(`<em class="yl">印${e.mark.acc}/${e.mark.cap} 残${e.mark.t}</em>`);
      if (e.bleed > 0) t.push(`<em class="rd">出血${e.bleed}</em>`);
      if (e.fract > 0) t.push(`<em class="bl">骨折${e.fract}</em>`);
      if (e.blind > 0) t.push(`<em class="bl">目潰し${e.blind}</em>`);
      if (e.buff > 0) t.push(`<em>攻+${e.buff}</em>`);
    }
    setH(d.querySelector(".it"), it ? `<span class="${it.big || ["aim", "prep"].includes(it.k) ? "big" : ["atk", "atk2", "all"].includes(it.k) ? "" : "calm"}">${esc(K.intentText(b, it).replace(" → ", "→"))}</span>` : "");
    common(d, e, t);
  });
  if (!live) stageTargets(null);
}
function common(d, u, t) {
  const p = stg.prev[u.id], q = c => d.querySelector(c), pc = Math.max(0, u.hp) / u.max * 100;
  setH(q(".nm b"), esc(u.name)); setH(q(".nm span"), String(Math.max(0, u.hp))); setH(q(".ft"), t.join(""));
  q(".hpb i").style.width = q(".hpb u").style.width = pc + "%"; d.classList.toggle("low", pc <= 30);
  d.classList.toggle("dead", u.hp <= 0); d.classList.toggle("fled", !!u.fled);
  d.classList.toggle("go", !!(playing && view.acting === u.id));
  if (p && playing) {
    const dh = p.hp - u.hp, db = (p.block || 0) - (u.block || 0) + (p.armor || 0) - (u.armor || 0);
    if (dh > 0 && !u.fled) pop(d, dh, "dmg", true); else if (dh < 0) pop(d, "+" + -dh, "hl2");
    if (db > 0 && dh <= 0 && playing) pop(d, "防いだ", "blk", false, true);
  }
  stg.prev[u.id] = { hp: u.hp, block: u.block, armor: u.armor };
}
function pop(d, t, cls, hit, guard) {
  const x = document.createElement("span"); x.className = "pp " + cls; x.textContent = t; x.style.marginLeft = (d.querySelectorAll(".pp").length * 14 - 4) + "px"; d.appendChild(x); setTimeout(() => x.remove(), 900);
  if ((hit || guard) && PREF.fx) { const c = hit ? "hit" : "grd"; d.classList.remove("hit", "grd"); void d.offsetWidth; d.classList.add(c); setTimeout(() => d.classList.remove(c), 320); }
}
// 対象選び: 選べる相手を光らせ、絵を直接押しても選べる
let tapT = null;
function stageTargets(m) { tapT = m; if (!stg) return; for (const id in stg.u) stg.u[id].classList.toggle("pick", !!(m && m[id])); stg.el.classList.toggle("picking", !!m); }
