from pxr import *
import sys
RAMP['stone']=H('0b0d16 151824 222735 323949 454d5e 5d6575 7a8290'); RAMP['earth']=H('0d0b10 19151a 292226 3b3131 4f423e 66564e 7f6d60'); RAMP['moss']=H('0a0e12 12191c 1d2729 2b382f 3b4a3a 4e5f49 65785e')
RAMP['canvas']=H('14101a 262029 3f353c 5c4c4d 7a675f 988375 b5a18e')
W_,H_=357,322; KS=4/3
def h2(a,b): v=np.sin(a*127.1+b*311.7)*43758.5453; return v-np.floor(v)
def vn(x,z,s,seed=0):
    x=x*s+seed*17.3; z=z*s+seed*9.1; i=np.floor(x); j=np.floor(z); u=x-i; w=z-j; u=u*u*(3-2*u); w=w*w*(3-2*w)
    return ((h2(i,j)*(1-u)+h2(i+1,j)*u)*(1-w)+(h2(i,j+1)*(1-u)+h2(i+1,j+1)*u)*w)*2-1
def patch(p,s,seed): return vn(p[:,0],p[:,2]*.9+p[:,1],s,seed)*.6+vn(p[:,0],p[:,2]+p[:,1],s*2.7,seed+1)*.4+vn(p[:,0],p[:,2]+p[:,1],s*8,seed+2)*.22
def slabs(sx,sz,mat2='moss',th=.3,gap=.75):
    def t(p):
        r=np.floor(p[:,2]/sz); x=p[:,0]+(r%2)*sx/2+h2(r,3.)*4; c=np.floor(x/sx); fx=x-c*sx; fz=p[:,2]-r*sz
        e=np.minimum(np.minimum(fx,sx-fx)*1.0,np.minimum(fz,sz-fz)*.55); v=(h2(c,r)-.5)*.16+.045*noise(p,.5)+.03*noise(p,1.7)
        crack=(np.abs(np.sin(p[:,0]*.21+3*np.sin(p[:,2]*.09+c))*9)<.16)&(h2(c+7,r)>.62)
        v=np.where(e<gap,-.24,np.where(e<gap+.9,v+.07,v)); v=np.where(crack,v-.18,v)
        return v,mat2,(patch(p,.022,3)+np.where(e<gap+1.2,.16,0)>th)
    return t
def ground(p): return p[:,1]+.0
def earth(p): return (p[:,1]-1.6*vn(p[:,0],p[:,2],.05,1)-.8*vn(p[:,0],p[:,2],.16,2))*.8
def brick(sx,sy):
    def t(p):
        r=np.floor(p[:,1]/sy); x=p[:,0]+p[:,2]*.5+(r%2)*sx/2; c=np.floor(x/sx); fx=x-c*sx; fy=p[:,1]-r*sy; e=np.minimum(np.minimum(fx,sx-fx),np.minimum(fy,sy-fy))
        v=(h2(c,r)-.5)*.18+.05*noise(p,.5); return np.where(e<.8,-.22,np.where((fy>sy-1.9),v+.09,v)),'moss',(patch(p,.03,2)>.3)
    return t
def grave(x,z,k,s=1,rot=(0,0,0)):
    c=(x,0,z); st=lambda p:.06*noise(p,.6)-.0
    if k==0: return [('stone',su(1,box((x,13*s,z),(7*s,14*s,2.4*s),1,rot),inter(ell((x,26*s,z),(7*s,8*s,2.6*s)),box((x,30*s,z),(9*s,9*s,2.6*s),.5,rot))),lambda p:.06*noise(p,.5)-.2*(np.abs(((p[:,1]-14*s)%4)-2)<.5)*(np.abs(p[:,0]-x)<4*s)*(p[:,1]>12*s)*(p[:,1]<25*s))]
    if k==1: return [('stone',box((x,18*s,z),(2.3*s,20*s,2.2*s),.7,rot),st),('stone',box((x,28*s,z),(9*s,2.3*s,2.2*s),.7,rot),st),('stone',box((x,2,z),(6*s,3*s,5*s),.8),st)]
    return [('stone',box((x,7*s,z),(6.4*s,8*s,2.4*s),1.2,rot),st)]
def steps():
    P=[('stone',ground,slabs(34,40))]
    for i in range(9): P.append(('stone',box((0,-6+i*9+4.5,-250-i*22),(88-i*2,9,14),.8),lambda p:(.05*noise(p,.5)-.12*(np.abs((p[:,0]%30)-15)<.7),'moss',patch(p,.04,4)>.3)))
    for s in(-1,1): P+=[('stone',box((s*98,36,-300),(9,44,70),1.5),brick(16,9)),('stone',box((s*98,54,-226),(10,56,10),1.5),brick(12,9)),('stone',ell((s*98,116,-226),(9,10,9)),fold_())]
    for x,z,k,s,r in[(-124,-215,0,1.3,(0,10,-7)),(-70,-236,1,1.1,(0,0,5)),(124,-205,1,1.4,(0,0,-6)),(72,-238,0,1.1,(0,-8,5)),(-128,-120,2,1.3,(0,0,9)),(130,-100,0,1.1,(0,0,8)),(-122,60,1,1.0,(0,0,-10)),(127,90,2,1.3,(0,0,-6)),(-40,-262,2,1,(0,0,4))]: P+=grave(x,z,k,s,r)
    return P,(0,.55)
fold_=lambda:(lambda p:.06*noise(p,.5))
def gate():
    P=[('stone',ground,slabs(26,30,th=.2))]
    wall=lambda x,w,h,jag: [('stone',lambda p:np.maximum(box((x,h/2,-262),(w,h/2+4,14),1)(p),p[:,1]-(h-jag*(np.abs(np.sin(p[:,0]*.09+x))*1.0+.5*np.sin(np.floor(p[:,0]/9)*2.3))))*.7,brick(18,10))]
    P+=wall(-104,46,96,20)+wall(104,46,70,24)
    for s,h in((-1,150),(1,112)): P+=[('stone',lambda p,s=s,h=h:np.maximum(box((s*50,h/2,-256),(13,h/2+4,18),1)(p),p[:,1]-(h-7*np.abs(np.sin(np.floor(p[:,0]/6)*1.7+s))))*.8,brick(14,11))]
    arch=lambda p:np.maximum(np.maximum(np.abs(np.hypot(p[:,0],(p[:,1]-86)*1.0)-46)-9,np.abs(p[:,2]+256)-12),np.where(p[:,0]>6,p[:,0]-6+4*np.sin(p[:,1]*.5),86-p[:,1]))*.7
    P+=[('stone',arch,lambda p:.05*noise(p,.5)-.22*(np.abs(np.sin(np.arctan2(p[:,1]-86,p[:,0])*10))<.12))]
    rng=np.random.RandomState(2)
    for i in range(20):
        x=rng.uniform(-130,130); z=rng.choice([rng.uniform(-245,-205),rng.uniform(-245,-190)]); r=rng.uniform(3,10); P.append(('stone',box((x,r*.6,z),(r*1.3,r*.8,r),1.4,(rng.uniform(-25,25),rng.uniform(0,90),rng.uniform(-25,25))),fold_()))
    for x,z,r in((-128,-60,8),(-120,-40,5),(129,20,9),(122,40,5),(-130,130,8),(128,150,6)): P.append(('stone',box((x,r*.5,z),(r*1.3,r*.8,r),1.4,(12,x,18)),fold_()))
    for i in range(5): P.append(('iron',cap((-34+i*9,60,-262),(-34+i*9,118-abs(i-3)*3,-262),1.3,1.3),None))
    P.append(('iron',box((-16,72,-262),(24,1.6,1.4),.4),None))
    return P,(-.0,.62)
def camp():
    P=[('earth',earth,lambda p:(.06*noise(p,.25)+.05*noise(p,.8)-.12*((h2(np.floor(p[:,0]/5),np.floor(p[:,2]/8))>.955)),'moss',patch(p,.02,5)>.22))]
    def tent(x,z,w,h,m='canvas'):
        f=lambda p:np.maximum(np.maximum((np.abs(p[:,0]-x)*h+(p[:,1]-h)*w)/np.hypot(w,h)+1.0*np.sin(p[:,2]*.16)*(1-p[:,1]/h),np.abs(p[:,2]-z)-34),-p[:,1])*.8
        P.extend([(m,sub(f,lambda p:np.maximum((np.abs(p[:,0]-x)*h*1.0+(p[:,1]-h*.72)*w*.36)/np.hypot(w*.36,h),np.abs(p[:,2]-z-36)-12)),lambda p:.06*noise(p,.3)+.07*np.sin(p[:,2]*.3)-.14*(np.abs((p[:,1]%15)-7)<.5)),('void',lambda p:np.maximum(f(p)+2,np.abs(p[:,2]-z-20)-8),None),('wood',cap((x-4,h+9,z+33),(x+3,h-6,z+33),1.3),None),('wood',cap((x+4,h+9,z+33),(x-3,h-6,z+33),1.3),None)])
    tent(-92,-262,46,72); tent(98,-272,50,80); tent(6,-322,38,60)
    for x,z,h in((-38,-236,96),(48,-240,110)): 
        P.extend([('wood',cap((x,0,z),(x,h,z),1.5),None),('wood',cap((x-13,h-6,z),(x+13,h-6,z),1.1),None),('red',lambda p,x=x,z=z,h=h:np.maximum(np.maximum(np.abs(p[:,0]-x)-10.5,np.abs(p[:,2]-z-2*np.sin(p[:,1]*.12))-.8),np.maximum(p[:,1]-(h-7),(h-52+7*np.abs(np.sin((p[:,0]-x)*.45)))-p[:,1]))*.7,lambda p,x=x,h=h:(.08*np.sin(p[:,0]*.6)-.12,'gold',np.abs(np.hypot(p[:,0]-x,p[:,1]-h+25)-5)<.9))])
    P.extend([('stone',lambda p:np.min([ell((4+15*np.sin(a),2.5,-226+13*np.cos(a)),(4,3.6,4))(p) for a in np.linspace(0,6.28,11)[:-1]],0),fold_()),('fire',su(3,ell((4,7,-226),(8,8,6)),ell((1,15,-226),(4,9,4)),ell((8,17,-226),(3,8,3))),lambda p:-.35*np.clip((p[:,1]-6)/18,0,1)+.3),('wood',cap((-7,3,-222),(13,6,-229),2.2),None),('wood',cap((14,3,-221),(-5,6,-230),2.2),None)])
    for x,z in((-126,-90),(124,-70)): P.extend([('wood',box((x,8,z),(11,9,9),.8,(0,12,0)),lambda p:-.2*(np.abs((p[:,1]%6)-3)<.5)+.05*noise(p,.7)),('canvas',cap((x-8,20,z+3),(x+8,20,z+3),4.6),lambda p:.12*np.sin(p[:,0]*1.0))])
    for x,z in((-128,80),(130,110)): P.extend([('wood',cap((x-12,4,z),(x+12,5,z+4),4.6),lambda p:.1*np.sin(p[:,0]*.8)),('wood',cap((x-8,11,z-2),(x+10,11,z+3),4.2),None)])
    return P,(0,.6)
def make(n):
    P,(cx,k)={'steps':steps,'gate':gate,'camp':camp}[n]()
    pit=27; im=render(P,268,242,0,pit,2,k=KS,base=36,light=(-.5,.8,.42),dith=.6,z0=520.,tm_=1150.,it=150,edge=9)
    a=np.asarray(im).astype(float); on=a[...,3]>0; rgb=a[...,:3].copy(); rgb[~on]=0
    H2,W2=a.shape[:2]; yy,xx=np.mgrid[0:H2,0:W2]; by,bx=yy,xx; yy=yy/KS; xx=xx/KS; WW=268
    # 空: 霧のグラデーションと月明かり(段階を絞る)
    g=np.clip(1-yy/150,0,1); d=np.hypot((xx-WW*.5)/1.2,yy-34); glow=np.clip(1-d/95,0,1)
    v=np.floor((.12+.5*glow**1.5+.12*g)*9+BAY[by%4,bx%4]*.9)/9
    warm=n=='camp'; sky=np.stack([30+v*(110 if warm else 74),28+v*(74 if warm else 92),44+v*(78 if warm else 128)],-1)*.62
    rgb[~on]=sky[~on]
    # 奥ほど霧に沈め、戦う場所の周りは暗く落として人物を立てる
    far=np.clip((150-yy)/80,0,1)[...,None]*on[...,None]; fog=np.array([58,46,54] if warm else [44,50,72])*.8
    rgb=rgb*(1-far*.42)+fog*far*.42
    if warm:
        l=np.clip(1-np.hypot((xx-WW/2-4),(yy-122)*1.5)/120,0,1)[...,None]**1.6; rgb=rgb*(1+l*np.array([1.0,.45,.05]))
    side=np.clip((np.abs(xx-WW/2)-70)/90,0,1); low=np.clip((yy-185)/60,0,1); mul=k*.98*(1-.35*side**1.5)*(1-.55*low**1.3)
    rgb*=mul[...,None]
    q=Image.fromarray(np.clip(rgb,0,255).astype(np.uint8)).quantize(40,dither=0); q.save('bg_'+n+'.png',optimize=True)
if __name__=='__main__':
    from multiprocessing import Pool
    ns=sys.argv[1:] or ['steps','gate','camp']
    with Pool(2) as p: p.map(make,ns)
    o=Image.new('RGB',(357*len(ns)+10*len(ns),322))
    for i,n in enumerate(ns): o.paste(Image.open(f'bg_{n}.png').convert('RGB').resize((357,322),0),(i*(357+10),0))
    o.save('bgs.png')
