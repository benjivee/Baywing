"""Bake source data into the simulator's assets. World frame: x east, z south, metres, origin at the box centre (UTM 10N)."""
import sys, json, math, csv, numpy as np
from PIL import Image
from pyproj import Transformer
X0,X1,Y0,Y1=499980,609780,4118100,4227900; S=X1-X0; CX,CY=(X0+X1)/2,(Y0+Y1)/2
OUT=sys.argv[2]; T=Transformer.from_crs(4326,32610,always_xy=True)
def loc(lon,lat):
    e,n=T.transform(lon,lat); return np.asarray(e)-CX,-(np.asarray(n)-CY)
def pack(raw,name):
    b=np.frombuffer(np.uint32(len(raw)).tobytes()+raw,np.uint8); w=max(16,int(math.ceil(math.sqrt(len(b)/3)))); h=int(math.ceil(len(b)/3/w))
    a=np.zeros(w*h*3,np.uint8); a[:len(b)]=b; Image.fromarray(a.reshape(h,w,3)).save(name)
APT={"KSFO":"San Francisco Intl","KOAK":"Oakland Intl","KSJC":"San Jose Intl","KNUQ":"Moffett Federal Airfield","KHWD":"Hayward Executive","KHAF":"Half Moon Bay","KLVK":"Livermore Municipal","KCCR":"Buchanan Field","KPAO":"Palo Alto"}
def runways():
    R=[]
    for r in csv.DictReader(open("runways.csv")):
        if r["airport_ident"] in APT and r["closed"]=="0" and r["he_latitude_deg"]:
            x,z=loc([float(r["le_longitude_deg"]),float(r["he_longitude_deg"])],[float(r["le_latitude_deg"]),float(r["he_latitude_deg"])])
            dt=lambda k:round(float(r[k] or 0)*.3048,1)
            R.append(dict(ap=r["airport_ident"],w=round(float(r["width_ft"])*.3048,1),surf=r["surface"],a=[round(float(x[0]),1),round(float(z[0]),1)],b=[round(float(x[1]),1),round(float(z[1]),1)],na=r["le_ident"],nb=r["he_ident"],ea=float(r["le_elevation_ft"])*.3048,eb=float(r["he_elevation_ft"])*.3048,da=dt("le_displaced_threshold_ft"),db=dt("he_displaced_threshold_ft")))
    return R
def tiles():
    from concurrent.futures import ThreadPoolExecutor
    a=np.moveaxis(np.load("TCI.npy"),0,2).astype(np.float32)/255
    lut=lambda v:np.clip(1.28*np.power(v,.78),0,1)
    a=lut(a); m=a.mean(2,keepdims=True); a=np.clip(m+(a-m)*1.12,0,1); a=(a*255).astype(np.uint8); im=Image.fromarray(a)
    def f(j):
        L,x,y,s=j; s.crop((x*1024,y*1024,x*1024+1024,y*1024+1024)).save(f"{OUT}/img/{L}_{x}_{y}.webp",quality=[84,82,78,72][L],method=4)
    J=[]
    for L in range(4):
        s=im if L==3 else im.resize((1024<<L,)*2,Image.LANCZOS)
        J+=[(L,x,y,s) for x in range(1<<L) for y in range(1<<L)]
    with ThreadPoolExecutor(4) as p:list(p.map(f,J))
def terrain():
    from scipy.ndimage import label,gaussian_filter,zoom,distance_transform_edt as edt
    h=np.load("dem.npy"); scl=np.load("SCL.npy")[0]; n=np.load("B08.npy")[0].astype(np.float32); r=np.load("B04.npy")[0].astype(np.float32)
    ndvi=(n-r)/(n+r+1); g=np.minimum(np.arange(4096)//2,2048); hh=h[np.ix_(g,g)]
    w=(scl==6)|((n<350)&(ndvi<.0)); 
    lab,k=label(w); sz=np.bincount(lab.ravel()); sz[0]=0; w=sz[lab]>60
    gy,gx=np.gradient(gaussian_filter(h,1)); sl=np.hypot(gx,gy)/(S/2048); w&=~(sl[np.ix_(g,g)]>.35)
    w|=hh<-3
    from scipy.ndimage import binary_closing
    w[3300:,:1500]|=binary_closing(w[3300:,:1500],np.ones((25,3))); w[-30:,:1500]=True
    big=np.zeros_like(w); lab,k=label(w); med=np.bincount(lab.ravel(),weights=hh.ravel())/np.bincount(lab.ravel()); med[0]=99; sea=med[lab]<4
    # heights on a 2049 grid
    seaV=np.zeros(h.shape,bool); s2=sea[::2,::2]; seaV[:2048,:2048]=s2; seaV[2048]=seaV[2047]; seaV[:,2048]=seaV[:,2047]
    h=np.where(seaV,0,np.maximum(h,1.2))
    R=runways(); gx,gz=np.meshgrid(np.linspace(-S/2,S/2,2049),np.linspace(-S/2,S/2,2049)); el={}
    for ap in APT:
        Q=[q for q in R if q["ap"]==ap]; P=np.array([[*q[c],q["e"+c]] for q in Q for c in "ab"])
        c=P[:,:2].mean(0); A=np.c_[P[:,:2]-c,np.ones(len(P))]
        if len(Q)==1:
            d=P[1,:2]-P[0,:2]; d/=np.hypot(*d); t=(P[:,:2]-c)@d; k=np.polyfit(t,P[:,2],1); pl=[k[0]*d[0],k[0]*d[1],k[1]]
        else: pl=np.linalg.lstsq(np.r_[A,[[60,0,0],[0,60,0]]],np.r_[P[:,2],0,0],rcond=None)[0]
        D=np.full(h.shape,1e9)
        for q in Q:
            a,b=np.array(q["a"]),np.array(q["b"]); L=b-a; t=np.clip(((gx-a[0])*L[0]+(gz-a[1])*L[1])/(L@L),0,1)
            D=np.minimum(D,np.hypot(gx-a[0]-t*L[0],gz-a[1]-t*L[1]))
        big_=ap in("KSFO","KOAK","KSJC","KNUQ"); r0=np.where(seaV,110,700 if big_ else 200); r1=np.where(seaV,170,1300 if big_ else 500)
        k=np.clip((r1-D)/(r1-r0),0,1); k=k*k*(3-2*k)
        plane=pl[0]*(gx-c[0])+pl[1]*(gz-c[1])+pl[2]; h=h*(1-k)+np.maximum(plane,1.2)*k
        el[ap]=dict(name=APT[ap],x=round(float(c[0])),z=round(float(c[1])),plane=[float(v) for v in pl])
    np.save("h.npy",h.astype(np.float32))
    q=np.round((h+10)*16).astype(np.uint16); a=np.zeros(q.shape+(3,),np.uint8); a[...,0]=q>>8; a[...,1]=q&255; Image.fromarray(a).save(f"{OUT}/height.png")
    tree=np.clip((ndvi-.42)/.25,0,1)*(r<900)*(~w); tree=gaussian_filter(tree.astype(np.float32),.7)
    import pyarrow.parquet as pq
    bb=pq.read_table("b.parquet",columns=["bbox"]).to_pandas().bbox; lon=np.array([(v["xmin"]+v["xmax"])/2 for v in bb]);lat=np.array([(v["ymin"]+v["ymax"])/2 for v in bb]); x,z=loc(lon,lat)
    H,_,_=np.histogram2d(z,x,4096,[[-S/2,S/2]]*2); u=np.clip(gaussian_filter(H.astype(np.float32),1.6)/1.0,0,1)
    m=np.stack([gaussian_filter(w.astype(np.float32),.6),tree,u],2); Image.fromarray((np.clip(m,0,1)*255).astype(np.uint8)).save(f"{OUT}/mask.webp",quality=86,method=4)
    json.dump(el,open("el.json","w"))
def buildings():
    import pyarrow.parquet as pq, shapely
    t=pq.read_table("b.parquet",columns=["geometry","height","num_floors"]).to_pandas()
    def tr(a): x,z=loc(a[:,0],a[:,1]); return np.c_[x,z]
    g=shapely.transform(shapely.from_wkb(t.geometry.values),tr); ar=shapely.area(g); hs=t.height.fillna(t.num_floors*3.4).fillna(5).values
    c=shapely.get_coordinates(shapely.centroid(g)); ok=(ar>45)&(np.abs(c)<S/2-50).all(1)
    R=runways(); rl=shapely.union_all([shapely.LineString([q["a"],q["b"]]).buffer(q["w"]/2+60) for q in R]); ok&=~shapely.intersects(shapely.points(c),rl)
    ar,hs,g,c=ar[ok],hs[ok],g[ok],c[ok]
    big=(hs>13)|(ar>800)
    near=np.zeros(len(g),bool)
    for q in R:
        if q["ap"] in("KSFO","KOAK","KSJC","KNUQ"): near|=(shapely.distance(shapely.points(c),shapely.LineString([q["a"],q["b"]]))<1500)&(ar>1500)
    ex=[]
    for i in np.flatnonzero(near):
        p=shapely.simplify(g[i],1.5); p=max(p.geoms,key=lambda k:k.area) if p.geom_type=="MultiPolygon" else p
        ex.append([round(float(hs[i]),1)]+[round(float(v),1) for v in np.array(p.exterior.coords)[:-1].ravel()])
    mr=shapely.get_coordinates(shapely.minimum_rotated_rectangle(g)).reshape(-1,5,2)
    e1=mr[:,1]-mr[:,0]; e2=mr[:,2]-mr[:,1]; w=np.hypot(*e1.T); l=np.hypot(*e2.T); rot=np.arctan2(e1[:,1],e1[:,0])%math.pi; k=np.sqrt(np.clip(ar/(w*l+.01),.4,1)); w*=k;l*=k; cc=mr[:,:4].mean(1)
    B=big&~near; a=np.c_[(cc[B]+S/2)/S*65535,w[B]*10,l[B]*10,rot[B]/math.pi*65535,hs[B]*10]; pack(np.clip(a,0,65535).astype(np.uint16).tobytes(),f"{OUT}/bld/big.png"); print("big",B.sum(),"extruded",len(ex))
    s=~big; cell=S/16; ij=np.floor((cc+S/2)/cell).astype(int); D=np.zeros(len(g),dtype=[("x","<u2"),("z","<u2"),("w","u1"),("l","u1"),("r","u1"),("h","u1")])
    f=((cc+S/2)/cell-ij)*65535; D["x"],D["z"]=np.clip(f,0,65535).T; D["w"]=np.clip(w*2,0,255);D["l"]=np.clip(l*2,0,255);D["r"]=np.clip(rot/math.pi*256,0,255);D["h"]=np.clip(hs*4,8,255); names=[]
    for y in range(16):
        row=[] # one file per row: 16 counts, then 8 bytes per house
        for x in range(16):
            q=s&(ij[:,0]==x)&(ij[:,1]==y)
            b=np.random.default_rng(1).permutation(D[q]).tobytes() if q.sum()>20 else b""; row.append(b)
            if b: names.append(f"{x}_{y}")
        if any(row): pack(np.array([len(b)//8 for b in row],np.uint32).tobytes()+b"".join(row),f"{OUT}/bld/r{y}.png")
    json.dump(dict(ex=ex,cells=names),open("bl.json","w")); print("small",s.sum(),len(names))
def airports():
    import pyarrow.parquet as pq, shapely
    t=pq.read_table("infra.parquet").to_pandas(); t=t[t["class"].isin(["taxiway","taxilane","apron"])]; el=json.load(open("el.json")); R=runways(); tw=[];ap=[]
    def tr(a): x,z=loc(a[:,0],a[:,1]); return np.c_[x,z]
    for c,geo in zip(t["class"],t.geometry):
        g=shapely.transform(shapely.from_wkb(geo),tr); q=min(R,key=lambda q:g.distance(shapely.LineString([q["a"],q["b"]])))
        if g.distance(shapely.LineString([q["a"],q["b"]]))>2500: continue
        for p in getattr(g,"geoms",[g]):
            if p.geom_type=="Polygon": 
                p=p.simplify(.8); ap.append([round(float(v),1) for v in np.array(p.exterior.coords)[:-1].ravel()])
            elif p.geom_type=="LineString": tw.append([1 if c=="taxilane" else 0,1 if q["ap"] in("KSFO","KOAK","KSJC","KNUQ") else 0]+[round(float(v),1) for v in np.array(p.simplify(.4).coords).ravel()])
    b=json.load(open("bl.json"))
    for r in R:
        for k in("ea","eb"): r[k]=round(r[k],2)
    json.dump(dict(size=S,airports=el,runways=R,taxi=tw,apron=ap,**b),open(f"{OUT}/world.json","w"),separators=(",",":")); print("taxi",len(tw),"apron",len(ap))
globals()[sys.argv[1]]()
