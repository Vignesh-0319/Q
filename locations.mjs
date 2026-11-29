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
