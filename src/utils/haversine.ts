function toRadians(degrees: number) {
  return (degrees * Math.PI) / 180;
}

function calculateHaversine(lat1: number, lat2: number, dLat: number, dLon: number) {
  return (
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) ** 2
  );
}

export function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
) {
  const earthRadius = 6371;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a = calculateHaversine(lat1, lat2, dLat, dLon);

  return 2 * earthRadius * Math.asin(Math.sqrt(Math.min(1, a)));
}