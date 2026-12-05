// A single IP lookup shared by the map and the country-specific welcome.
// Country is never inferred from the selected map area or browser language.
let pending;
export function getVisitorLocation() {
  return pending ??= fetch('https://api.bigdatacloud.net/data/reverse-geocode-client', {
    signal: AbortSignal.timeout(5000),
  }).then(response => response.ok ? response.json() : null)
    .then(data => data ? {
      countryCode: typeof data.countryCode === 'string' ? data.countryCode.toUpperCase() : null,
      latitude: data.latitude,
      longitude: data.longitude,
    } : null)
    .catch(() => null);
}
