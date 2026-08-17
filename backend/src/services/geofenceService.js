const OfficeLocation = require("../models/OfficeLocation");
const { distanceMeters } = require("../utils/geo");

// Finds the nearest active office to (lat, lng) and checks whether the
// point falls within that office's own configured radius.
//
// If no active office locations exist at all, this deliberately does NOT
// block attendance -- returning withinGeofence: null means "not evaluated"
// rather than "failed", so shipping this feature before an admin has
// configured any office doesn't lock every employee out of punching in.
// Once at least one active office exists, withinGeofence becomes a real
// true/false and attendanceController enforces it.
async function checkGeofence(lat, lng) {
  const offices = await OfficeLocation.find({ isActive: true });

  if (offices.length === 0) {
    return { withinGeofence: null, distanceFromOfficeMeters: null, officeLocationId: null };
  }

  let nearest = null;
  let nearestDistance = Infinity;
  for (const office of offices) {
    const distance = distanceMeters({ lat, lng }, { lat: office.latitude, lng: office.longitude });
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = office;
    }
  }

  return {
    withinGeofence: nearestDistance <= nearest.radiusMeters,
    distanceFromOfficeMeters: Math.round(nearestDistance),
    officeLocationId: nearest._id,
  };
}

module.exports = { checkGeofence };
