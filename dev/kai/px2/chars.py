from pxr import *
import sys
# ---- 部品 ----
def fold(s=.35,a=.07,seed=0): return lambda p: a*noise(p,s,seed)
def trim(y0,y1,mat,base=fold()): return lambda p:(base(p),mat,(p[:,1]>y0)&(p[:,1]<y1))
def hood(c,mat,r=6.6,eyes='eye',ey=.0,tex=None,face='void',es=.95):
    x,y,z=c; o=[(mat,sub(su(2,ell((x,y,z-.6),(r,r*1.12,r*1.05)),ell((x,y+r*.55,z-r*.55),(r*.62,r*.8,r*.8)),ell((x,y-r*.95,z-1),(r*1.05,r*.55,r*.95))),ell((x,y-.6,z+r*.95),(r*.66,r*.86,r*.75))),tex or fold(.6)),
        (face,ell((x,y-.4,z+.4),(r*.72,r*.85,r*.72)),None)]
    if eyes: o+=[(eyes,ell((x+s*2.1,y+.2+ey,z+r*.72),(es,es*.8,1.0)),None) for s in(-1,1)]
    return o
def arm(sh,el,ha,mat,r=2.9,hand='skin',cuff=None,r2=None):
    o=[(mat,su(1.2,cap(sh,el,r*1.12,r),cap(el,ha,r,(r2 or r*.82))),fold(.7,.09,3)),(hand,ell(tuple(V(*ha)+(V(*ha)-V(*el))/max(np.linalg.norm(V(*ha)-V(*el)),1)*1.6),(1.9,1.9,1.9)),None)]
    if cuff: d=(V(*ha)-V(*el)); d/=np.linalg.norm(d); o.append((cuff,cap(V(*ha)-d*2.6,V(*ha)-d*.4,r*1.08),None))
    return o
def legs(mat,boot,w=4.2,hip=26,st=3,r=3.4,plate=None):
    o=[]
    for s,z in((-1,-st),(1,st)):
        k=(s*(w+.6),hip*.52,z+1.4); f=(s*(w+1.1),3.4,z)
        o+=[(mat,su(1.2,cap((s*w*.75,hip,0),k,r*1.18,r*.9),cap(k,f,r*.9,r*.78)),fold(.7)),(boot,su(1,cap((f[0],hip*.36,f[2]),(f[0],2,f[2]),r*.95,r*.9),ell((f[0]+s*.4,1.7,f[2]+2.6),(2.5,1.9,4.4))),None)]
        if plate: o+=[(plate,ell((k[0],k[1]+.5,k[2]+1.2),(r*1.05,r*1.05,r*1.05)),None),(plate,cap((f[0],hip*.40,f[2]+.7),(f[0],3.4,f[2]+.7),r*.98,r*.8),lambda p:.05*np.sin(p[:,1]*2.6))]
    return o
def belt(y,rx,rz,mat='leath',buck='gold',h=1.3):
    return [(mat,inter(ell((0,y,0),(rx,h*6,rz)),box((0,y,0),(30,h,30),.2)),None),(buck,box((0,y,rz),(1.7,1.5,.8),.4),None)]
def beads(pts,r=.95,mat='gold',n=11):
    pts=np.array(pts,float); t=np.linspace(0,len(pts)-1,n); c=np.stack([np.interp(t,range(len(pts)),pts[:,i]) for i in range(3)],1)
    return [(mat,lambda p: np.min([ln(p-q)-r for q in c],0),None)]
def chain(a,b,mat='iron',sag=0,n=9,r=.55):
    a,b=V(*a),V(*b); ts=np.linspace(0,1,n); return beads([a+(b-a)*t-V(0,sag*4*t*(1-t),0) for t in ts],r,mat,n)
def blade(a,b,w,mat='steel',th=.55,face=(0,0,1)):
    a,b=V(*a),V(*b); d=b-a; L=np.linalg.norm(d); d/=L; s=np.cross(d,V(*face)); s/=np.linalg.norm(s); q=np.cross(s,d)
    def f(p):
        u=(p-a)@d; v=np.abs((p-a)@s); k=np.abs((p-a)@q); ww=w*np.clip((L-u)/(w*2.6),0,1)
        return np.maximum(np.maximum(v+k*1.2-ww,k-th*2),np.maximum(-u,u-L))*.6
    return (mat,f,lambda p:np.where(np.abs((p-a)@s)<w*.28,-.16,.06))
# ---- 味方(右向き) ----
def attacker():
    P=[]
    P+=legs('dark','leath',4.4,27,4.5,3.5)
    P+=[('dark',robe([(16,9.6),(27,6.6),(33,6.8)],.8,8,1.1,tatter=1.1),fold())]                       # 腰布
    P+=[('leath',su(2,ell((0,35,0),(7.6,9.5,5.6)),ell((0,41,0),(8.6,4.6,5.6))),lambda p:.05*np.sin(p[:,1]*2.1)+.05*noise(p,.8))]
    P+=[('steel',inter(ell((0,37.5,.6),(7.7,7,6.1)),box((0,38,8),(5.6,5.4,8),.5)),lambda p:-.12*(np.abs(p[:,0])<.5))]   # 胸当て
    P+=belt(28.5,7.4,6.2)+[('leath',box((5.6,25.5,3.6),(1.8,2.4,1.5),.6),None)]
    P+=[('red',su(2,torus((0,44.6,.6),4.9,2.3,(90,0,0)),ell((0,43,3.4),(5,2.7,2.8))),lambda p:.09*np.sin(p[:,0]*1.4+p[:,1]*2.2))]
    P+=[('red',path([(-3,45,-4),(-7,43,-10),(-10,38,-15),(-14,37,-20)],2.4,1.5),lambda p:.12*np.sin(p[:,2]*1.1)),('red',path([(-1,44,-5),(-3,38,-11),(-7,31,-14),(-8,27,-18)],2.1,1.1),lambda p:.12*np.sin(p[:,1]*1.2))]
    P+=hood((0,51,0),'dark',6.2,'glow',es=.7)
    P+=[('steel',ell((-9,41.5,0),(4.3,3.8,4.6)),lambda p:.07*np.sin(p[:,1]*3)),('steel',ell((9,41.5,0),(4.1,3.6,4.4)),lambda p:.07*np.sin(p[:,1]*3))]
    P+=arm((-9,40,0),(-10.5,32,4),(-3,29.5,11),'dark',2.7,'leath','steel')+arm((9,40,0),(10,31.5,5),(1.5,31.5,13),'dark',2.7,'leath','steel')
    h0=V(-3.5,27.5,9); h1=V(.5,33.5,15.2); d=(h1-h0)/np.linalg.norm(h1-h0)
    P+=[('leath',cap(h0-d*2,h1,1.0),None),('gold',ell(h0-d*3,(1.5,1.5,1.5)),None),('gold',cap(h1+V(0,1,-4.4),h1+V(0,-2.2,4.2),1.05),None),blade(h1,h1+V(6,25,15),2.5,'steel',.6,(1,-.1,.2))]
    return P,dict(yaw=52)
def supporter():
    P=[('white',robe([(0,12.5),(8,11),(20,8.4),(30,7.2),(40,7.6),(44,5.5)],.82,9,1.1),fold(.4,.06))]
    P+=[('white',robe([(14,11),(26,9.6),(36,9.8),(43,7),(46,4)],.84,7,.9,ph=1,tatter=.5),lambda p:(.05*noise(p,.5),'blue',(p[:,1]<17.2)&(p[:,1]>15.2)))]    # 肩掛け
    P+=[('blue',inter(robe([(3,12.9),(20,9.2),(26,9.9),(36,10.3),(43,7.6)],.84,9,.6),box((0,22,10),(2.5,23,9),.3)),lambda p:(.03*np.sin(p[:,1]*1.4),'gold',(np.abs(p[:,0])>1.8)|(np.abs((p[:,1]%9)-4.5)<.7)))]
    P+=hood((0,50.5,0),'white',6.4,'glow',es=.75)
    P+=[('gold',torus((0,53.6,1.2),5.9,.55,(78,0,0)),None)]
    P+=arm((-8.4,39,0),(-10.5,31,6),(-5,33,14.5),'white',3.2,'skin','blue',4)+arm((8.4,39,0),(12,31,6),(11,34,14),'white',3.2,'skin','blue',4)
    P+=[('wood',cap((11.5,1,17.5),(11,60,14.5),1),lambda p:.1*np.sin(p[:,1]*.9)),('gold',torus((11,64.4,14.3),4.4,.95,(0,-40,0)),None),('glow',ell((11,64.4,14.3),(2,2,2)),None),('gold',ell((11,59.6,14.5),(1.6,1.4,1.6)),None)]
    P+=chain((-4.6,31.5,16.4),(-4.4,22,17.4),'gold',0,7,.5)+[('gold',sub(ell((-4.4,18.4,17.6),(3.3,3.5,3.3)),box((-4.4,18.6,17.6),(1.2,1.4,8),.2)),None),('glow',ell((-4.4,18.4,17.6),(2.5,2.4,2.6)),None),('gold',ell((-4.4,14.6,17.6),(1.3,1,1.3)),None)]
    P+=beads([(-4.6,42,5),(0,34,8.6),(4.6,42,5)],.7,'gold',11)
    return P,dict(yaw=48)
def tank():
    P=legs('iron','steel',5.2,26,3.6,4.2,'steel')
    P+=[('red',robe([(13,10.8),(25,8.4),(31,8.4)],.84,7,1.0,tatter=.8),lambda p:(.05*noise(p,.5),'gold',p[:,1]<14.6))]
    P+=[('steel',su(2.2,ell((0,35,0),(9.4,10,7.2)),ell((0,40.5,0),(10.6,5.4,7))),lambda p:-.13*(np.abs(p[:,0])<.45)-.1*(np.abs((p[:,1]%5)-2.5)<.4)),]
    P+=belt(28,9.2,7.6)
    P+=[('steel',su(1,ell((0,50.5,0),(6,6.8,6.2)),cap((0,46,0),(0,50,0),6)),lambda p:-.12*(np.abs(p[:,0])<.4)),('gold',cap((0,57,-3.6),(0,55.8,4.6),.8),None),('gold',box((0,49.2,5.7),(.8,4.8,1.1),.3),None),('void',box((0,51.2,5.4),(4.7,.85,1.6),.3),None),('gold',torus((0,45.4,0),5.9,.7,(90,0,0)),None)]
    P+=[('red',path([(0,57,-2),(0,61,-6),(0,58,-12),(0,51,-14)],1.9,1.2),lambda p:.14*np.sin(p[:,1]*1.8+p[:,2]))]
    for s in(-1,1): P+=[('steel',su(.8,ell((s*11,42.4,0),(5.2,4.4,5.8)),ell((s*12.2,39,0),(4.4,3.2,5))),lambda p:.0-.15*(np.abs((p[:,1]%2.8)-1.4)<.35)),('gold',torus((s*10.6,43,0),4.6,.45,(0,80,0)),None)]
    P+=arm((-11,39,0),(-13,30,1),(-10,25,8),'steel',3.3,'iron','gold')+arm((11,39,0),(12.5,32,6),(6,31,12),'steel',3.3,'iron','gold')
    P+=[('wood',cap((-12,17.5,3.5),(-8,33,12),.9),None),('iron',box((-6.8,37,14.4),(3,3.2,3),.8,(20,0,20)),None),('iron',cap((-9,38,16),(-4.5,36.4,13),1.7),None)]
    # 体を覆う大盾
    def sh(p,o=0,g=0):
        q=p-V(4.5,25,17.5); q=q@rotm(0,8,0); w=np.where(q[:,1]>-6,10.5,10.5-np.clip(-6-q[:,1],0,99)*.62)-g; zz=q[:,2]+(q[:,0]**2)*.035-o
        return np.maximum(np.maximum(np.abs(q[:,0])-w,np.abs(zz)-.9),np.maximum(q[:,1]-(18-g)+np.abs(q[:,0])*.12,-20+g-q[:,1]))*.7
    P+=[('gold',lambda p:sh(p),None),('red',lambda p:sh(p,.7,1.5),lambda p:(.04*noise(p,.6),'gold',(np.abs(p[:,0]-4.2)<1.25)|((np.abs(p[:,1]-29)<1.3))))]
    P+=[('steel',ell((4.6,29,19.6),(2.7,2.7,1.6)),None)]
    return P,dict(yaw=46)
def ragrobe(mat,h=44,w=12.5,sq=.84,t=1.2,tex=None,ph=0):
    return [(mat,robe([(0,w),(h*.2,w*.9),(h*.48,w*.7),(h*.7,w*.62),(h*.9,w*.66),(h,w*.42)],sq,9,1.25,ph=ph,tatter=t),tex or fold(.4,.08))]
def cape(mat,y0,y1,w=12.5,ph=2,tex=None,open_=7):
    f=robe([(y0,w),((y0+y1)/2,w*.88),(y1-4,w*.72),(y1,w*.4)],.86,8,1.2,ph=ph,tatter=1.3)
    return [(mat,sub(f,box((0,(y0+y1)/2-4,12),(open_*.5,(y1-y0)/2,14),1)),tex or fold(.45,.08))]
def staff(a,b,mat='wood',r=.95): return [(mat,cap(a,b,r),lambda p:.09*np.sin(p[:,1]*.8)+.06*noise(p,1.2))]
# ---- 敵(左向き) ----
def pilgrim(mat='cloth',sash='brown',big=0,extra=0):
    P=ragrobe(mat,44,12.5,.84,1.6)+cape(sash,20,46,12,2)
    P+=hood((0,49.5,2),mat,6.6,'eye')
    P+=arm((-8.5,38,1),(-12.5,30,6),(-9.5,32,13.5),mat,3.3,'pale',None,3.9)+arm((8.5,38,1),(11.5,28,4),(5,24,11),mat,3.3,'pale',None,3.9)
    P+=staff((-9.5,1,18),(-9.2,62,14))+[('iron',torus((-9.2,66.8,13.8),4.7,.95,(0,-30,0)),lambda p:(.05*noise(p,1.5),'brown',noise(p,1.1,4)>.25)),('iron',cap((-9.5,0,18),(-9.5,6,17.6),1.3),lambda p:(0,'brown',noise(p,1.2)>0))]
    P+=[('iron',torus((-11.6,61.8,13),1.8,.5,(0,-30,0)),None),('iron',torus((-6.8,61.8,15),1.8,.5,(0,-30,0)),None)]
    P+=beads([(-5,41,5),(-2,31,9.6),(0,27,10.6),(2,31,9.6),(5,41,5)],.85,'bone',15)+[('gold',box((0,24.6,10.9),(1.3,1.9,.6),.3),None)]
    if extra: P+=[('iron',ell((-8.5,42,0),(4.6,3.6,5)),fold(1,.1)),('iron',ell((8.5,42,0),(4.6,3.6,5)),fold(1,.1))]
    return P,dict(yaw=-42)
def strong(): 
    P,o=pilgrim('brown','dark',extra=1); return P,o
def dog():
    P=[]; rib=lambda p:.17*np.sin(p[:,2]*1.9)*((p[:,1]<27)&(p[:,1]>17)&(p[:,2]>-7)&(p[:,2]<10))+.05*noise(p,1.4)
    P+=[('fur',su(3,ell((0,23.5,7),(5.2,7.2,8)),ell((0,24.5,-3),(4.2,5.2,9)),ell((0,24,-12),(4.6,6,5.6)),cap((0,26,11),(0,34,17),4,3.2)),rib)]
    P+=[('fur',su(1.6,ell((0,36,19),(3.9,3.9,4.8)),cap((0,35,21),(0,33,29),2.7,1.7)),fold(1.6,.07)),('void',ell((0,33.4,29.6),(1.2,1,1)),None),('void',box((0,31.6,25.5),(2.1,.55,4.4),.2,(-13,0,0)),None)]
    P+=[('fur',cap((0,31.8,20),(0,29.4,27),1.7,1.1),None),('bone',beads([(1.7,31.2,24),(1.4,30.8,28.4)],.45,'bone',5)[0][1],None),('bone',beads([(-1.7,31.2,24),(-1.4,30.8,28.4)],.45,'bone',5)[0][1],None)]
    P+=[('eye',ell((s*2.7,37.2,22.2),(.9,.9,1)),None) for s in(-1,1)]
    P+=[('fur',cap((2.6,38,17),(3.6,44,14.6),1.7,.6),None),('fur',cap((-2.6,38.4,17),(-3.2,40,15.6),1.5,1.1),lambda p:.0-.2*(p[:,1]>39.6))]
    P+=[('fur',path([(0,29.8+.6*np.sin(i),14-i*3.2) for i in range(10)],1.3,.9),lambda p:.18*np.sin(p[:,2]*3))]
    for s,z,b in((-1,9,0),(1,7,2.5),(-1,-13,-1),(1,-12,2)):
        if z>0: P+=[('fur',su(1,cap((s*3.6,22,z),(s*3.9,11,z-1+b),2.6,1.7),cap((s*3.9,11,z-1+b),(s*3.9,2.4,z+b),1.6,1.3),ell((s*3.9,1.5,z+1.5+b),(1.9,1.5,2.9))),fold(1.2))]
        else: P+=[('fur',su(1,ell((s*3.4,20,z),(2.9,5.5,4.2)),cap((s*3.6,17,z),(s*3.9,10,z-5+b),2.3,1.5),cap((s*3.9,10,z-5+b),(s*3.9,2.4,z-2+b),1.5,1.3),ell((s*3.9,1.5,z-.4+b),(1.9,1.5,2.9))),fold(1.2))]
    P+=[('fur',path([(0,26,-16),(0,22,-21),(0,15,-23),(0,10,-26)],1.8,.7),None)]
    P+=[('iron',torus((0,31,14.2),4.3,.8,(50,0,0)),None)]+chain((0,27.6,16.8),(1,20,16.4),'iron',0,5,.75)
    return P,dict(yaw=-68)
def looter():
    P=legs('brown','leath',4.4,22,3.6,3.1)
    P+=[('green',robe([(11,10.5),(22,7.8),(32,8),(38,6)],.84,8,1.2,tatter=1.6),lambda p:(.07*noise(p,.7),'brown',noise(p,.35,2)>.42))]
    P+=belt(22,8.2,7,'leath')+[('leath',ell((6,18.6,6),(2.6,3,2.2)),None),('leath',ell((-6,18.8,5.6),(2.2,2.6,2)),None)]
    P+=hood((0,41,6),'green',6.2,'eye',es=.8)+[('brown',su(1,torus((0,36,4.4),4.6,2,(70,0,0)),ell((0,37.6,10),(3.6,2.4,2))),fold(1))]
    P+=[('brown',su(2,ell((-3,36,-9),(8.6,10,8)),ell((-1,46,-8),(2.6,3,2.6))),lambda p:.08*noise(p,.6)-.1*(np.abs(p[:,1]-44)<.7)),('leath',path([(-2,44,-8),(-7,40,0),(-5,33,7)],.9),None)]
    P+=beads([(-6.5,45.5,-10),(-4,46.8,-6),(-1,45.6,-4)],1.3,'gold',5)
    P+=arm((-8,33,3),(-12,26,8),(-7.5,26,15),'green',2.8,'skin','leath')+arm((8,33,3),(12,26,9),(9,30,17),'green',2.8,'skin','leath')
    P+=beads([(-9.4,26,16.6),(-6.4,25,17)],.8,'gold',4)+beads([(7.6,30.6,18.8),(10.6,30.8,18)],.8,'gold',4)
    P+=[('leath',cap((9,29.6,16.6),(9.2,33.2,20),.9),None),('gold',cap((7.2,33,20.4),(11,33.4,20),.7),None),blade((9.2,33.4,20.2),(9.6,40,30),1.5)]
    return P,dict(yaw=-46)
def sniper():
    P=legs('brown','leath',4,25,4.6,3)+[('leath',robe([(14,9),(25,6.6),(36,7.2),(42,5)],.8,7,.9,tatter=1),fold(.7))]+belt(26,6.9,5.8)
    P+=cape('green',8,45,11.5,1,open_=11)+hood((0,49,1),'green',6,'eye',es=.75)
    P+=arm((8.4,38,1),(9,38,11),(6.5,38.6,21),'brown',2.6,'skin','leath')+arm((-8.4,38,0),(-14,36,2),(-5,38.4,7),'brown',2.6,'skin','leath')
    bow=[(6.4,38.6+22*np.sin(a),22.6-9.5*(1-np.cos(a))-3*np.sin(abs(a))**6) for a in np.linspace(-1.25,1.25,13)]
    P+=[('wood',path(bow,1.25,1.0),lambda p:.12*np.sin(p[:,1]*1.1)+.05)]
    P+=[('bone',path([bow[0],(-3.4,38.6,8.6),bow[-1]],.34),None),('wood',cap((-3.4,38.6,8.6),(7,38.7,30),.5),None),('iron',cap((7,38.7,29.6),(8,38.7,33),1.1,.2),None),('dark',box((-2,38.6,11.5),(1.5,.3,2.4),.1),None)]
    P+=[('leath',cap((-5,28,-8),(3,46,-8.5),3.2),lambda p:-.12*(np.abs((p[:,1]%6)-3)<.5))]+[('dark',ell((2+i*1.6,50.5+(i%2)*1.4,-8.6+i*.6),(.9,2.8,1.4)),None) for i in range(3)]
    return P,dict(yaw=-50)
def thrower():
    P=legs('brown','leath',4.8,23,3.6,3.7)+[('brown',su(2,ell((0,30,0),(9.4,11.5,8)),robe([(13,10.4),(24,9)],.84,8,1,tatter=.8)),fold(.5,.08)),('leath',inter(robe([(9,10.8),(24,9.8),(38,8.5)],.88,4,.4),box((0,24,10),(6.2,15,7),.4)),lambda p:(.07*noise(p,.8),'dark',noise(p,.45,5)>.36))]
    P+=belt(25,9.9,8.8)
    P+=[('skin',ell((0,45.5,2),(5.3,5.8,5.4)),fold(1.4,.05)),('skin',ell((0,45,7.4),(1.2,1.5,1.4)),None),('brown',sub(ell((0,48,1),(6.2,5.4,6.1)),box((0,43.6,6),(9,3.4,6),.4)),fold(1)),('fur',su(1,ell((0,41,5),(4.4,3.6,3.4)),ell((0,39,5.6),(3,3,2.4))),lambda p:.16*np.sin(p[:,0]*3)),('void',box((0,46.6,7),(3.4,.8,.8),.2),None)]+[('eye',ell((s*1.9,46.6,7.5),(.65,.65,.7)),None) for s in(-1,1)]
    P+=[('wood',cap((0,22,-14),(0,44,-14),9.2),lambda p:.12*np.sin(np.arctan2(p[:,0],p[:,2]+14)*13)*.9+.03),('iron',torus((0,24,-14),9.3,.9,(90,0,0)),None),('iron',torus((0,42,-14),9.3,.9,(90,0,0)),None),('iron',torus((0,33,-14),9.5,.8,(90,0,0)),None),('gold',cap((8,26,-10),(12,24,-7),1.1),None),('dark',path([(12,24,-7),(12,20,-6.8),(12.4,15,-6.6)],.9,.6),None)]
    P+=[('leath',path([(s*5,43,-6),(s*7.4,40,3),(s*6.4,30,7.6)],1.2),None) for s in(-1,1)]
    P+=arm((9,36,0),(13,28,4),(9,25,11),'brown',3.3,'skin','leath')+arm((-9,36,0),(-15,34,7),(-13.5,42,13),'brown',3.3,'skin','leath')
    P+=[('green',su(1,ell((-13.6,46.6,14),(3,3.4,3)),cap((-13.6,49,14),(-13.6,52,14),1.2)),lambda p:.12),('fire',su(1.4,ell((-13.6,55.4,14),(2.1,3.2,2.1)),ell((-12.8,59,13.4),(1.1,2.6,1.1))),None)]
    return P,dict(yaw=-44)
def brute():
    P=legs('brown','leath',6.6,25,4,5)+[('skin',su(3,ell((0,37,0),(12.4,12,9)),ell((0,29,1.6),(10.6,9,8.8)),ell((-12,43,0),(5.4,5,5.6)),ell((12,43,0),(5.4,5,5.6))),lambda p:-.1*(np.abs(p[:,0])<.6)*(p[:,1]>33)+.05*noise(p,.9)-.05*np.sin(p[:,1]*.9)),('brown',robe([(11,12.6),(24,11)],.86,8,1.1,tatter=1.4),fold(.6))]
    P+=belt(25.5,11.6,10,'leath','iron',2)+[('leath',path([(s*7,48,-3),(s*8.4,43,6),(s*7,31,9.4)],1.5),None) for s in(-1,1)]
    P+=[('skin',ell((0,51.5,4.4),(4.9,5.4,5)),fold(1.3,.05)),('skin',ell((0,48.2,6.4),(4.2,3,3.4)),None),('dark',ell((0,53.6,3.4),(5.2,4.4,5)),None),('void',box((0,52.2,9),(3.4,.8,.7),.2),None)]+[('eye',ell((s*1.9,52.1,9.4),(.6,.6,.7)),None) for s in(-1,1)]
    P+=[('wood',box((0,46,-16),(12,20,.9),.4),lambda p:-.2*(np.abs((p[:,0]%5)-2.5)<.45)),('wood',box((-1,41,-24),(10.4,8.4,7),.6),lambda p:-.22*(np.abs((p[:,1]%4.2)-2.1)<.35)+.05*noise(p,1)),('leath',box((1,55,-23),(9,5,6.4),2),fold(.7)),('cloth',cap((-9,64,-22),(9,64,-22),4),lambda p:.14*np.sin(p[:,0]*1.1)),('iron',ell((13,40,-22),(3,4,3)),None)]
    P+=[('wood',path([(s*3-3,60,-16),(s*4-3,58,-29),(s*4-3,46,-31.4)],.6),None) for s in(-1,1)]
    P+=arm((-14,42,0),(-19,31,4),(-13,25,12),'skin',4.3,'skin','leath')+arm((14,42,0),(19,31,5),(13,24,13),'skin',4.3,'skin','leath')
    return P,dict(yaw=-42,w=120,h=92)
def smedic():
    P=ragrobe('dark',43,11.6,.82,.8)+[('pale',inter(robe([(5,11.8),(20,8.6),(38,7.4)],.86,5,.5),box((0,22,10),(6,17,8),.4)),lambda p:(.05*noise(p,.7),'red',noise(p,.42,3)>.3))]+belt(25.5,8.3,7.2,'leath','iron',.9)
    P+=[('pale',ell((0,48.5,1),(5.1,6.4,5.4)),lambda p:.05*noise(p,1)-.22*(np.abs(p[:,1]-46.3)<.4)-.18*(np.abs((p[:,0]%1.8)-.9)<.3)*(np.abs(p[:,1]-46.3)<1.5)),('dark',sub(ell((0,50,-.6),(6.4,7.2,6.2)),box((0,47,7),(4.6,6.4,6.6),1)),fold(.8))]+[('void',ell((s*2,49.4,5.6),(1.6,1.3,1.2)),None) for s in(-1,1)]+[('eye',ell((s*2,49.4,6.5),(.7,.6,.6)),None) for s in(-1,1)]
    P+=arm((-8,38,0),(-12,29,5),(-7,30,14),'dark',2.7,'skin')+arm((8,38,0),(12.5,31,6),(8,37,16),'dark',2.7,'skin')
    P+=[('void',cap((-7.4,30,15),(-6.8,30.4,17.6),1.5,1),None),('void',cap((8.2,37.8,17),(8.4,39,19.4),1.5,1),None)]
    P+=[('steel',cap((8.4,38,19),(10,48,27),.75,.3),None),('void',path([(8.4,38,19),(4,32,20),(-2,28,18.6),(-7,30,17.4)],.45),None),('void',path([(-7,30,17),(-9,22,18),(-7,14,17),(-9,9,17)],.45),None)]
    P+=[('wood',cap((4,24,9.6),(8,24,8),1.8),lambda p:.2*np.sin(p[:,0]*4)),('steel',cap((-6,24,8.4),(-6.4,17,9.4),.7),None)]
    return P,dict(yaw=-44)
def lookout():
    P=legs('cloth','leath',4,24,4,3)+[('blue',robe([(13,9.6),(24,7),(35,7.4),(41,5)],.82,8,1,tatter=1.2),lambda p:(.07*noise(p,.6)-.1,'cloth',noise(p,.4,7)>.35))]+belt(25,7.3,6.2)
    P+=hood((0,47.5,1),'cloth',6,'eye',es=.75)+[('cloth',cap((0,53,-4),(0,47,-13),3,1),fold(.8))]
    P+=[('leath',torus((0,40.4,1),5,.7,(76,0,0)),None),('gold',su(.6,ell((0,35,7.6),(2,2.2,2)),cap((0,33.6,7.6),(0,33,7.6),2.5)),None),('void',ell((0,31.8,7.6),(1,1,1)),None)]
    P+=arm((8,37,0),(11,28,3),(9,21,8),'blue',2.7,'skin','leath')+arm((-8,37,0),(-14,38,6),(-13,47,11.5),'blue',2.7,'skin','leath')
    P+=[('wood',cap((-13.2,46,12),(-13.4,53,13),1.1),None),('gold',su(1,ell((-13.5,58,13.4),(3.6,4.4,3.6)),cap((-13.5,55.4,13.2),(-13.5,54.6,13.2),4.7)),lambda p:-.15*(np.abs(p[:,1]-57)<.5)),('iron',ell((-13.5,51.6,13),(1.4,1.5,1.4)),None)]
    return P,dict(yaw=-46)
def vet():
    P=ragrobe('brown',38,12,.86,1.6)+[('brown',su(2,ell((0,37,-5),(9,9,8)),ell((0,33,0),(8.4,8,7))),fold(.45,.09))]+cape('cloth',16,42,11.6,4)
    P+=[('pale',ell((0,40,9.4),(4.7,5.4,5)),lambda p:.09*np.sin(p[:,1]*2.2)),('pale',ell((0,39.6,14.4),(1.2,1.8,1.3)),None),('bone',su(1.5,ell((0,34,12.4),(3.8,4.4,3)),cap((0,31,12.6),(0,21,12),2.8,.8)),lambda p:.17*np.sin(p[:,0]*2.6)),('cloth',sub(ell((0,42,7.4),(6.2,6.6,6.4)),box((0,37.8,14.6),(4.6,6,6),1)),fold(.7))]+[('eye',ell((s*1.9,41,13.8),(.7,.7,.7)),None) for s in(-1,1)]
    P+=arm((-8,32,2),(-11,24,7),(-6,25,14),'brown',3.1,'pale',None,3.6)+arm((8,32,2),(10,24,9),(1,28,19),'brown',3.1,'pale',None,3.6)
    P+=staff((0,0,26),(.6,46,20.6),r=1.1)+[('wood',su(1,ell((.6,48,20.4),(2.3,2.5,2.3)),cap((.6,48,20.4),(-2,51,22.6),1.4,.8)),fold(1.2,.12))]
    P+=beads([(-6,26,16),(-8,18,16.6),(-6.4,11,16),(-4.4,17,16.4),(-5.4,25,16)],1.15,'bone',14)
    return P,dict(yaw=-46)
def armored(m='steel',plume=1,big=0):
    P=legs(m,m,5,27,4.4,3.9,m)+[('dark' if m=='steel' else 'red',robe([(13,10),(26,7.6),(32,7.6)],.84,8,1.1,tatter=1.2),fold(.5))]
    P+=[(m,su(2,ell((0,36,0),(8.6,9.8,6.6)),ell((0,41.5,0),(9.8,5,6.4))),lambda p:-.13*(np.abs(p[:,0])<.45)-.12*(np.abs((p[:,1]%4.4)-2.2)<.4)*(p[:,1]<36))]+belt(28.6,8,6.8,'leath','gold')
    P+=cape('white' if m=='steel' else 'dark',6,44,11.6,3,open_=15)
    P+=[(m,su(.8,ell((0,50.5,0),(5.3,6.2,5.7)),cap((0,46,0),(0,50,0),5.2)),lambda p:-.1*(np.abs((p[:,0]%2.2)-1.1)<.25)*(p[:,1]<49)*(p[:,2]>3)),(m,ell((0,48.6,4.6),(3.4,4.4,4.2)),lambda p:-.2*(np.abs((p[:,1]%1.8)-.9)<.3)*(p[:,1]<48.6)),('void',box((0,51.3,6),(4.1,.75,2.6),.3),None)]+[('eye',ell((s*2,51.3,8),(.75,.6,.9)),None) for s in(-1,1)]+[('gold',torus((0,45.6,0),5.3,.6,(90,0,0)),None)]
    if plume: P+=[('white',path([(-1,56,-2),(-1.5,62,-5),(-2,67,-11),(-2,68,-17)],2.2,.9),lambda p:.12*np.sin((p[:,1]-p[:,2])*2.4)),('white',path([(1,56,-3),(1,60,-8),(1,61,-15)],1.8,.7),lambda p:.12*np.sin((p[:,1]-p[:,2])*2.4))]
    else: P+=[('white',path([(-1,56,-2),(-1.4,60,-4)],1.7,1.4),None),('white',path([(-1.4,60,-4),(-3,57,-9),(-4,51,-11)],1.3,.6),lambda p:.1*np.sin(p[:,1]*3))]
    for s in(-1,1):
        P+=[(m,su(.8,ell((s*10.4,43,0),(5,4.2,5.4)),ell((s*11.6,39.8,0),(4.2,3,4.6))),lambda p:-.16*(np.abs((p[:,1]%2.8)-1.4)<.35))]
        if m=='iron': P+=[('iron',cap((s*12,46,0),(s*16,53,-2),1.6,.2),None),('iron',cap((s*13,44,3),(s*18.4,48,3),1.4,.2),None)]
    P+=arm((10,39.5,0),(13,30.5,2),(10,25,9),m,3,m,'gold')+arm((-10,39.5,0),(-14,31,6),(-9.5,31,15),m,3,m,'gold')
    return P
def argus():
    P=armored(); P+=[('leath',cap((-9.6,28,14.6),(-9.6,33,17.4),1),None),('gold',ell((-9.6,27,14),(1.6,1.6,1.6)),None),('gold',cap((-13.6,34,18.6),(-5.6,34,17.4),1.05),None),blade((-9.6,34.4,18.2),(-13,60,28),2.6)]
    P+=[('leath',ell((10.4,22.6,12),(3,3.4,3)),lambda p:-.15*(np.abs(p[:,1]-24)<.5)),('fire',ell((10.4,27,12.4),(1,1.6,1)),None)]
    return P,dict(yaw=-46,h=90)
def argusH():
    P=armored('iron',0); P+=[('leath',cap((-9.6,12,12),(-9.6,38,18.6),1.2),None),('iron',cap((-9.6,38,18.6),(-9.8,60,25),1.2),None)]
    P+=[('iron',su(.5,box((-9.8,57,24),(3.6,5.2,5.4),1.2,(15,0,0)),cap((-9.8,57,28),(-9.8,54,35),2.6,.4)),fold(1.2,.12)),('red',inter(ell((-9.8,57,24.4),(5.4,6.5,6.8)),box((-9.8,52.4,23),(9,1,9),.2)),None)]
    return P,dict(yaw=-44,h=92,w=110)
def escort():
    P=legs('dark','leath',4,25,4,3)+[('dark',robe([(8,10.4),(24,7.2),(36,7.6),(42,5)],.82,8,1.1,tatter=1.2),fold(.5))]+[('red',inter(robe([(5,11),(24,7.9),(30,8.1)],.86,6,.6),box((0,17,9),(3,13.5,7),.4)),lambda p:(.05*noise(p,.6),'gold',(p[:,1]<8.4)|(np.abs(np.abs(p[:,0])-2.6)<.4)))]+belt(26,7.6,6.5,'red')
    P+=[('dark',ell((0,49,0),(5.6,6.6,5.8)),fold(.8)),('pale',su(1.4,inter(ell((0,48.4,.8),(5.4,6.6,6)),box((0,46.5,6),(4.8,6.4,5),1)),box((0,40,6.4),(3.7,4.4,.7),.4,(-6,0,0))),lambda p:.09*np.sin(p[:,0]*1.5)+.04*noise(p,.8)),('red',box((0,50.2,7.2),(.6,2.8,.5),.1),None),('red',box((0,51,7),(2,.6,.6),.1),None),('gold',torus((0,53.6,.3),5.5,.6,(84,0,0)),None)]
    P+=cape('cloth',14,45,10.8,1,open_=12)
    P+=arm((-8.4,38,0),(-12.5,31,6),(-5.6,37,16),'dark',2.8,'pale','leath')+arm((8.4,38,0),(12.5,29,3),(3.6,28,8.6),'dark',2.8,'pale','leath')
    P+=staff((12,20,-4),(-11,45,24))+[blade((-11,45,24),(-19,53.6,33.6),2.3,'steel',.6,(1,0,0)),('red',ell((-10.4,44,23.4),(1.9,2.4,1.9)),None)]
    return P,dict(yaw=-44)
def zarev():
    P=ragrobe('brown',56,16.5,.86,2.2)+cape('cloth',10,59,16.6,2)+cape('white',30,60,14.6,5,lambda p:(.08*noise(p,.5)-.16,'gold',(p[:,1]<33.6)&(p[:,1]>31.8)),9)
    P+=hood((0,66,3),'brown',8.2,'eye',es=1.1)+[('bone',su(1.6,ell((0,59.4,8.2),(4.6,4.4,3)),cap((0,57,9),(0,41,11.4),3.6,.8)),lambda p:.17*np.sin(p[:,0]*2.2))]
    P+=[('gold',torus((0,71,2.6),7.4,.9,(72,0,0)),None)]+[('gold',cap((7.2*np.sin(a),71.6-2.0*np.cos(a),2.6+7.2*np.cos(a)),(8.2*np.sin(a),77-2.*np.cos(a),2.8+8*np.cos(a)),.9,.3),None) for a in(-1.7,-.85,0,.85,1.7)]
    P+=arm((11,50,1),(15,39,6),(7,36,15),'brown',4.1,'pale','gold',5)+arm((-11,50,1),(-17,41,8),(-13,44,19),'brown',4.1,'pale','gold',5)
    P+=staff((-13,0,24.6),(-13,82,19),r=1.35)+[('gold',torus((-13,89,18.6),6.4,1.1,(0,-35,0)),None),('eye',ell((-13,89,18.6),(2.2,2.2,2.2)),None)]+[('gold',torus((-13+d,82.2,18.6+d*.6),2.3,.6,(0,-35,0)),None) for d in(-4,-1.4,1.8,4.4)]
    P+=beads([(-7,54,7),(-4,42,12.6),(0,35,14.4),(4,42,12.6),(7,54,7)],1.35,'bone',15)+[('gold',box((0,31.4,14.8),(2,3,.8),.4),None)]
    for i,(x,y) in enumerate([(-6,28),(6,27),(-9,22),(9,20),(-3,20),(4,16)]): P+=[('pale',box((x,y,14.6-abs(x)*.35),(1.5,3.2,.5),.2,(0,x*4,(i%3-1)*8)),lambda p,y=y:-.25*(np.abs(((p[:,1]-y)%1.6)-.8)<.25)),]
    return P,dict(yaw=-40,w=130,h=112)
def sion():
    P=ragrobe('dark',60,15.6,.84,2.6)+[('pale',inter(robe([(3,15.9),(28,11.6),(42,10.4),(56,9.4)],.87,7,.7),box((0,29,12),(4,29,10),.5)),lambda p:(.05*noise(p,.5)-.05,'red',(np.abs(np.abs(p[:,0])-3)<.45)|(np.abs((p[:,1]%11)-5)<.4)*(np.abs(p[:,0])<1.8)))]
    P+=belt(37,11,9.6,'leath','iron',1.4)+cape('dark',24,63,15.4,3,open_=11)+[('iron',torus((8.5,31,8.6),2.9,.5,(0,30,0)),None)]+[('gold',cap((8.5+d,28.4,9+d*.2),(8.7+d*1.6,22,9.6),.65),None) for d in(-1.4,0,1.5)]
    P+=hood((0,69.5,2),'dark',8.2,None)+[('bone',su(1.5,ell((0,70,6),(4.9,5.8,4)),ell((0,65.4,6.8),(3.3,3.6,2.8))),lambda p:.06*noise(p,1.3)-.3*(np.abs(p[:,1]-64.7)<.45)*(np.abs(p[:,0])<2.4)-.2*(np.abs((p[:,0]%1.3)-.65)<.25)*(np.abs(p[:,1]-64.7)<1.5)*(np.abs(p[:,0])<2.6)),('void',ell((0,67.4,10),(.9,1.3,1.2)),None)]+[('void',ell((s*2.2,70.6,9),(1.8,1.7,1.7)),None) for s in(-1,1)]+[('eye',ell((s*2.2,70.6,10.5),(1.15,1.1,.9)),None) for s in(-1,1)]
    P+=arm((-11.5,54,0),(-17,45,8),(-8.6,53,21),'dark',3.9,'bone','iron',4.6)+arm((11.5,54,0),(16,42,8),(-6,38,20),'dark',3.9,'bone','iron',4.6)
    a,b=V(-6,88,27),V(-13,13,20); P+=[('wood',cap(a,b,1.3),lambda p:-.12+.1*noise(p,.8))]
    d=(b-a)/np.linalg.norm(b-a); s=np.cross(d,V(0,0,1)); s/=np.linalg.norm(s); q=np.cross(d,s)
    rng=np.random.RandomState(4)
    br=[(cap(b-d*3+s*u*1.6+q*v*1.6,b+d*(11+rng.rand()*4)+s*u*6+q*v*4,1.15,.45)) for u in np.linspace(-1,1,7) for v in(-.8,0,.8)]
    P+=[('bone',lambda p:np.min([f(p) for f in br],0),lambda p:-.16+.14*noise(p,1.6)),('leath',cap(b-d*2.6,b+d*.6,3.1),lambda p:.2*np.sin(((p-b)@d)*3.6))]
    return P,dict(yaw=-38,w=140,h=116)
def borov():
    P=[]
    # 大弩の台
    P+=[('wood',box((0,8,2),(15,2.2,20),.7),lambda p:-.2*(np.abs((p[:,0]%5)-2.5)<.4)+.05*noise(p,.8)),('wood',box((-12,20,8),(1.8,12,2),.5,(0,0,-6)),fold(.8)),('wood',box((12,20,8),(1.8,12,2),.5,(0,0,6)),fold(.8)),('iron',box((0,31,8),(14,1.6,2.6),.5),None)]
    for s in(-1,1):
        for z in(-12,15): P+=[('wood',inter(ell((s*17,7.4,z),(2,30,30)),lambda p,z=z:np.hypot(p[:,1]-7.4,p[:,2]-z)-7.2),lambda p,z=z:-.22*(np.abs(np.sin(np.arctan2(p[:,1]-7.4,p[:,2]-z)*3))<.16)*(np.hypot(p[:,1]-7.4,p[:,2]-z)<5.6)),('iron',torus((s*17,7.4,z),7,.8,(0,90,0)),None),('iron',ell((s*18.6,7.4,z),(1.6,1.8,1.8)),None)]
    P+=[('wood',box((0,36,12),(3.2,2.4,26),.6,(-6,0,0)),lambda p:.05*noise(p,.8)+.03),('iron',box((0,39.4,14),(1.4,.8,22),.3,(-6,0,0)),None)]
    bow=[(38*np.sin(a),38.5,31-15*(1-np.cos(a))*2.2) for a in np.linspace(-.85,.85,13)]
    P+=[('iron',path(bow,1.9,1.7),lambda p:.1*np.sin(p[:,0]*.9)),('bone',path([bow[0],(0,39.6,2),bow[-1]],.6),None),('wood',cap((0,41.4,2),(0,44.4,40),1.0),None),('steel',cap((0,44.3,39),(0,45,47),2.4,.2),None),('leath',cap((-1.6,38,30),(1.6,38,30),3.4),None)]
    # 座るヘイム
    P+=[('brown',su(2,ell((0,46,-14),(11.5,13,9.4)),ell((0,55,-14),(12.4,6,8.4))),fold(.45,.09)),('iron',inter(ell((0,47.5,-13),(11.8,12,10)),box((0,48,-4),(8.4,9,8),1)),lambda p:-.15*(np.abs((p[:,1]%4.4)-2.2)<.4)-.1*(np.abs(p[:,0])<.5)),('brown',ell((0,36,-12),(12.6,7,11)),fold(.5))]
    P+=[('fur',su(2,torus((0,58.6,-14),8.6,3.4,(90,0,0)),ell((0,56,-20),(11,7,5))),lambda p:.2*noise(p,2.2))]
    P+=[('skin',ell((0,65.5,-11),(5.4,6,5.6)),fold(1.2,.06)),('skin',ell((0,65,-5.4),(1.3,1.8,1.5)),None),('fur',su(1.4,ell((0,60,-7.4),(5,4.6,3.6)),cap((0,58,-6.4),(0,50,-4.8),3.7,1.2)),lambda p:.18*np.sin(p[:,0]*2.4+p[:,1]*.5)),('iron',sub(ell((0,68.4,-11.6),(6.5,6,6.6)),box((0,64,-5),(5.2,4,6),.4)),lambda p:-.12*(np.abs(p[:,0])<.5)),('iron',box((0,67,-5),(.8,2.8,.8),.2),None),('iron',cap((0,73,-12),(0,79,-13),1.5,.2),None)]+[('eye',ell((s*2.2,66.6,-6.2),(.85,.75,.8)),None) for s in(-1,1)]
    P+=arm((-13,54,-13),(-18,43,-8),(-6,41.6,1),'brown',4.5,'skin','iron')+arm((13,54,-13),(18,43,-8),(6,41.6,2),'brown',4.5,'skin','iron')
    for s in(-1,1): P+=[('iron',ell((s*13,57.4,-13),(5.6,4.6,6)),lambda p:-.14*(np.abs((p[:,1]%3)-1.5)<.4))]
    return P,dict(yaw=-40,w=150,h=108)
C={'a_atk':attacker,'a_sup':supporter,'a_tank':tank,'e_pilgrim':pilgrim,'e_strong':strong,'e_dog':dog,'e_looter':looter,'e_sniper':sniper,'e_thrower':thrower,'e_brute':brute,'e_smedic':smedic,'e_lookout':lookout,'e_vet':vet,'e_argus':argus,'e_argusH':argusH,'e_escort':escort,'e_zarev':zarev,'e_sion':sion,'e_borov':borov}

def draw(n):
    P,o=C[n](); w=o.pop('w',100); h=o.pop('h',84); im=crop(render(P,w,h,k=1.4 if n in('e_zarev','e_sion','e_borov') else 1.14,**o)); im.save(n+'.png'); return im
def sheet(ns,out,S=5):
    ims=[Image.open(n+'.png') for n in ns]; H_=max(i.height for i in ims)+4; o=Image.new('RGB',(sum(i.width+6 for i in ims)*S,H_*S),(34,32,44)); x=3
    for i in ims: k=i.resize((i.width*S,i.height*S),0); o.paste(k,(x*S,(H_-2-i.height)*S),k); x+=i.width+6
    o.save(out)
if __name__=='__main__':
    from multiprocessing import Pool
    ns=sys.argv[1].split(',') if len(sys.argv)>1 else list(C)
    with Pool(2) as p: p.map(draw,ns)
    k=(len(ns)+1)//2 if len(ns)>6 else len(ns)
    sheet(ns[:k],'sheet.png',3); (len(ns)>k) and sheet(ns[k:],'sheet2.png',3); print([(n,Image.open(n+'.png').size) for n in ns])
