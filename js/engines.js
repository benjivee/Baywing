// Engines set down one by one, for layouts that fit no pattern: ['set', [{ x, y, m, r, len, ... }]]. Those off the centre line come in pairs. From left to right
export const engineSet = r => r.E[1].flatMap(e => e.x ? [{ ...e, x: -e.x }, e] : [e]).sort((a, b) => a.x - b.x);
