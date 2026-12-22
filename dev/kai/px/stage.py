exec(open('draw.py').read().split("ims=[")[0])
# 向きを付ける: 頭を進む側へずらし、反対側を暗くする。dir=-1 左向き(敵) / 1 右向き(味方)
def turn(g,y0,y1,d,n=1,cx=None):
    w=len(g[0]); cx=w/2 if cx is None else cx
    for y in range(y0,y1):
        r=g[y]; g[y]=(r[n:]+['.']*n) if d<0 else (['.']*n+r[:-n])
def shade(g,d,cx):
    for r in g:
        for x,c in enumerate(r):
            if (x-cx)*d<-1 and c in 'wg': r[x]={'w':'g','g':'d'}[c] if (x-cx)*d<-4 or c=='w' else c
def load(n):
    im=Image.open(n+'.png'); inv={v:k for k,v in P.items()}
    return [[inv[im.getpixel((x,y))[:3]] if im.getpixel((x,y))[3] else '.' for x in range(im.width)] for y in range(im.height)]
P.update({'R':(176,44,44),'C':(98,200,224),'s':(170,176,186),'N':(30,44,58)})
# --- 敵(左向き) ---
g=load('pilgrim'); shade([r[8:] for r in g],-1,0) if 0 else None
for r in g[4:]:
    for x in range(18,len(r)):
        r[x]={'w':'g','g':'d'}.get(r[x],r[x])
h=[r[8:26] for r in g[3:14]]
for j,r in enumerate(h):
    g[3+j][8:26]=r[1:]+['.']
save(g,'e_pilgrim')
g=load('crow'); w=len(g[0])
for y in range(6,len(g)):
    for x in range(22,w): g[y][x]='.' if y<12 or x>=24 or g[y][x] in 'yb' else g[y][x]
for y in range(6,17): g[y]=g[y][1:]+['.']
for r in g[6:]:
    for x in range(17,w): r[x]={'w':'g','g':'d'}.get(r[x],r[x])
g=pad(g,9,0,0,0)
for i in range(17): put(g,9-i//2,20-i,["ws"])
put(g,8,21,["yyy.",".bww"])
g=[r[:-5] for r in g]
save(g,'e_crow')
g=[r[::-1] for r in load('sion')]
for y in range(5,17): g[y][8:]=(g[y][8:])[2:]+['.','.']
w=len(g[0])
for r in g[4:]:
    for x in range(24,w): r[x]={'w':'g','g':'d','n':'k'}.get(r[x],r[x])
save(g,'e_sion')
save(load('dog'),'e_dog')
# --- 味方(右向き) ---
# アタッカー: 赤い襟巻き、長剣を前に構える
g=grid([
"......dddd............",
".....dggggd...........",
"....dggggggd..........",
"....dgggkkkkd.........",
"....dggkkkwkd.........",
"....dggkkkkkd.........",
".....dRRRRRd..........",
"R...RRRRRRRd..........",
"RRRRRnnggggdd.........",
".RRR.dnnggggwd........",
"..R..dnnngggwgd.......",
".....dnndngggggww.....",
".....dnnddnngggww.....",
".....dnnnbbbbyd.......",
".....dnnnngggd........",
"....dnnnnnnggd........",
"....dnnndnnggd........",
"...dnnnd.dngggd.......",
"...dnnnd..dnggd.......",
"...dggd...dnggd.......",
"...dggd....dggd.......",
"..ddggd....dgggd......",
"..ddddd....ddddd......"])
g=pad(g,0,8,3,0)
for i in range(13): put(g,16+i,13-i,["ws"])
put(g,14,12,["y..","yy.",".yy"])
save(g,'a_atk')
# サポーター: 青白い長衣、香炉を提げる
g=grid([
".....ddddd............",
"....dwwwwwd...........",
"...dwwwwwwwd..........",
"...dwwwkkkkd..........",
"...dwwkkkCkd..........",
"...dwwkkkkkd..........",
"...dgwwkkkd...........",
"....dgwwwwd...........",
"...dgwwwwwwd..........",
"..dgwwCwwwwwdd........",
"..dgwwCwwwwwwwd.......",
"..dgwwwCwwwwwwggg.....",
"..dggwwCwwdddddgg.....",
"..dggwwwCCCCd..y......",
"..dggwwwwCwwd..y......",
"..dggwwwwCwwd..y......",
"..dgggwwwCwwd.yyy.....",
"..dgggwwwCwwdyCCCy....",
"..dgggwwwCwwdyCwCy....",
"..dgggwwwCwwd.yyy.....",
".dggggwwwCwwwd........",
".dgggwgwwCwgwd........",
".dddddddddddddd......."])
g=pad(g,0,2,1,0)
save(g,'a_sup')
# タンク: 重い鎧、体を覆う大盾を前に
g=grid([
"......ddddd.............",
".....dsssssd............",
"....dsssswwwd...........",
"....dssskkkkkd..........",
"....dsssssskwd...yyyy...",
"....dgsskskswd..yBbbBy..",
"...dddgsssssd..yBbbbbBy.",
"..dgsssdddddd.yBbbyybbBy",
".dgssssswggsd.yBbbyybbBy",
".dgsssssswgsd.yBbbyybbBy",
".dggssddssgssdyBbbyybbBy",
".dgggd.dsssssgyByyyyyyBy",
".dggd..dsssssgyByyyyyyBy",
".dggd..dgssswdyBbbyybbBy",
".dwwd..dbbbyyd.yBbyybBy.",
"..ww..dgssssgd.yBbyybBy.",
"......dgssdssd.yBbyybBy.",
".....dggsd.dsgd.yBbbBy..",
".....dgsd..dgsd.yBbbBy..",
".....dgsd..dgsd..yBBy...",
".....dgsd..dgsd...yy....",
"....ddgsd..dgssd........",
"....ddddd..ddddd........"])
g=pad(g,0,0,2,0)
save(g,'a_tank')
ns=['a_atk','a_sup','a_tank','e_pilgrim','e_dog','e_crow','e_sion']
ims=[Image.open(n+'.png') for n in ns]
import base64,json
json.dump({n:['data:image/png;base64,'+base64.b64encode(open(n+'.png','rb').read()).decode(),*Image.open(n+'.png').size] for n in ns},open('sprites.json','w'))
S=6;o=Image.new('RGB',(sum(i.width+4 for i in ims)*S,47*S),(0,0,0));x=2
for i in ims: k=i.resize((i.width*S,i.height*S),0); o.paste(k,(x*S,(46-i.height)*S),k);x+=i.width+4
o.save('sheet.png')
