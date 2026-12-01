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

async function reversePlaces({latitude, longitude}, filters) {
  const url = new URL('https://photon.komoot.io/reverse');
  url.search = new URLSearchParams({lat: latitude, lon: longitude, lang: 'en', ...filters});
  const response = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error('Address lookup is unavailable.');

  const {features} = await response.json();
  return (features ?? []).map(feature => feature.properties ?? {});
}

function cityName(places) {
  return places.find(place => place.city)?.city ?? places.find(place => place.type === 'city')?.name ?? '';
}

async function enclosingCity({latitude, longitude}) {
  const url = new URL('https://overpass-api.de/api/interpreter');
  const query = '[out:json][timeout:5];is_in('+Number(latitude)+','+Number(longitude)+')->.areas;'+
    '(area.areas["place"~"^(city|town)$"];area.areas["boundary"="administrative"]["designation"~"^(municipal_corporation|municipality|municipal_council)$"];);out tags;';
  url.searchParams.set('data', query);
  const response = await fetch(url, {
    credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error('City lookup is unavailable.');
  const result = await response.json();
  if (result.remark) return '';
  const names = new Set(result.elements.map(({tags}) => tags?.['name:en'] || tags?.name).filter(Boolean));
  return names.size === 1 ? [...names][0] : '';
}

export async function suggestBusinessAddress(point) {
  const [boundary, streets] = await Promise.allSettled([
    enclosingCity(point), reversePlaces(point, {radius:'0.05', limit:'3'}),
  ]);
  if (boundary.status === 'rejected' && streets.status === 'rejected') {
    throw new Error('Address lookup is unavailable.');
  }
  const places = streets.status === 'fulfilled' ? streets.value : [];
  const roads = new Set(places.map(place => place.street || (place.type === 'street' && place.name)).filter(Boolean));
  const address = point.accuracy <= 50 && roads.size === 1 ? [...roads][0] : '';
  const confirmedCity = boundary.status === 'fulfilled' && boundary.value;
  const city = confirmedCity || cityName(places);
  return {address, city, nearbyCity:Boolean(city && !confirmedCity)};
}
