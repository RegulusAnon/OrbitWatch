/** Frontend propagation. ECEF positions keep satellite dots aligned to Earth texture. */
import * as satellite from 'satellite.js';

const cache = new Map();
const RAD = Math.PI / 180;

export function propagator(record) {
  const key = `${record.id}:${record.epoch}:${record.line1 || ''}`;
  if (!cache.has(key)) {
    const rec = record.format === 'omm'
      ? satellite.json2satrec(record.elements)
      : satellite.twoline2satrec(record.line1, record.line2);
    cache.set(key, rec);
  }
  return cache.get(key);
}

export function sample(record, time) {
  try {
    const sat = propagator(record);
    const result = satellite.propagate(sat, time);
    if (!result || !result.position || !result.velocity) return null;
    const gmst = satellite.gstime(time);
    const point = satellite.eciToGeodetic(result.position, gmst);
    if (![point.latitude, point.longitude, point.height].every(Number.isFinite)) return null;
    return {
      latitude: satellite.degreesLat(point.latitude),
      longitude: satellite.degreesLong(point.longitude),
      altitude: point.height,
      velocity: Math.hypot(result.velocity.x, result.velocity.y, result.velocity.z),
      ecef: satellite.eciToEcf(result.position, gmst),
    };
  } catch (error) {
    // Decayed or invalid element sets are intentionally not rendered.
    return null;
  }
}

export function observerAngles(record, time, lat, lon) {
  try {
    const s = sample(record, time);
    if (!s) return null;
    const angles = satellite.ecfToLookAngles(
      {latitude: lat * RAD, longitude: lon * RAD, height: 0}, s.ecef,
    );
    return {
      azimuth: satellite.radiansToDegrees(angles.azimuth),
      elevation: satellite.radiansToDegrees(angles.elevation),
      range: angles.rangeSat,
    };
  } catch { return null; }
}

export function meanPeriod(record) {
  const n = record.format === 'omm'
    ? Number(record.elements.MEAN_MOTION)
    : Number(record.line2.slice(52, 63));
  return n > 0 ? 1440 / n : 96;
}
