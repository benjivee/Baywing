# Sentinel-2 imagery + classification -> quadtree tiles and mask. Box is UTM 10N.
import rasterio, numpy as np, sys
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from concurrent.futures import ThreadPoolExecutor as P
X0,X1,Y0,Y1=499980,609780,4118100,4227900
def part(band,res,n):
    def rd(t):
        u=f"https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/10/S/{t}/2025/10/S2B_10S{t}_20251020_1_L2A/{band}.tif"
        split=4195000
        y0,y1=(Y0,split) if t=="EG" else (split,Y1)
        h=round((y1-y0)/(Y1-Y0)*n)
        with rasterio.open(u) as d:
            return d.read(window=from_bounds(X0,y0,X1,y1,d.transform),out_shape=(d.count,h,n),resampling=Resampling.nearest if band=="SCL" else Resampling.average)
    with P(2) as p: a,b=p.map(rd,["EH","EG"])
    return np.concatenate([a,b],1)
b,n=sys.argv[1],int(sys.argv[2])
a=part(b,0,n); print(b,a.shape,a.mean()); np.save(b+".npy",a)
