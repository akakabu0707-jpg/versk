// 戦闘をまたいで状態が残らないことのテスト
const E = require(require("path").resolve(process.argv[2] || "/home/claude/refactor/engine.js"));
let ok = 0, ng = 0; const T = (n, c, i = "") => { if (c) ok++; else { ng++; console.log("NG", n, i); } };
const r = new E.Run(3, ["ARGUS Assault", "ARGUS Support", "ARGUS Tank"], { diff: "silver" }); const u = r.members[0];
Object.assign(u, { regen: 2, regenV: 10, stunNext: true, lockNext: true, noGuardNext: true, supNext: true, spotted: 2, buffNext: 2, cutNext: 0.5, gritNext: 1.5, grit: 2, bastion: 1, hp: 30, bleed: true, fract: true });
r.startBattle(["stray"], "battle"); const b = r.battle;
for (const k of ["regen", "stunNext", "lockNext", "noGuardNext", "supNext", "spotted", "buffNext", "cutNext", "gritNext", "grit", "bastion"]) T(k + " が消える", !u[k], String(u[k]));
T("出血・骨折は残る", u.bleed && u.fract); T("HPは残る", u.hp === 30);
b.startTurn(); T("1ターン目に気絶しない", !u.stunNow); T("1ターン目にスキルを封じられない", !u.locked);
console.log(`ok ${ok} / ng ${ng}`);
