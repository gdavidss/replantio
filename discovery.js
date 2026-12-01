// UI policies shared with the regression checks; no changes to suitability scores.
export const MODEL_VERSION = 'ecocrop-3f9318a';
export const APP_VERSION = '2026-12-01-discovery-1';
export const matchesUse = (uses, use) => use === 'all' || (use === 'edible'
  ? uses.some(u => u === 'food' || u === 'fruit') : uses.includes(use));
export function ediblePreset(current) {
  return { ...current, filter: 'edible', habit: 'all', nativeOnly: false,
    matMax: null, crownMin: null, prop: 'all', q: '', shown: 12 };
}
// Preserve only finite numerical site inputs, short labels and bounded arrays.
export function safeContext(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const clean = (v, depth = 0) => {
    if (depth > 5) return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'boolean' || v === null) return v;
    if (typeof v === 'string') return v.slice(0, 160);
    if (Array.isArray(v)) return v.slice(0, 24).map(x => clean(x, depth + 1));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !['__proto__','constructor','prototype'].includes(k)).slice(0, 60).map(([k,x]) => [k.slice(0,60),clean(x,depth+1)]));
    return null;
  };
  const result = Object.fromEntries(['appVersion','modelVersion','query','filters','site','species'].filter(k=>k in input).map(k=>[k,clean(input[k])]));
  return JSON.stringify(result).length <= 24000 ? result : null;
}
