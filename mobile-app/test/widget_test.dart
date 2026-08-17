// Smoke test: with no saved session, the app should land on the login screen.

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';

import 'package:aadrik_tracker/main.dart';

void main() {
  testWidgets('Shows the login screen when no session is saved', (WidgetTester tester) async {
    // SessionService reads/writes via SharedPreferencesAsync, which has no
    // mock platform channel handler in the test environment by default --
    // without this, the app's startup FutureBuilder never resolves, leaving
    // an indefinite spinner that makes pumpAndSettle time out.
    SharedPreferencesAsyncPlatform.instance = InMemorySharedPreferencesAsync.empty();

    await tester.pumpWidget(const AadrikTrackerApp());
    await tester.pumpAndSettle();

    expect(find.text('Aadrik Tracker'), findsOneWidget);
    expect(find.text('Log in'), findsOneWidget);
  });
}
