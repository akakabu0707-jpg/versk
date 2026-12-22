# 輪郭線+ベタ塗り3段で組むドット絵。部品を奥から順に重ねる
import numpy as np
from PIL import Image, ImageDraw
h=lambda s:tuple(int(s[i:i+2],16) for i in(0,2,4))
# 輪郭, 影, 中, 明, 光
PAL={k:[h(x) for x in v.split()] for k,v in {
 'skin':'5a2a26 c07a58 eeb48c ffdcb8 fff0d8','skinp':'53343c a8848a dcbcb4 f6e2d4 fffaf0',
 'ash':'2a2836 5c5a70 8f8ea4 c4c4d2 f0f0f6','blackh':'0e0c18 1f1d30 353450 565a7c 8a92b4','gold':'4a2414 9a5a1c d8982c f6cf58 fff6b4','brownh':'2c1412 5a2c1c 8c4a28 bc7440 e4ac6c',
 'red':'3c0a16 7c1420 b8242a e24c3a ff8c64','coat':'14121e 262536 3b3b52 565871 7f839c','leath':'2a1512 55301f 82502f ae7844 d8aa70','cloth':'2c2824 6a6258 a09684 d0c6b0 f4eedc',
 'white':'3a3850 8c90b0 c8cce0 f2f2f6 ffffff','blue':'0e1c40 1c4080 2f6cb4 58a4e0 a8e0fc','steel':'1c2030 4a546c 8090a8 b8c8d8 f4fcff','iron':'14141e 30323f 50545f 7c828e b4bcc4','green':'10241c 24503a 3e7c50 6cac68 a8d890','wood':'2a1610 5a3420 8a5834 b48450 d8b078','dark':'0c0a14 1a1826 2a283a 3e3d54 5c5c78'}.items()}
class Cv:
    def __init__(s,w=84,h_=80): s.w,s.h=w,h_; s.a=np.zeros((h_,w,4),np.uint8)
    def mask(s,pts,smooth=False):
        if smooth: pts=cat(pts)
        K=8; im=Image.new('L',(s.w*K,s.h*K)); ImageDraw.Draw(im).polygon([(x*K,y*K) for x,y in pts],fill=1)
        return np.asarray(im).reshape(s.h,K,s.w,K).mean((1,3))>=.5
    # sh/hl: 影・光の幅(光は左上から)。lines: 中に引く線 [(点列, 段)]
    def part(s,m,mat,sh=(-1.6,-2),hl=(1,1),lines=(),out=True,base=2,spots=(),shapes=()):
        p=PAL[mat]; m=m.copy()
        if out: s.edge(m,p[0])
        lv=np.full(m.shape,base)
        if sh:
            for f in((1,) ): lv[m&~shift(m,sh[0],sh[1])]=base-1
        if hl:
            t=m&~shift(m,hl[0],hl[1])&shift(m,sh[0],sh[1]) if sh else m&~shift(m,hl[0],hl[1]); lv[t]=base+1
        for pts,l in shapes: lv[m&s.mask(pts)]=l
        for pts,l in lines:
            for x,y in poly(pts):
                if 0<=y<s.h and 0<=x<s.w and m[y,x]: lv[y,x]=l
        for x,y,l in spots:
            if m[y,x]: lv[y,x]=l
        c=np.array(p)[np.clip(lv,0,4)]; s.a[m,:3]=c[m]; s.a[m,3]=255
    def edge(s,m,c):
        o=(shift(m,1,0)|shift(m,-1,0)|shift(m,0,1)|shift(m,0,-1))&~m; s.a[o,:3]=c; s.a[o,3]=255
    def poly(s,pts,mat,smooth=False,**k): m=s.mask(pts,smooth); s.part(m,mat,**k); return m
    def limb(s,pts,ws,mat,**k):
        K=8; im=Image.new('L',(s.w*K,s.h*K)); d=ImageDraw.Draw(im)
        for i in range(len(pts)-1):
            for t in np.linspace(0,1,40):
                x=pts[i][0]+(pts[i+1][0]-pts[i][0])*t; y=pts[i][1]+(pts[i+1][1]-pts[i][1])*t; r=ws[i]+(ws[i+1]-ws[i])*t; d.ellipse([(x-r)*K,(y-r)*K,(x+r)*K,(y+r)*K],fill=1)
        m=np.asarray(im).reshape(s.h,K,s.w,K).mean((1,3))>=.5; s.part(m,mat,**k); return m
    def dots(s,x,y,rows,cols):
        for j,r in enumerate(rows):
            for i,c in enumerate(r):
                if c in cols: s.a[y+j,x+i]=(*h(cols[c]),255)
    def img(s): im=Image.fromarray(s.a); return im.crop(im.getbbox())
def shift(m,dx,dy):
    dx,dy=int(round(dx)),int(round(dy)); o=np.zeros_like(m); H,W=m.shape
    o[max(dy,0):H+min(dy,0),max(dx,0):W+min(dx,0)]=m[max(-dy,0):H+min(-dy,0),max(-dx,0):W+min(-dx,0)]; return o
def poly(pts):
    o=[]
    for (x0,y0),(x1,y1) in zip(pts,pts[1:]):
        n=max(abs(x1-x0),abs(y1-y0),1); n=int(np.ceil(n)); o+=[(int(round(x0+(x1-x0)*i/n)),int(round(y0+(y1-y0)*i/n))) for i in range(n+1)]
    return o
def cat(p,n=6):
    p=[np.array(q,float) for q in p]; L=len(p); o=[]
    for i in range(L):
        a,b,c,d=p[i-1],p[i],p[(i+1)%L],p[(i+2)%L]
        for t in np.linspace(0,1,n,endpoint=False): o.append(tuple(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3)))
    return o
