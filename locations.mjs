export function findNearby(providers, latitude, longitude, radius = 25) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return [];
  const radians = degree => degree * Math.PI / 180;
  return Object.entries(providers).map(([id, place]) => {
    const deltaLat = radians(place.lat - latitude);
    const deltaLng = radians(place.lng - longitude);
    const h = Math.sin(deltaLat / 2) ** 2 + Math.cos(radians(latitude)) * Math.cos(radians(place.lat)) * Math.sin(deltaLng / 2) ** 2;
    return { id, km: 12742 * Math.asin(Math.sqrt(Math.min(1, h))) };
  }).filter(p => p.km <= radius).sort((a, b) => a.km - b.km || a.id.localeCompare(b.id));
}

export function distanceLabel(km) {
  return km < 1 ? 'Under 1 km away' : 'About ' + Math.round(km) + ' km away';
}

export async function suggestBusinessAddress({latitude, longitude}) {
  const url = new URL('https://photon.komoot.io/reverse');
  url.search = new URLSearchParams({lat: latitude, lon: longitude, lang: 'en', radius: '0.3', limit: '3'});
  const response = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Address lookup is unavailable.');

  const {features} = await response.json();
  const places = (features ?? []).map(feature => feature.properties ?? {});
  const road = place => place.street || (place.type === 'street' ? place.name : '');
  const place = places.find(road) ?? places[0] ?? {};
  const city = place.city || places.find(item => item.city)?.city ||
    places.find(item => item.type === 'city')?.name || '';
  const address = road(place) ? [place.housenumber, road(place)].filter(Boolean).join(' ') : '';
  return {address, city};
}
