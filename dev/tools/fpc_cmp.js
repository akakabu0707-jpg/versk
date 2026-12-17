const a=JSON.parse(require("fs").readFileSync(process.argv[2])),b=JSON.parse(require("fs").readFileSync(process.argv[3]));
let ok=0,ng=[];for(const k in a){if(a[k]===b[k])ok++;else ng.push(k)}console.log(`${ok}/${Object.keys(a).length}`, ng.slice(0,10).join(" "));
