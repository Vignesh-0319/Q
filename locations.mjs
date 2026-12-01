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

export async function suggestBusinessAddress(point) {
  const places = await reversePlaces(point, {radius: '0.3', limit: '3'});
  const road = place => place.street || (place.type === 'street' ? place.name : '');
  const streetPlace = places.find(road);
  const address = streetPlace ? [streetPlace.housenumber, road(streetPlace)].filter(Boolean).join(' ') : '';
  let city = streetPlace?.city || cityName(places);

  let nearbyCity = false;
  if (!city) {
    try {
      const cities = await reversePlaces(point, {radius: '15', limit: '1', layer: 'city'});
      city = cityName(cities);
      nearbyCity = Boolean(city);
    } catch {
      // Keep the street suggestion when the broader lookup fails.
    }
  }

  return {address, city, nearbyCity};
}
