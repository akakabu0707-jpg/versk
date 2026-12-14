const E=require("../../engine.js");
const diff=process.env.DIFF==="gold"?E.diffMods("gold"):null; const n=+process.argv[2]||8;
const parties=[["ARGUS Assault","ARGUS Support","ARGUS Tank"],["VOLK Assault","VOLK Support","VOLK Tank"],["ARGUS Assault","VOLK Support","VOLK Tank"]];
for(const m of ["harbor","mainst","oldtown"]){ const ids=E.MAPS[m].boss; let line=E.MAPS[m].bossName.padEnd(14);
 for(const P of parties){ let w=0; for(let sd=1;sd<=n;sd++){ E.CFG.party=P; E.CFG.allSkills=false;
   const b=new E.Battle({name:"b",ids},sd*13,{scale:E.STAGES[0].scale,diff}); for(const u of b.party){u.skills=u.pool.slice(0,2); u.hp=Math.round(u.max*0.85);}
   while(!b.result&&b.turn<40){b.startTurn(); b.resolve(E.Bots["先読み"](b));} if(b.result==="win")w++; }
   line+=` ${P[0].split(" ")[0]}系:${w}/${n}`; }
 console.log(line); }
