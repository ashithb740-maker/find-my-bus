export type GpsPoint = { latitude: number; longitude: number };

export type RouteProjection = GpsPoint & {
  distanceMeters: number;
  progress: number;
};

export function distanceBetweenGpsPoints(a: GpsPoint, b: GpsPoint): number {
  const latScale = 111320;
  const meanLatitude = ((a.latitude + b.latitude) / 2) * Math.PI / 180;
  const lonScale = 111320 * Math.cos(meanLatitude);
  return Math.hypot(
    (b.longitude - a.longitude) * lonScale,
    (b.latitude - a.latitude) * latScale,
  );
}

/**
 * Projects a raw GPS fix onto the closest segment of the configured route.
 * Returns null when the fix is too far from the route, so GPS spikes cannot
 * pull the public marker into a nearby street or unrelated location.
 */
export function projectGpsToRoute(
  point: GpsPoint,
  path: GpsPoint[],
  maxDistanceMeters = 120,
): RouteProjection | null {
  if (path.length < 2) return null;

  const latScale = 111320;
  const lonScale = 111320 * Math.cos(point.latitude * Math.PI / 180);
  let cumulativeMeters = 0;
  let totalMeters = 0;
  const segmentLengths = path.slice(0, -1).map((a, index) =>
    distanceBetweenGpsPoints(a, path[index + 1]),
  );
  totalMeters = segmentLengths.reduce((sum, length) => sum + length, 0);
  let bestDistanceSquared = Number.POSITIVE_INFINITY;
  let bestLatitude = point.latitude;
  let bestLongitude = point.longitude;
  let bestAlongMeters = 0;

  for (let index = 0; index < path.length - 1; index++) {
    const a = path[index];
    const b = path[index + 1];
    const ax = (a.longitude - point.longitude) * lonScale;
    const ay = (a.latitude - point.latitude) * latScale;
    const bx = (b.longitude - point.longitude) * lonScale;
    const by = (b.latitude - point.latitude) * latScale;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared));
    const x = ax + t * dx;
    const y = ay + t * dy;
    const distanceSquared = x * x + y * y;
    if (distanceSquared < bestDistanceSquared) {
      bestDistanceSquared = distanceSquared;
      bestLatitude = a.latitude + (b.latitude - a.latitude) * t;
      bestLongitude = a.longitude + (b.longitude - a.longitude) * t;
      bestAlongMeters = cumulativeMeters + segmentLengths[index] * t;
    }
    cumulativeMeters += segmentLengths[index];
  }

  const distanceMeters = Math.sqrt(bestDistanceSquared);
  if (distanceMeters > maxDistanceMeters) return null;
  return {
    latitude: bestLatitude,
    longitude: bestLongitude,
    distanceMeters,
    progress: totalMeters > 0 ? bestAlongMeters / totalMeters : 0,
  };
}
