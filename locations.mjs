export const allAreas = 'all';
export const nearbyArea = 'nearby';
export const providers = Object.freeze({
  'studio-north': { name:'Studio North', service:'Haircut & styling', address:'Sector 17, Chandigarh', area:'Chandigarh', price:450, duration:30, lat:30.738, lng:76.783, instructions:'Arrive 5 minutes early.' },
  'fix-lab': { name:'Fix Lab', service:'Device consultation', address:'Sector 22, Chandigarh', area:'Chandigarh', price:200, duration:20, lat:30.726, lng:76.772, instructions:'Bring your device and charger.' },
  'west-end': { name:'West End Studio', service:'Haircut & styling', address:'Phase 7, Mohali', area:'Mohali', price:400, duration:30, lat:30.709, lng:76.727, instructions:'Arrive 5 minutes early.' },
});
export const defaultProvider = 'studio-north';
export const areas = [...new Set(Object.values(providers).map(p => p.area))];
export const providerFor = id => Object.hasOwn(providers, id) ? providers[id] : providers[defaultProvider];

export function matchProviders(area, nearby = []) {
  if (area === nearbyArea) return nearby;
  return Object.entries(providers).filter(([, p]) => area === allAreas || p.area === area)
    .map(([id]) => ({ id }));
}

export function findNearby(latitude, longitude, radius = 25) {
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
