import numpy as np, io, math, urllib.request as u
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import map_coordinates
from concurrent.futures import ThreadPoolExecutor as P
X0,X1,Y0,Y1=499980,609780,4118100,4227900; N=2049; Z=12
g=np.linspace(0,1,N); E,No=np.meshgrid(X0+g*(X1-X0),Y1-g*(Y1-Y0))
lon,lat=Transformer.from_crs(32610,4326,always_xy=True).transform(E,No)
px=(lon+180)/360*2**Z*256-.5; py=(1-np.arcsinh(np.tan(np.radians(lat)))/math.pi)/2*2**Z*256-.5
tx0,tx1,ty0,ty1=[int(v//256) for v in(px.min(),px.max()+1,py.min(),py.max()+1)]
def f(t): return t,np.asarray(Image.open(io.BytesIO(u.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{t[0]}/{t[1]}.png").read())).convert("RGB")).astype(np.float32)
M=np.zeros(((ty1-ty0+1)*256,(tx1-tx0+1)*256),np.float32)
with P(16) as p:
  for (x,y),a in p.map(f,[(x,y) for x in range(tx0,tx1+1) for y in range(ty0,ty1+1)]):
    M[(y-ty0)*256:(y-ty0+1)*256,(x-tx0)*256:(x-tx0+1)*256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
h=map_coordinates(M,[py-ty0*256,px-tx0*256],order=1).astype(np.float32); np.save("dem.npy",h); print(h.shape,h.min(),h.max())
