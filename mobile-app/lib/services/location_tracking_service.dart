import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;
import 'package:flutter_background_service/flutter_background_service.dart';
import 'package:geolocator/geolocator.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api_client.dart';
import 'session_service.dart';

/// Real interval between pings while tracking is active. Kept as one named
/// constant so the temporary short interval used during live device testing
/// is a one-line, clearly-visible change rather than a scattered edit.
const _pingInterval = Duration(minutes: 10);

const _queueKey = 'pendingLocationPings';
const _maxQueueSize = 500; // defensive cap, not a realistic daily volume (~50-55/day expected)
const _requestTimeout = Duration(seconds: 20);

/// Starts/stops automatic location pings for the duration of a punch-in
/// session. Two different underlying mechanisms depending on platform,
/// behind one shared start()/stop()/isRunning() interface:
///
/// - Android: a real foreground service (flutter_background_service), with
///   its own Timer.periodic every [_pingInterval] -- survives the app being
///   minimized/backgrounded, shows a persistent notification (required by
///   Android for foreground services, and also the transparent thing to do).
/// - iOS: geolocator's native background position stream (CoreLocation),
///   time-gated to roughly [_pingInterval] -- see _startIosStream for why
///   this is a different mechanism, not a limitation of laziness.
///
/// Every ping funnels through _sendPing, which tries the live single-ping
/// endpoint first and falls back to a locally-persisted queue (flushed via
/// the batch endpoint) when the network is unavailable.
///
/// Class-level entry-point pragma (in addition to the one already on
/// _onAndroidStart below) -- release/profile builds AOT-compile with
/// aggressive tree-shaking, and the background isolate reaches this class
/// via native reflection (flutter_background_service's callback-handle
/// mechanism), which needs the enclosing class preserved, not just the
/// static method. Without it this only ever surfaced as a non-fatal debug
/// warning (JIT mode doesn't tree-shake the same way) but breaks outright
/// in release.
@pragma('vm:entry-point')
class LocationTrackingService {
  static final _service = FlutterBackgroundService();
  static StreamSubscription<Position>? _iosSubscription;
  static DateTime? _iosLastSentAt;

  /// Registers the Android foreground-service entrypoint + notification
  /// details. Call once at app startup, before runApp -- this does NOT
  /// start tracking, only makes start() able to do so later. No-op on iOS,
  /// which uses a plain position stream instead (see start()/_startIosStream).
  static Future<void> configure() async {
    if (!Platform.isAndroid) return;

    // No notificationChannelId here, deliberately -- specifying a custom one
    // requires creating that Android NotificationChannel yourself first (e.g.
    // via flutter_local_notifications) before the service ever starts. We
    // weren't doing that, so the channel never existed and startForeground()
    // was rejected by the OS with CannotPostForegroundServiceNotificationException
    // ("Bad notification for startForeground"), crashing the app. Omitting it
    // makes the plugin fall back to its own built-in default channel, which
    // it does create correctly (see BackgroundService.onCreate() upstream).
    await _service.configure(
      androidConfiguration: AndroidConfiguration(
        onStart: _onAndroidStart,
        autoStart: false,
        isForegroundMode: true,
        initialNotificationTitle: 'Aadrik Attendance',
        initialNotificationContent: 'Tracking your location for this shift',
        foregroundServiceNotificationId: 8420,
      ),
      iosConfiguration: IosConfiguration(),
    );
  }

  /// Begin sending pings. Call right after a successful punch-in.
  static Future<void> start() async {
    if (Platform.isAndroid) {
      if (await _service.isRunning()) return;
      await _service.startService();
    } else if (Platform.isIOS) {
      await _startIosStream();
    }
  }

  /// Stop sending pings. Call right after a successful punch-out, and on logout.
  static Future<void> stop() async {
    if (Platform.isAndroid) {
      if (await _service.isRunning()) {
        _service.invoke('stopService');
      }
    } else if (Platform.isIOS) {
      await _iosSubscription?.cancel();
      _iosSubscription = null;
      _iosLastSentAt = null;
    }
  }

  static Future<bool> isRunning() async {
    if (Platform.isAndroid) return _service.isRunning();
    return _iosSubscription != null;
  }

  // ---------------------------------------------------------------------
  // iOS: CoreLocation background streaming, time-gated to _pingInterval.
  //
  // flutter_background_service's iOS path rides on BGTaskScheduler, a
  // ~30s opportunistic execution window with no reliable fixed cadence --
  // the wrong tool for "every 10 minutes, continuously." geolocator's
  // position stream with AppleSettings.allowBackgroundLocationUpdates uses
  // CoreLocation's actual background-delivery mechanism instead. Because
  // that stream emits on movement rather than on a timer, every emitted
  // position is checked against "has it been >=_pingInterval since the
  // last one we sent" before being forwarded -- so a moving employee pings
  // close to every 10 minutes, a stationary one may ping less often. That
  // is expected behavior given iOS's real constraints, not a bug.
  // ---------------------------------------------------------------------
  static Future<void> _startIosStream() async {
    await _iosSubscription?.cancel();
    _iosLastSentAt = null;

    final settings = AppleSettings(
      accuracy: LocationAccuracy.medium,
      activityType: ActivityType.other,
      distanceFilter: 50,
      pauseLocationUpdatesAutomatically: false,
      allowBackgroundLocationUpdates: true,
      showBackgroundLocationIndicator: true,
    );

    _iosSubscription = Geolocator.getPositionStream(locationSettings: settings).listen((position) {
      final now = DateTime.now();
      if (_iosLastSentAt != null && now.difference(_iosLastSentAt!) < _pingInterval) return;
      _iosLastSentAt = now;
      _sendPing(position, now);
    });
  }

  // ---------------------------------------------------------------------
  // Android: foreground-service entrypoint. Runs in its own FlutterEngine
  // (flutter_background_service_android's own entrypoint() already calls
  // WidgetsFlutterBinding.ensureInitialized() before invoking this), not
  // the app's normal isolate. Plugins (shared_preferences, geolocator) are
  // registered into that engine automatically as part of standard Android
  // FlutterEngine creation -- verified empirically against this Flutter
  // SDK version rather than assumed, see verification notes.
  // ---------------------------------------------------------------------
  @pragma('vm:entry-point')
  static void _onAndroidStart(ServiceInstance service) async {
    service.on('stopService').listen((event) {
      service.stopSelf();
    });

    Future<void> tick() async {
      try {
        final position = await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(accuracy: LocationAccuracy.medium),
        );
        await _sendPing(position, DateTime.now());
      } catch (_) {
        // GPS unavailable this tick (indoors, GPS off, etc.) -- try again next tick.
      }
    }

    await tick(); // first ping right away, not after waiting a full interval
    Timer.periodic(_pingInterval, (_) => tick());
  }

  // ---------------------------------------------------------------------
  // Shared send/queue/flush logic -- identical for both platforms.
  // ---------------------------------------------------------------------

  static Future<void> _sendPing(Position position, DateTime capturedAt) async {
    final token = await SessionService.getToken();
    if (token == null) return; // logged out; nothing to send under

    final ping = {
      'lat': position.latitude,
      'lng': position.longitude,
      'accuracy': position.accuracy,
      'timestamp': capturedAt.toIso8601String(),
    };

    try {
      await ApiClient.post('/location/update', ping).timeout(_requestTimeout);
      await _flushQueue();
    } on ApiException catch (e) {
      if (e.statusCode == 401) {
        // Token expired, or an admin reset this device's binding -- this
        // will never succeed, so stop instead of queueing forever.
        await stop();
        return;
      }
      await _enqueue(ping);
    } catch (_) {
      // Network error, timeout, 5xx, etc. -- keep it for later.
      await _enqueue(ping);
    }
  }

  static Future<void> _enqueue(Map<String, dynamic> ping) async {
    final prefs = SharedPreferencesAsync();
    final queue = await _readQueue(prefs);
    queue.add(ping);
    if (queue.length > _maxQueueSize) {
      queue.removeRange(0, queue.length - _maxQueueSize);
    }
    await prefs.setString(_queueKey, jsonEncode(queue));
  }

  static Future<void> _flushQueue() async {
    final prefs = SharedPreferencesAsync();
    final queue = await _readQueue(prefs);
    if (queue.isEmpty) {
      await prefs.remove(_queueKey);
      return;
    }
    try {
      await ApiClient.post('/location', {'pings': queue}).timeout(_requestTimeout);
      await prefs.remove(_queueKey);
    } catch (_) {
      // Still offline / still failing -- leave the queue for the next tick to retry.
    }
  }

  static Future<List<Map<String, dynamic>>> _readQueue(SharedPreferencesAsync prefs) async {
    final raw = await prefs.getString(_queueKey);
    if (raw == null) return [];
    return (jsonDecode(raw) as List).cast<Map<String, dynamic>>();
  }
}
