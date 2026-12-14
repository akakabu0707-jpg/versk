import os
W="/home/claude/web"; eng=open(f"{W}/engine.js").read()
hook="\nwindow.__t={get R(){return R},get B(){return B},route:typeof route!=='undefined'?route:null,set R(v){R=v}};\n"
for src,outs,test in [("term.src.html",["term.html","term/index.html"],"/tmp/term_test.html"),("index.src.html",["index.html"],"/tmp/test.html")]:
    s=open(f"{W}/{src}").read(); assert s.count("/*ENGINE*/")==1
    page=s.replace("/*ENGINE*/",eng)
    for o in outs: open(f"{W}/{o}","w").write(page)
    j=page.find("let R = null") if "let R = null" in page else page.find("let B, R = null")
    k=page.find("</script>", j); st=page.rfind("<script>", 0, j)
    i=page.rfind("}", j, k) if page[st+8:st+11].strip().startswith("{") else k
    open(test,"w").write(page[:i]+hook+page[i:])
print("ok")
