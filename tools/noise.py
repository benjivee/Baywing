# Tileable 64^3 noise atlas for volumetric clouds. R: perlin-worley shape, G: worley detail, B: smooth value noise
import numpy as np; from PIL import Image; from scipy.spatial import cKDTree; from scipy.ndimage import zoom
import sys
N=64; rng=np.random.default_rng(7); g=(np.arange(N)+.5)/N; P=np.stack(np.meshgrid(g,g,g,indexing="ij"),-1).reshape(-1,3)
def wor(f):
    c=(np.stack(np.meshgrid(*[np.arange(f)]*3,indexing="ij"),-1).reshape(-1,3)+rng.random((f**3,3)))/f
    d=cKDTree(c%1,boxsize=1).query(P,workers=4)[0]*f; return 1-np.clip(d/1.1,0,1).reshape(N,N,N)
def val(f):
    a=rng.random((f,f,f)); i=P*f; b=np.floor(i).astype(int); t=i-b; t=t*t*t*(t*(t*6-15)+10); o=0
    for k in range(8):
        e=np.array([k&1,k>>1&1,k>>2&1]); q=(b+e)%f; o=o+a[q[:,0],q[:,1],q[:,2]]*np.prod(np.where(e,t,1-t),1)
    return o.reshape(N,N,N)
v=val(4)*.5+val(8)*.27+val(16)*.15+val(32)*.08; w=wor(4)*.6+wor(8)*.27+wor(16)*.13; n=lambda a:(a-a.min())/(a.max()-a.min())
R=n(n(v)*.55+n(w)*.6); G=n(wor(8)*.55+wor(16)*.3+wor(24)*.15); B=n(val(4)*.65+val(8)*.35)
a=(np.stack([R,G,B],-1)*255).astype(np.uint8); at=np.concatenate([np.concatenate(a[i*8:i*8+8],1) for i in range(8)],0); Image.fromarray(at).save(sys.argv[1]); print(R.mean(),R.std())
