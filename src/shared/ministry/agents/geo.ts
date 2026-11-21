/** Small geographic helpers for the synthetic gazetteer and the handset-position check. */

/** [latitude, longitude] in degrees. */
export type LatLon = readonly [lat: number, lon: number];

const EARTH_RADIUS_METERS = 6_371_000;
const METERS_PER_DEGREE_LAT = 111_320;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Great-circle distance in metres. */
export const haversineMeters = (a: LatLon, b: LatLon): number => {
  const dLat = toRadians(b[0] - a[0]);
  const dLon = toRadians(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a[0])) * Math.cos(toRadians(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** The point `eastMeters` east and `northMeters` north of `origin` (flat-earth approximation, fine below ~50 km). */
export const offsetPoint = (origin: LatLon, eastMeters: number, northMeters: number): LatLon => [
  origin[0] + northMeters / METERS_PER_DEGREE_LAT,
  origin[1] + eastMeters / (METERS_PER_DEGREE_LAT * Math.cos(toRadians(origin[0])))
];

/** "85 m", "1.2 km", "212 km". */
export const formatDistance = (meters: number): string => {
  if (!Number.isFinite(meters)) return "n/a";
  if (meters < 1000) return `${Math.round(meters)} m`;
  if (meters < 10_000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters / 1000)} km`;
};
