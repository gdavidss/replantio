// Public, global OSM endpoints. Validate responses: some outages return HTTP 200 HTML.
const ENDPOINTS = ['https://maps.vk.com/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const cache = new Map();
export async function scanLand(bounds, {signal, fetcher = fetch, timeout = 16000, endpoints = ENDPOINTS} = {}) {
  const [south, west, north, east] = bounds;
  if (!bounds.every(Number.isFinite) || south >= north || west >= east || south < -90 || north > 90 || west < -180 || east > 180) throw new Error('Invalid map bounds');
  const key = bounds.map(n => n.toFixed(5)).join(',');
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < 600000) return hit.data;
  const query = `[out:json][timeout:12];(way["landuse"~"^(brownfield|greenfield|meadow|grass|village_green|allotments)$"](${key});way["abandoned:landuse"](${key}););out geom 200;`;
  for (const endpoint of endpoints) {
    const ctl = new AbortController();
    const abort = () => ctl.abort();
    signal?.addEventListener('abort', abort, {once:true});
    const timer = setTimeout(abort, timeout);
    try {
      const response = await fetcher(endpoint, {method:'POST', body:new URLSearchParams({data:query}), signal:ctl.signal});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      if (!Array.isArray(json.elements) || json.remark) throw new Error('Incomplete land scan');
      const data = json.elements.filter(e => e.type === 'way' && e.geometry?.length >= 4 &&
        e.geometry.every(p => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180) &&
        e.geometry[0].lat === e.geometry.at(-1).lat && e.geometry[0].lon === e.geometry.at(-1).lon)
        .map(e => ({tag:e.tags?.landuse ?? e.tags?.['abandoned:landuse'] ?? '?', pts:e.geometry.map(p => [p.lat,p.lon])}));
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (cache.size >= 20) cache.delete(cache.keys().next().value);
      cache.set(key, {time:Date.now(), data});
      return data;
    } catch (error) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  }
  throw new Error('Land scan is temporarily unavailable. Try again shortly.');
}
