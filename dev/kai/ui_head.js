{
// ===== THRONELESS 改修版 試作: 画面 =====
const K = globalThis.KAI;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const textW = s => [...String(s)].reduce((w, c) => w + (c.charCodeAt(0) < 0x80 ? 0.5 : 1), 0);
const PREF = { gfx: true, fx: true, speed: 14 };
try { Object.assign(PREF, JSON.parse(localStorage.getItem("thr-kai-pref") || "{}")); } catch (e) {}
const savePref = () => { try { localStorage.setItem("thr-kai-pref", JSON.stringify(PREF)); } catch (e) {} };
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
// fn: その行が出る瞬間に呼ぶ(HPの反映など) / gap: その行を出し終えてからの間(ms)
function print(t, cls = "", fn = null, gap = 0) { const p = splitLine(String(t)); p.forEach((x, i) => queue.push({ t: x, cls, fn: i ? null : fn, gap: i === p.length - 1 ? gap : 0 })); if (!typing) pump(); }
function after(fn) { queue.push({ call: fn }); if (!typing) pump(); } // ここまでの行を出し終えたら呼ぶ
function pump() {
  const it = queue.shift();
  if (!it) { typing = false; skip = false; for (const c of logEl.querySelectorAll(".cur")) c.classList.remove("cur"); const l = logEl.lastElementChild; if (l) l.classList.add("cur"); return; }
  if (it.call) { typing = false; skip = false; it.call(); if (!typing) pump(); return; }
  typing = true; if (it.fn) it.fn();
  const d = document.createElement("div"); d.className = "ln " + it.cls; logEl.appendChild(d);
  while (logEl.children.length > 240) logEl.firstChild.remove();
  if (skip || !PREF.speed) { d.textContent = it.t; logS.bottom(); return pump(); }
  let i = 0; const per = Math.max(2, Math.round(50 / PREF.speed * 2));
  const step = () => { if (skip) { d.textContent = it.t; logS.bottom(); return pump(); } i += per; d.textContent = it.t.slice(0, i); logS.bottom(); if (i < it.t.length) setTimeout(step, 50); else setTimeout(pump, skip ? 0 : PREF.speed * 2 + it.gap); };
  step();
}
const flush = () => { if (typing || queue.length) skip = true; };
const ageLog = () => { for (const c of logEl.children) c.classList.add("old"); };
$("logV").addEventListener("click", flush);
const LOGCLS = { appear: "head", head: "head", turn: "head", look: "dim", hit: "", big: "sys", guard: "guard", hurt: "hurt", heal: "heal", dim: "dim", miss: "miss", skill: "skill", warn: "warn", down: "down" };

