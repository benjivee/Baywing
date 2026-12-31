// The picture behind the loading screen: a different aircraft each time, all photographed at the same spot by tools/covers.mjs.
// A plain script in the head, so that the picture is chosen before anything is drawn. The next one is fetched ahead and remembered, so it shows at once.
{
  const IDS = 'c172 c152 pa28 be35 sr22 da40 pa18 dhc2 pc6 m7 cj4 cx g75 g650 g700 f7x e55p hdjt lj75 pc24 b738 b38m b744 b748 b77w b779 b789 a223 a320 a21x a333 a339 a359 a35k a388 conc f16 f15 f22 f35 f18 f14 ef2k raf gripen su57 su35 mig29 mig31 j20 m2000 b2 b21 b52 b1b a10 su25 av8b tor f111 a1 c130 c17 c5 a400 a124 a225 b76f b77f a332f c23 spit p51 bf109 a6m fw190 hurri dc3 b17 lanc moss sr71 u2 e3 e2 p8 v22 v280 be200 cl415 do31 x15 x1 x47b x37b x59 xb70 prot ovt joby'.split(' '), KEY = 'contrail-cover', url = id => new URL(`assets/hangar/cover/${id}.webp`, document.baseURI).href;
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } }; let next = stored(), now;
  const other = () => { const L = IDS.filter(k => k !== now); return L[Math.floor(Math.random() * L.length)]; };
  window.newCover = () => {
    now = IDS.includes(next) ? next : other(); document.documentElement.style.setProperty('--cover', `url("${url(now)}")`);
    next = other(); try { localStorage.setItem(KEY, next); } catch { /* private window: chosen afresh each time */ }
    const ahead = () => { new Image().src = url(next); }; if (document.readyState === 'complete') ahead(); else addEventListener('load', ahead, { once: true });
  };
  newCover();
}
