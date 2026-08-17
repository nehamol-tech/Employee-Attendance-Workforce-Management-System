import 'dart:io' show Platform;

/// Base URL for the backend API.
///
/// Overridable at build time via --dart-define, which is how a production
/// build should point at the real server, e.g.:
///   flutter build apk --dart-define=API_BASE_URL=https://api.example.com/api
/// When not supplied, falls back to the same emulator-friendly defaults as
/// before, so the existing local dev workflow (flutter run) is unchanged:
/// - Android emulator: 10.0.2.2 reaches the host machine's localhost.
/// - iOS simulator: localhost works directly.
/// - A real phone in dev: replace with your machine's LAN IP (e.g.
///   http://192.168.1.20:5000/api) -- a real phone cannot reach "localhost"
///   on your laptop.
const _apiBaseUrlOverride = String.fromEnvironment('API_BASE_URL');

String get apiBaseUrl {
  if (_apiBaseUrlOverride.isNotEmpty) return _apiBaseUrlOverride;
  if (Platform.isAndroid) {
    return 'http://192.168.1.21:5000/api';
  }
  return 'http://localhost:5000/api';
}
