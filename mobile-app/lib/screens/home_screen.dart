import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../services/auth_service.dart';
import '../services/session_service.dart';
import '../services/location_tracking_service.dart';
import 'login_screen.dart';
import 'punch_screen.dart';
import 'leave_screen.dart';
import 'fuel_screen.dart';
import 'report_screen.dart';
import 'face_registration_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  String _name = '';
  String _employeeCode = '';
  Map<String, dynamic>? _todayAttendance;
  bool _loading = true;
  String? _error;
  bool _faceRegistered = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final name = await SessionService.getName() ?? '';
      final code = await SessionService.getEmployeeCode() ?? '';
      final faceRegistered = await SessionService.getFaceRegistered();
      final res = await ApiClient.get('/attendance/today');
      if (!mounted) return;
      setState(() {
        _name = name;
        _employeeCode = code;
        _faceRegistered = faceRegistered;
        _todayAttendance = res['attendance'] as Map<String, dynamic>?;
      });
      await _reconcileTracking();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not load today\'s attendance. Pull down to retry.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  // If the employee is punched in but not out, and tracking isn't already
  // running, (re)start it. Covers the app (or its background service)
  // having been killed by the OS -- or force-closed by the employee --
  // while still clocked in; reopening the app is what notices and recovers.
  Future<void> _reconcileTracking() async {
    if (_hasPunchedIn && !_hasPunchedOut) {
      if (!await LocationTrackingService.isRunning()) {
        await LocationTrackingService.start();
      }
    }
  }

  Future<void> _logout() async {
    await AuthService.logout();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(MaterialPageRoute(builder: (_) => const LoginScreen()), (route) => false);
  }

  bool get _hasPunchedIn => _todayAttendance != null && _todayAttendance!['punchIn'] != null;
  bool get _hasPunchedOut => _todayAttendance != null && _todayAttendance!['punchOut'] != null;

  Future<void> _openPunch(PunchMode mode) async {
    final done = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => PunchScreen(mode: mode)),
    );
    if (done == true) _load();
  }

  Future<void> _openFaceRegistration() async {
    final done = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => const FaceRegistrationScreen()),
    );
    if (done == true) _load(); // picks up the now-true faceRegistered flag
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(_name.isEmpty ? 'Aadrik Attendance' : _name),
        actions: [IconButton(onPressed: _logout, icon: const Icon(Icons.logout))],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Text(_employeeCode, style: Theme.of(context).textTheme.labelLarge),
                  const SizedBox(height: 16),
                  if (_error != null)
                    Card(
                      color: Theme.of(context).colorScheme.errorContainer,
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Text(_error!),
                      ),
                    ),
                  _buildPunchCard(),
                  const SizedBox(height: 16),
                  GridView.count(
                    crossAxisCount: 2,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    crossAxisSpacing: 12,
                    mainAxisSpacing: 12,
                    children: [
                      _MenuTile(
                        icon: Icons.event_busy,
                        label: 'Leave / Permission',
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const LeaveScreen())),
                      ),
                      _MenuTile(
                        icon: Icons.local_gas_station,
                        label: 'Fuel Entry',
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const FuelScreen())),
                      ),
                      _MenuTile(
                        icon: Icons.bar_chart,
                        label: 'Monthly Report',
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ReportScreen())),
                      ),
                      _MenuTile(
                        icon: _faceRegistered ? Icons.face_retouching_natural : Icons.face,
                        label: _faceRegistered ? 'Update Face ID' : 'Register Face',
                        onTap: _openFaceRegistration,
                      ),
                    ],
                  ),
                ],
              ),
      ),
    );
  }

  Widget _buildPunchCard() {
    String status;
    Widget? actionButton;

    if (!_hasPunchedIn) {
      status = 'Not punched in yet';
      actionButton = FilledButton.icon(
        onPressed: () => _openPunch(PunchMode.punchIn),
        icon: const Icon(Icons.login),
        label: const Text('Punch In'),
      );
    } else if (!_hasPunchedOut) {
      final time = DateTime.tryParse(_todayAttendance!['punchIn']['time'] as String)?.toLocal();
      status = 'Punched in at ${time != null ? _formatTime(time) : '--'}';
      actionButton = FilledButton.icon(
        onPressed: () => _openPunch(PunchMode.punchOut),
        icon: const Icon(Icons.logout),
        label: const Text('Punch Out'),
      );
    } else {
      final inTime = DateTime.tryParse(_todayAttendance!['punchIn']['time'] as String)?.toLocal();
      final outTime = DateTime.tryParse(_todayAttendance!['punchOut']['time'] as String)?.toLocal();
      status = 'Day complete: ${inTime != null ? _formatTime(inTime) : '--'} - ${outTime != null ? _formatTime(outTime) : '--'}';
    }

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Today', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            Text(status),
            if (actionButton != null) ...[const SizedBox(height: 16), actionButton],
          ],
        ),
      ),
    );
  }

  String _formatTime(DateTime dt) {
    final h = dt.hour.toString().padLeft(2, '0');
    final m = dt.minute.toString().padLeft(2, '0');
    return '$h:$m';
  }
}

class _MenuTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _MenuTile({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 32, color: Theme.of(context).colorScheme.primary),
              const SizedBox(height: 8),
              Text(label, textAlign: TextAlign.center),
            ],
          ),
        ),
      ),
    );
  }
}
