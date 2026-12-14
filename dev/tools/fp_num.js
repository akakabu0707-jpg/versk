// 名前に依存しない指紋: 勝敗・ターン数・HP・統計だけを比べる(名前の置き換え前後の照合用)
// 使い方: node fp_num.js engine.js old|new
const crypto = require("crypto"); const E = require(require("path").resolve(process.argv[2]));
const H = x => crypto.createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 12);
const NEW = process.argv[3] === "new";
const P = (f, r) => NEW ? `${f === "U" ? "ARGUS" : "VOLK"} ${r}` : `${r}(${f})`;
const parties = [[P("U","Assault"), P("U","Support"), P("U","Tank")], [P("B","Assault"), P("B","Support"), P("B","Tank")], [P("U","Recon"), P("B","Recon"), P("U","Assault")], [P("U","Support"), P("B","Tank"), P("B","Recon")]];
const out = {};
E.ENCOUNTERS.forEach((enc, ei) => {
  if (/Zryachiy|Hounds|Vorne|OBSIDIAN|新顔/.test(enc.name)) return; // 置き換えたボスは対象外
  parties.forEach((p, pi) => { for (const allSkills of [true, false]) {
    E.CFG.party = p; E.CFG.allSkills = allSkills;
    for (const bot of ["全員攻撃", "軽いスキル連打", "守り重視", "溜めて大技"]) {
      const res = [];
      for (let s = 1; s <= 6; s++) {
        const b = new E.Battle(enc, s);
        while (!b.result && b.turn < 60) { b.startTurn(); b.resolve(E.Bots[bot](b)); }
        res.push([b.result, b.turn, b.log.length, b.party.map(u => u.hp), b.enemies.map(e => e.hp), b.stats, b.log.map(l => l.cls + (l.fx ? l.fx.k + (l.fx.d || "") : ""))]);
      }
      out[`${ei}|${pi}|${allSkills}|${bot}`] = H(res);
    }
  } });
});
E.CFG.allSkills = true; E.CFG.party = parties[0];
E.ENCOUNTERS.slice(0, 8).forEach((enc, ei) => { const res = []; for (let s = 1; s <= 2; s++) { const b = new E.Battle(enc, s); while (!b.result && b.turn < 40) { b.startTurn(); b.resolve(E.Bots["先読み"](b)); } res.push([b.result, b.turn, b.party.map(u => u.hp), b.enemies.map(e => e.hp)]); } out["smart|" + ei] = H(res); });
console.log(JSON.stringify(out));
