# 立体(SDF)で組んだ人物を光と影つきで計算し、限られた色のドット絵に落とす
import numpy as np
from PIL import Image
def V(*a): return np.array(a,float)
def ln(p): return np.sqrt((p*p).sum(-1))
def ell(c,r):
    c=V(*c); r=V(*r)
    def f(p):
        q=(p-c); k0=ln(q/r); k1=ln(q/(r*r)); return k0*(k0-1)/np.maximum(k1,1e-6)
    return f
def cap(a,b,ra,rb=None):
    a=V(*a); b=V(*b); rb=ra if rb is None else rb; d=b-a; L=(d@d)+1e-9
    def f(p):
        t=np.clip(((p-a)@d)/L,0,1); return ln(p-a-t[:,None]*d)-(ra+(rb-ra)*t)
    return f
def path(pts,r,r2=None):
    n=len(pts)-1; r2=r if r2 is None else r2
    fs=[cap(pts[i],pts[i+1],r+(r2-r)*i/n,r+(r2-r)*(i+1)/n) for i in range(n)]
    return lambda p: np.min([f(p) for f in fs],0)
def rotm(rx=0,ry=0,rz=0):
    rx,ry,rz=np.radians([rx,ry,rz]); c,s=np.cos,np.sin
    X=np.array([[1,0,0],[0,c(rx),-s(rx)],[0,s(rx),c(rx)]]); Y=np.array([[c(ry),0,s(ry)],[0,1,0],[-s(ry),0,c(ry)]]); Z=np.array([[c(rz),-s(rz),0],[s(rz),c(rz),0],[0,0,1]])
    return Y@X@Z
def box(c,h,r=0.5,rot=(0,0,0)):
    c=V(*c); h=V(*h)-r; M=rotm(*rot)
    def f(p):
        q=np.abs((p-c)@M)-h; return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-r
    return f
def torus(c,R,r,rot=(0,0,0)):
    c=V(*c); M=rotm(*rot)
    def f(p):
        q=(p-c)@M; return np.hypot(np.hypot(q[:,0],q[:,1])-R,q[:,2])-r
    return f
def robe(prof,sq=0.8,folds=9,amp=0.9,cx=0,cz=0,ph=0,tatter=0):
    # prof: [(y,半径)...] 下から上。ひだは下ほど深い
    ys=np.array([a for a,_ in prof],float); rs=np.array([b for _,b in prof],float)
    def f(p):
        x=p[:,0]-cx; z=(p[:,2]-cz)/sq; a=np.arctan2(x,z); y=p[:,1]
        d=np.clip((ys[-1]-y)/(ys[-1]-ys[0]),0,1)
        r=np.interp(y,ys,rs)+amp*d*(np.sin(a*folds+ph+y*.05)+.5*np.sin(a*folds*1.7+1+ph))
        lo=ys[0]+tatter*(np.sin(a*7+ph)+np.sin(a*13+2))
        return np.maximum(np.maximum(np.hypot(x,z)-r,lo-y),y-ys[-1])*.62
    return f
def sub(a,b): return lambda p: np.maximum(a(p),-b(p))
def inter(a,b): return lambda p: np.maximum(a(p),b(p))
def su(k,*fs):
    def f(p):
        d=fs[0](p)
        for g in fs[1:]:
            e=g(p); h=np.clip(.5+.5*(e-d)/k,0,1); d=e*(1-h)+d*h-k*h*(1-h)
        return d
    return f
def noise(p,s=1.0,seed=0):
    q=p*s+seed*7.3
    return (np.sin(q[:,0]*1.7+np.sin(q[:,1]*2.3))+np.sin(q[:,1]*2.1+np.sin(q[:,2]*1.9))+np.sin(q[:,2]*2.7+np.sin(q[:,0]*1.3)))/3
H=lambda s:[tuple(int(s[i:i+2],16) for i in(0,2,4)) for s in s.split()]
# 色: 暗→明。影は青紫、光は少し暖かく寄せる
RAMP={
 'cloth':H('15121c 28232f 403a46 5d555e 80777a a69c98 cbc1b4'),
 'brown':H('170f12 2c1c1c 46302a 65483a 876650 a98a6c c8ad8a'),
 'dark':H('0c0b13 171622 252433 373648 4e4d61 6b6b7e 9292a0'),
 'white':H('26253a 474762 71728a 9c9eac c3c4c6 e2e0d6 f8f4e6'),
 'red':H('220a12 45101a 731b22 a32c2a cc4a38 e87a58 f6b088'),
 'steel':H('12141f 252a3a 3f4759 616b7d 8b96a5 bcc6cd eef4f2'),
 'iron':H('0a0a10 16171f 262831 3a3d47 555962 7b8087 b9bdbd'),
 'gold':H('23130f 4a2a16 7a4a1e ab7429 d6a13f f2cf6e fdf2b4'),
 'wood':H('150d0d 2a1a15 45291d 633f29 85593a a77a52 c69c70'),
 'leath':H('140e10 291a18 432c22 5f412f 7e5a40 9f7a57 c09c76'),
 'skin':H('2a1620 4f2c2e 7c4b42 a87159 cb9876 e4bd98 f5dcbc'),
 'pale':H('201d2c 3b3848 605c69 8a8687 b0aca3 d0ccbd eae6d4'),
 'bone':H('241c1e 4a3f3b 786a5c a5967f cbbd9f e6dcbd f9f3dc'),
 'fur':H('100e14 211d24 363038 50484c 6e6463 918680 b8ada0'),
 'green':H('0d1414 18261f 27392b 3b5139 566b4a 7a8a62 a5ad84'),
 'blue':H('0c1428 14284a 1d4672 2d6e9c 4aa0c4 84d0e2 d2f6f6'),
 'void':H('050409 07060c 0a0910 0e0c15 13111b 191722 211e2b'),
 'eye':H('ff3a28 ff3a28 ff4a30 ff5a3a ff6a44 ff8a5c ffc090'),
 'glow':H('46c4e8 5ad2ee 74def2 92e8f6 b0f0fa d2f8fc ffffff'),
 'fire':H('d04a18 e86a20 f48a2c fca83c ffc858 ffe48a fff8d0'),
}
MET={'steel':1.,'iron':.9,'gold':.9}; EMI={'eye','glow','fire'}
BAY=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]])/16-.47
def render(parts,w,h,yaw=0,pitch=8,ss=3,cx=0,base=4,light=(-.55,.75,.6),rimc=.5,dith=.5,z0=70.,tm_=140.,it=90,edge=2.6,k=1.):
    # parts: [(材質, sdf, 模様 or None)]。模様 t(p) は明るさの増減、または (増減, 材質名, mask)
    M=rotm(pitch,yaw,0)
    w=int(w*k); h=int(h*k); xs=((np.arange(w*ss)+.5)/ss-w/2)/k+cx; ys=(h-(np.arange(h*ss)+.5)/ss)/k-base
    X,Y=np.meshgrid(xs,ys); n=X.size; O=np.stack([X.ravel(),Y.ravel(),np.full(n,z0)],1)
    piv=V(0,0,0); tm=lambda q:(q-piv)@M+piv
    fs=[f for _,f,*_ in parts]
    def D(q): return np.min([f(q) for f in fs],0)
    t=np.zeros(n); act=np.arange(n); hit=np.zeros(n,bool)
    for _ in range(it):
        q=O[act].copy(); q[:,2]-=t[act]; d=D(tm(q)); hh=d<.05; hit[act[hh]]=True
        t[act]+=np.maximum(d*.85,.04); act=act[(~hh)&(t[act]<tm_)]
        if not len(act): break
    idx=np.where(hit)[0]; P=O[idx].copy(); P[:,2]-=t[idx]
    e=.35; nn=np.zeros((len(idx),3))
    for s in np.array([[1,-1,-1],[-1,-1,1],[-1,1,-1],[1,1,1]],float): nn+=s*D(tm(P+s*e))[:,None]
    nn/=np.maximum(ln(nn),1e-6)[:,None]
    Pm=tm(P); al=np.stack([f(Pm) for f in fs]); mi=al.argmin(0)
    L=V(*light); L/=ln(L[None])[0]
    ao=np.ones(len(idx))
    for s in(1.2,3,6): ao-=np.clip(s-D(tm(P+nn*s)),0,s)/s*.24
    sh=np.ones(len(idx)); tt=np.full(len(idx),1.2)
    for _ in range(22): d=D(tm(P+nn*.5+L*tt[:,None])); sh=np.minimum(sh,np.clip(d*3/tt*2+.0,0,1)); tt+=np.clip(d,.6,5)
    dif=np.clip(nn@L,0,1)*(.25+.75*sh); up=nn[:,1]*.5+.5
    hv=L+V(0,0,1); hv/=ln(hv[None])[0]; spec=np.clip(nn@hv,0,1)
    rim=np.clip(1-nn[:,2],0,1)**2.2*np.clip(nn[:,0]*(-np.sign(L[0]))+.35,0,1)
    val=.10+.62*dif+.20*up*ao+.05; val*=.45+.55*np.clip(ao,0,1); val+=rim*rimc*.42
    names=[p[0] for p in parts]; mats=np.array(names,dtype=object)[mi]
    for k,p in enumerate(parts):
        m=mi==k
        if not m.any(): continue
        g=MET.get(p[0],0)
        if g: val[m]=val[m]*.82+g*(spec[m]**14*.75+spec[m]**4*.16)*(.35+.65*sh[m])
        if len(p)>2 and p[2] is not None:
            r=p[2](Pm[m])
            if isinstance(r,tuple):
                val[m]+=r[0]; mm=mats[m]; mm[r[2]]=r[1]; mats[m]=mm
            else: val[m]+=r
    val=np.clip(val,0,.999)
    # ss×ss を1ドットに: 多数派の材質を選び、その明るさの平均を段階に落とす
    ml=sorted(set(mats)); A=np.zeros((len(ml),h,w)); S=np.zeros_like(A); Z=np.full((h,w),-1e3)
    py,px=np.divmod(idx,w*ss); py//=ss; px//=ss; code=np.array([ml.index(x) for x in mats])
    np.add.at(A,(code,py,px),1); np.add.at(S,(code,py,px),val); np.maximum.at(Z,(py,px),P[:,2])
    pri=np.array([1.9 if m in EMI else 1 for m in ml])[:,None,None]
    b=(A*pri).argmax(0); cnt=A.sum(0); on=cnt>=ss*ss*.42
    v=np.take_along_axis(S,b[None],0)[0]/np.maximum(np.take_along_axis(A,b[None],0)[0],1)
    lv=v*7+BAY[np.arange(h)[:,None]%4,np.arange(w)[None]%4]*dith
    lv=np.clip(np.floor(lv),0,6).astype(int)
    # 奥行きの段差に暗い線を入れて、重なりを読ませる
    pad=np.pad(np.where(on,Z,1e3*0-999),1,constant_values=-999); near=np.max([pad[:-2,1:-1],pad[2:,1:-1],pad[1:-1,:-2],pad[1:-1,2:]],0)
    emi=np.array([m in EMI for m in ml])[b]
    lv=np.where(on&~emi&(near-Z>edge),np.maximum(lv-2,0),lv)
    out=np.zeros((h,w,4),np.uint8)
    R=np.array([RAMP[m] for m in ml]); out[...,:3]=R[b,lv]; out[...,3]=on*255
    # 外側に暗い縁
    o=np.pad(on,1); ed=(o[:-2,1:-1]|o[2:,1:-1]|o[1:-1,:-2]|o[1:-1,2:])&~on
    out[ed]=(6,5,10,255)
    im=Image.fromarray(out); im.z=Z; return im
def crop(im):
    b=im.getbbox(); return im.crop(b)
