# Extract big buildings and airport ground features from Overture Maps
import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc, sys, time, pyarrow.parquet as pq
theme,typ,out=sys.argv[1:4]
s=fs.S3FileSystem(anonymous=True,region="us-west-2")
d=ds.dataset(f"overturemaps-us-west-2/release/2026-12-16.0/theme={theme}/type={typ}/",filesystem=s,format="parquet")
f=ds.field
flt=(f("bbox","xmin")>-123.0)&(f("bbox","xmin")<-121.75)&(f("bbox","ymin")>37.2)&(f("bbox","ymin")<38.2)
cols=["bbox","geometry","class","subtype"]+(["height","num_floors"] if typ=="building" else ["names"])
if typ!="building": flt=flt&f("subtype").isin(["airport","bridge"])
t0=time.time(); t=d.to_table(columns=cols,filter=flt); print(typ,t.num_rows,time.time()-t0); pq.write_table(t,out)
