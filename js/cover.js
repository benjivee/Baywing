// The picture behind the loading screen: a different aircraft each time, all photographed at the same spot by tools/covers.mjs.
// A plain script in the head, so that the picture is chosen before anything is drawn. The next one is fetched ahead and remembered, so it shows at once.
{
  const IDS = 'c172 c152 pa28 be35 sr22 da40 pa18 dhc2 pc6 m7 cj4 cx g75 g650 g700 f7x e55p hdjt lj75 pc24 b738 b38m b744 b748 b77w b779 b789 a223 a320 a21x a333 a339 a359 a35k a388 conc f16 f15 f22 f35 f18 f14 ef2k raf gripen su57 su35 mig29 mig31 j20 m2000 b2 b21 b52 b1b a10 su25 av8b tor f111 a1 c130 c17 c5 a400 a124 a225 b76f b77f a332f c23 spit p51 bf109 a6m fw190 hurri dc3 b17 lanc moss sr71 u2 e3 e2 p8 v22 v280 be200 cl415 do31 x15 x1 x47b x37b x59 xb70 prot ovt joby f4 f5 f86 f100 f104 f106 f8 f9f mig15 mig19 mig21 mig23 mig25 su15 me262 he162 meteor vampire lightning hunter arrow draken viggen tunnan miragef1 j10 jf17 tejas kf21 p38 p47 f4u yak3 i16 comet b707 vc10 caravelle viscount constellation tu144 b727 l1011 md11 b752 md82 a346 e190 crj9 atr72 dash8 bae146 tu95 tu160 vulcan f117 a6 b29 ju87 il76 beluga an72 c208 pc12 b350 dhc6 be58 c337 p180 an2 tbm9 bn2 at802 a5 dr400 g21 hawk l39 m346 alphajet magister t37 pc21 t6 extra330 su26 pitts stearman chipmunk yak52 wright bleriot camel dr1 nyp ju52 electra pby geebee r44 h145 uh1 uh60 ah64 mi24 ch47 md5 ka52 mi26 b47 b206 h125 aw139 mi8 ah1z ch53 tiger lynx s64'.split(' '), KEY = 'contrail-cover', url = id => new URL(`assets/hangar/cover/${id}.webp`, document.baseURI).href;
  // The copy made by tools/pack.py holds the pictures in bundles of five
  const bundle = id => document.documentElement.dataset.packed ? fetch(new URL(`assets/hangar/cover/${Math.floor(IDS.indexOf(id) / 5)}.json`, document.baseURI)).then(r => r.json()).then(j => j[id]) : null;
  const show = (id, u) => { if (id === now) document.documentElement.style.setProperty('--cover', `url("${u}")`); };
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } }; let next = stored(), now;
  const other = () => { const L = IDS.filter(k => k !== now); return L[Math.floor(Math.random() * L.length)]; };
  window.newCover = () => {
    now = IDS.includes(next) ? next : other(); const id = now, b = bundle(id); if (b) b.then(u => show(id, u), () => {}); else show(id, url(id));
    next = other(); try { localStorage.setItem(KEY, next); } catch { /* private window: chosen afresh each time */ }
    const ahead = () => { const b = bundle(next); if (b) b.catch(() => {}); else new Image().src = url(next); }; if (document.readyState === 'complete') ahead(); else addEventListener('load', ahead, { once: true });
  };
  newCover();
}
