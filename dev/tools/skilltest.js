const E=require('/home/claude/refactor/engine.js');
const NEW=Object.values(E.ROLE_POOL).flat().slice(0);
const ids=process.argv.slice(2).length?process.argv.slice(2):Object.keys(E.SKILLS);
let bad=0;
for(const id of ids){
  try{
    E.CFG.party=["ARGUS Assault","ARGUS Support","ARGUS Tank"]; E.CFG.allSkills=true;
    const b=new E.Battle({name:"t",ids:["strayS","argus","sniper"]},7);
    const u=b.party[0]; u.skills=[id]; b.items=["medkit","grenade"];
    b.party[1].bleed=true; b.party[2].hp=40;
    for(let turn=0;turn<3&&!b.result;turn++){
      b.startTurn(); b.ap=9;
      const sk=E.SKILLS[id]; const en=b.alive(b.enemies);
      if(id==="gouge"||id==="bloodScent") for(const e of en){e.lacer=3;e.lacerV=6;}
      if(id==="huntEnd") for(const e of en){e.mark=2;e.markV=20;}
      let t=null; if(sk.tgt==="enemy")t=en[0]; else if(sk.tgt==="ally")t=b.party[1]; else if(sk.tgt==="other")t=b.party[1]; else if(sk.tgt==="down")t=null;
      const acts=[{actor:u,kind:"skill",skill:id,target:t},...b.alive(b.party).slice(1).map(x=>({actor:x,kind:"attack",target:en[0]}))];
      if(sk.free){ b.useFree(u,id); acts[0]={actor:u,kind:"attack",target:en[0]}; }
      b.resolve(acts.filter(a=>a.actor.hp>0));
    }
    const nm=E.SKILLS[id].name; const lines=b.log.filter(l=>l.t.includes(nm)||l.by===u.id).map(l=>l.t).slice(0,4);
    if(process.argv.length>2||!ids.includes) console.log(id,nm,"|",lines.join(" / "));
  }catch(e){bad++;console.log("ERR",id,e.stack.split("\n").slice(0,3).join(" "));}
}
console.log("errors",bad,"of",ids.length);
