// Short ways to write down an outline in metres. What the numbers mean is explained at the top of shapes.js
export const stab = (...S) => ({ S, k: 'stab' }), elev = (...S) => ({ S, k: 'elev' }), rud = (...S) => ({ S, k: 'rud' }), fix = (...S) => ({ S, k: '' });
export const air = (rake, ...L) => ({ L, air: 1, rake }), lo = (...L) => ({ L }), one = o => ({ ...o, one: 1 }), round = (r, o) => ({ ...o, r });
// A pod or boom as [metres aft, radius] pairs along a straight line, x out from the centre and y up
export const pod = (x, y, ...P) => ({ L: P.map(([m, r, v]) => [m, x, y, r, v ?? r]) });
