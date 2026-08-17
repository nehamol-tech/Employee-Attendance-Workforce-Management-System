import 'package:shared_preferences/shared_preferences.dart';

/// Persists the logged-in employee's token and profile across app restarts,
/// and the device's stable identifier used for device-binding on login.
///
/// Uses SharedPreferencesAsync (not the plain cached SharedPreferences API)
/// because these keys are read from two separate isolates: the normal UI
/// isolate and the background-tracking isolate (LocationTrackingService).
/// The plain API keeps a per-isolate in-memory cache, so e.g. a logout
/// clearing the token in the UI isolate could leave the background isolate's
/// cached copy briefly stale, sending one more request with a dead token.
/// SharedPreferencesAsync always reads/writes through to platform storage.
class SessionService {
  static const _kToken = 'token';
  static const _kEmployeeId = 'employeeId';
  static const _kEmployeeCode = 'employeeCode';
  static const _kName = 'name';
  static const _kRole = 'role';
  static const _kDeviceId = 'deviceId';
  static const _kFaceRegistered = 'faceRegistered';

  static final _prefs = SharedPreferencesAsync();

  static Future<void> saveSession({
    required String token,
    required String employeeId,
    required String employeeCode,
    required String name,
    required String role,
    bool faceRegistered = false,
  }) async {
    await _prefs.setString(_kToken, token);
    await _prefs.setString(_kEmployeeId, employeeId);
    await _prefs.setString(_kEmployeeCode, employeeCode);
    await _prefs.setString(_kName, name);
    await _prefs.setString(_kRole, role);
    await _prefs.setBool(_kFaceRegistered, faceRegistered);
  }

  static Future<String?> getToken() => _prefs.getString(_kToken);

  static Future<String?> getEmployeeCode() => _prefs.getString(_kEmployeeCode);

  static Future<String?> getName() => _prefs.getString(_kName);

  static Future<String?> getRole() => _prefs.getString(_kRole);

  static Future<bool> getFaceRegistered() async => await _prefs.getBool(_kFaceRegistered) ?? false;

  /// Called right after a successful face registration so the rest of the
  /// app (in particular the punch screen) picks up the new face-required
  /// flow immediately, without needing the employee to log out and back in.
  static Future<void> setFaceRegistered(bool value) => _prefs.setBool(_kFaceRegistered, value);

  static Future<void> clear() async {
    await _prefs.remove(_kToken);
    await _prefs.remove(_kEmployeeId);
    await _prefs.remove(_kEmployeeCode);
    await _prefs.remove(_kName);
    await _prefs.remove(_kRole);
    await _prefs.remove(_kFaceRegistered);
  }

  /// A stable per-install identifier used for device binding. Generated once
  /// and cached -- NOT the Android ID / IDFV directly, since those can be
  /// harder to reason about across app reinstalls; a locally generated UUID
  /// persisted in SharedPreferences is simpler and good enough for binding
  /// "this app install" to one employee account.
  static Future<String> getOrCreateDeviceId() async {
    var id = await _prefs.getString(_kDeviceId);
    if (id == null) {
      id = _generateId();
      await _prefs.setString(_kDeviceId, id);
    }
    return id;
  }

  static String _generateId() {
    final rand = DateTime.now().microsecondsSinceEpoch;
    return 'dev-$rand-${rand.hashCode.toRadixString(16)}';
  }
}
