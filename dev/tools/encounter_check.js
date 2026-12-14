const E=require("../../engine.js");
const st=+process.argv[2]; const S=E.STAGES[st-1]; const kind=process.argv[3]||"elite"; const n=+process.argv[4]||6;
for(const ids of S[kind]){ let w=0,hp=0; for(let sd=1;sd<=n;sd++){ E.CFG.party=["ARGUS Assault","ARGUS Support","ARGUS Tank"]; E.CFG.allSkills=false;
  const b=new E.Battle({name:"t",ids},sd*7,{scale:S.scale}); for(const u of b.party){ u.skills=u.pool.slice(0,2); }
  while(!b.result&&b.turn<40){b.startTurn(); b.resolve(E.Bots["先読み"](b));} if(b.result==="win"){w++; hp+=b.party.reduce((a,u)=>a+Math.max(0,u.hp),0)/b.party.reduce((a,u)=>a+u.max,0);} }
 console.log(ids.join("+").padEnd(34), "win",w+"/"+n, "hpLeft", (w?hp/w:0).toFixed(2)); }
