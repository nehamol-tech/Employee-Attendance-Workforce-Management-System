import 'dart:io' show Platform;
import 'package:device_info_plus/device_info_plus.dart';
import 'api_client.dart';
import 'session_service.dart';
import 'location_tracking_service.dart';

class AuthService {
  static Future<String> _deviceModel() async {
    try {
      final info = DeviceInfoPlugin();
      if (Platform.isAndroid) {
        final a = await info.androidInfo;
        return '${a.manufacturer} ${a.model}';
      } else if (Platform.isIOS) {
        final i = await info.iosInfo;
        return '${i.name} ${i.model}';
      }
    } catch (_) {
      // Best-effort only -- the server doesn't require this field.
    }
    return 'Unknown device';
  }

  /// Logs in with employeeCode + PIN. First login for an account binds this
  /// install's deviceId permanently on the server; a later login from a
  /// different install is rejected until an admin clears the binding.
  static Future<void> login(String employeeCode, String pin) async {
    final deviceId = await SessionService.getOrCreateDeviceId();
    final deviceModel = await _deviceModel();

    final body = await ApiClient.post('/auth/login', {
      'employeeCode': employeeCode.trim().toUpperCase(),
      'pin': pin.trim(),
      'deviceId': deviceId,
      'deviceModel': deviceModel,
    }, auth: false);

    final employee = body['employee'] as Map<String, dynamic>;
    await SessionService.saveSession(
      token: body['token'] as String,
      employeeId: employee['id'] as String,
      employeeCode: employee['employeeCode'] as String,
      name: employee['name'] as String,
      role: employee['role'] as String,
      faceRegistered: employee['faceRegistered'] as bool? ?? false,
    );
  }

  static Future<void> logout() async {
    // Stop tracking before clearing the session -- otherwise a still-running
    // background service would keep trying to POST location updates with a
    // token that no longer exists.
    await LocationTrackingService.stop();
    await SessionService.clear();
  }

  static Future<bool> isLoggedIn() async {
    final token = await SessionService.getToken();
    return token != null && token.isNotEmpty;
  }
}
