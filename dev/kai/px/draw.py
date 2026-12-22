from PIL import Image
P={'d':(58,54,66),'g':(118,112,124),'w':(222,216,204),'k':(14,12,18),'r':(255,70,56),'b':(122,84,52),'B':(74,50,34),'y':(232,190,84),'c':(94,140,160),'n':(40,34,44)}
def grid(rows,mirror=False):
    if mirror: rows=[r+r[::-1] for r in rows]
    w=max(map(len,rows)); return [list(r.ljust(w,'.')) for r in rows]
def pad(g,l,t,r,b):
    w=len(g[0])+l+r; return [['.']*w for _ in range(t)]+[['.']*l+x+['.']*r for x in g]+[['.']*w for _ in range(b)]
def put(g,x,y,rows):
    for j,r in enumerate(rows):
        for i,c in enumerate(r):
            if c!='.' and 0<=y+j<len(g) and 0<=x+i<len(g[0]): g[y+j][x+i]=c
def save(g,name):
    im=Image.new('RGBA',(len(g[0]),len(g)))
    for y,r in enumerate(g):
        for x,c in enumerate(r):
            if c in P: im.putpixel((x,y),P[c]+(255,))
    im.save(name+'.png'); return im
# 巡礼者
g=grid(["..........dd",".........dgg","........dggg",".......dggww",".......dgwdd",".......dgdkk",".......dgkrk",".......dgkkk",".......ddgkk","......dggddk",".....dgggwgd","....dggggwgg","....dgdggwgy","....dgdggggy","....dgdgggwg","....dgddggyg","....wwddggwg",".....wddggwg",".....ddgggwg",".....dgggdwg",".....dggddgg","....dgggdggg","....dggdggdg","....ddd.dd.d"],True)
g=pad(g,3,4,0,0)
for y in range(3,28): g[y][5]='b' if y%5 else 'B'
put(g,3,0,[".yyy.","y...y","y.b.y",".yby."]); put(g,5,20,["ww","ww"])
save(g,'pilgrim')
# 痩せ犬(左向き)
g=grid([
"....d.........................",
"...dgd........................",
"..dggdd....................d..",
".dggggdd..................dg..",
".dgrkgggd................dg...",
"dggggggggd..............dg....",
"wwkggggggggdddddddddd..dg.....",
".wdwdggggggwggwggwggggdg......",
"..d.ddggggwggwggwgdgggg.......",
"......dggggwggwgddggggd.......",
"......dgggdwdwdd..ddggd.......",
"......dggd.d.d......dggd......",
".....dgddgd.........dgdgd.....",
".....dg.dg..........dg..dg....",
"....dg...dg........dg...dg....",
"....dg...dg.........dg..dg....",
"...wgg..wgg........wgg.wgg....",
])
save(g,'dog')
# 白鴉(白い羽根の傭兵)
g=grid(["..........dg",".........dgg","........dggw","........dgww","........dgdd","........dkkk","........dgkg","........ddgk",".........dgk","......ddddgd","....dggwgdgg","...dgwwggddg","...dgwggddgg","...dgggddggw","....dgddnggw","....dgdnnggg","....dgdnnbbb","....wwdnnbby",".....wdnnggg","......dnggdn","......dnggd.","......dggdd.","......dggd..","......dggd..",".....dgggd..",".....ddddd.."],True)
g=pad(g,2,5,6,0)
put(g,14,0,["....ww.","...www.","..wwwg.",".wwwg..",".wwg...",".wg...."])
for i in range(15): put(g,24+i//3,19-i,["wg"] )
put(g,22,19,[".yyy","wb..","ww.."])
save(g,'crow')
# 眠らぬシオン(大きい・箒)
g=grid(["............dd","..........dddd",".........ddggg","........ddgggg","........dggkkk",".......ddgkkkk",".......dgkkggg",".......dgkgwww",".......dgkgkkg",".......dgkgrkw",".......dgkkgww","........dgkkgw","........dgkkgk",".........dgkkg","......ddddgdww","....ddnnnddgdd","...dnnnnnndggd","..dnnndnnnnddg","..dnndnnnnnndw","..dnndnnnnnnww",".dnnddnnnnnnww",".dnnd.dnnnnnww",".dnnd.dnnnnnyw",".dnnd.dnnnnnww",".dnnd.dnnnnnww",".dwwd.dbbbbbby","..ww..dnnnnnww","..w...dnnndnww","......dnnndnww",".....dnnnndnww",".....dnnndnnww",".....dnnndnnww",".....dnndnnnww","....dnnndnnnww","....dnnndnnnww","....dnndnnnnww","...dnnndnnnndw","...ddnddnndnnd","....d.dd.dd.dd"],True)
g=pad(g,5,2,5,0)
for y in range(2,40): g[y][34]='b'; g[y][35]='B' if y<30 else 'k'
put(g,33,27,["ww.","www"])
put(g,30,31,["...yyyy...","..ybybyb..","..bybybb..",".bybybbyb.",".ybybbybb.",".bybbybkb.","bybbybbkbk","bbybkbbkbk","b.bk.bk.bk"])
save(g,'sion')
ims=[Image.open(n+'.png') for n in('pilgrim','dog','crow','sion')]
S=8;o=Image.new('RGB',(sum(i.width+4 for i in ims)*S,44*S),(0,0,0));x=2
for i in ims: o.paste(i.resize((i.width*S,i.height*S),0),(x*S,(42-i.height)*S),i.resize((i.width*S,i.height*S),0));x+=i.width+4
o.save('sheet.png')
