import {normalizeSearch} from './scoring.js';
// Name relevance always outranks suitability: an excellent onion is not a potato.
export function plantMatchRank(plant, query) {
  const q = normalizeSearch(query.trim());
  if (!q) return 0;
  const names = [plant.name, plant.sci].filter(Boolean).map(normalizeSearch);
  const aliases = (plant.aliases ?? []).filter(Boolean).map(normalizeSearch);
  if (names.includes(q)) return 0;
  if (aliases.includes(q)) return 1;
  if (names.some(n=>n.split(/\s+/).includes(q))) return 2;
  if (names.some(n=>n.startsWith(q))) return 3;
  if (names.some(n=>n.includes(q))) return 4;
  if (aliases.some(n=>n.includes(q))) return 5;
  return Infinity;
}
export function rankPlantResults(rows, catalogue, query) {
  const rank = new Map(catalogue.map(plant=>[plant.id, plantMatchRank(plant,query)]));
  return rows.filter(row=>Number.isFinite(rank.get(row.id)))
    .sort((a,b)=>rank.get(a.id)-rank.get(b.id) || Number(a.invasive)-Number(b.invasive) || b.score-a.score);
}
