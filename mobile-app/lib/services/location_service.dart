import 'package:geolocator/geolocator.dart';

class LocationException implements Exception {
  final String message;
  LocationException(this.message);
  @override
  String toString() => message;
}

class LocationService {
  /// Requests permission if needed and returns a single high-accuracy fix.
  /// Used at punch-in/out and fuel-entry time, where accuracy matters more
  /// than battery (unlike the periodic background pings during a shift).
  static Future<Position> getCurrentPosition() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      throw LocationException('Location services are turned off. Please enable GPS and try again.');
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) {
        throw LocationException('Location permission denied. It is required to punch in/out.');
      }
    }
    if (permission == LocationPermission.deniedForever) {
      throw LocationException('Location permission permanently denied. Enable it from phone Settings > Apps.');
    }

    return Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high),
    );
  }
}
