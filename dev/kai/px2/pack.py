import base64,glob,os,json
from PIL import Image
os.chdir('/home/claude/kai'); d={}
for f in sorted(glob.glob('px2/[ae]_*.png')+glob.glob('px2/bg_*.png')):
    im=Image.open(f); g=f
    if os.path.basename(f)[0]!='b': im.quantize(80,method=2,dither=0).save('/tmp/q.png',optimize=True); g='/tmp/q.png'
    d[os.path.basename(f)[:-4]]=['data:image/png;base64,'+base64.b64encode(open(g,'rb').read()).decode(),*im.size]
json.dump(d,open('px2/sprites.json','w')); print({k:(v[1],v[2]) for k,v in d.items()})
