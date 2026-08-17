import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show PlatformException;
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:permission_handler/permission_handler.dart';
import '../services/api_client.dart';
import '../services/location_service.dart';
import '../services/location_tracking_service.dart';
import '../services/session_service.dart';
import 'face_verification_screen.dart';
import '../theme/app_colors.dart';

enum PunchMode { punchIn, punchOut }

class PunchScreen extends StatefulWidget {
  final PunchMode mode;
  const PunchScreen({super.key, required this.mode});

  @override
  State<PunchScreen> createState() => _PunchScreenState();
}

class _PunchScreenState extends State<PunchScreen> {
  final _picker = ImagePicker();
  final _odometerController = TextEditingController();

  XFile? _selfie;
  XFile? _odometerPhoto;
  bool _odometerFromPhoto = true;

  // Face verification (see face_verification_screen.dart) replaces the
  // manual selfie entirely for employees who've registered their face --
  // everyone else keeps using _selfie above, completely unchanged.
  bool _faceRegistered = false;
  String? _faceToken;
  double? _faceSimilarity;
  XFile? _faceLocalPhoto; // local copy of what was uploaded, for on-screen preview only

  Position? _position;
  bool _locating = false;
  String? _locationError;

  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _init();
  }

  // Foreground location first (existing flow), then -- only on a punch-in
  // attempt, and only once foreground succeeds -- walk through the
  // background-tracking permission sequence. Android requires "when in use"
  // to already be granted before "always" can be requested, so these must
  // run in this order, not in parallel.
  Future<void> _init() async {
    _faceRegistered = await SessionService.getFaceRegistered();
    await _fetchLocation();
    if (widget.mode == PunchMode.punchIn && _position != null) {
      await _ensureBackgroundTrackingPermissions();
    }
  }

  Future<void> _ensureBackgroundTrackingPermissions() async {
    if (!mounted) return;
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Location tracking'),
        content: const Text(
          'Aadrik Attendance needs to track your location during work hours so your employer can verify attendance and '
          'the route you took. On the next screen, please choose "Allow all the time".',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Not now')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Continue')),
        ],
      ),
    );
    if (proceed != true || !mounted) return;

    final always = await Permission.locationAlways.request();
    if (!always.isGranted && mounted) {
      // Many Android 11+ OEM builds don't offer "Allow all the time" inline
      // in that system dialog -- send the employee to Settings manually.
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Background location needed'),
          content: const Text(
            'To keep tracking your location while the app is minimized, enable "Allow all the time" for Aadrik '
            'Tracker in your phone Settings.',
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Later')),
            FilledButton(
              onPressed: () {
                Navigator.of(ctx).pop();
                openAppSettings();
              },
              child: const Text('Open Settings'),
            ),
          ],
        ),
      );
    }

    // Best-effort -- neither blocks punching in if declined. Without
    // notification permission the foreground service still runs, just
    // without a visible notification; without the battery-optimization
    // exemption, some OEMs may still kill the service more aggressively.
    await Permission.notification.request();
    await Permission.ignoreBatteryOptimizations.request();
  }

  @override
  void dispose() {
    _odometerController.dispose();
    super.dispose();
  }

  Future<void> _fetchLocation() async {
    setState(() {
      _locating = true;
      _locationError = null;
    });
    try {
      final pos = await LocationService.getCurrentPosition();
      if (mounted) setState(() => _position = pos);
    } on LocationException catch (e) {
      if (mounted) setState(() => _locationError = e.message);
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  // Camera only, deliberately -- no gallery picker, so a punch photo can't be
  // swapped for a pre-existing image.
  Future<void> _takeSelfie() async {
    final file = await _pickFromCamera(front: true);
    if (file != null && mounted) setState(() => _selfie = file);
  }

  Future<void> _takeOdometerPhoto() async {
    final file = await _pickFromCamera(front: false);
    if (file != null && mounted) setState(() => _odometerPhoto = file);
  }

  // image_picker throws rather than returning null when the camera
  // permission is denied (PlatformException(code: 'camera_access_denied')
  // on Android) -- without this, tapping the button would silently do
  // nothing, with no feedback that anything went wrong.
  Future<XFile?> _pickFromCamera({required bool front}) async {
    try {
      return await _picker.pickImage(
        source: ImageSource.camera,
        preferredCameraDevice: front ? CameraDevice.front : CameraDevice.rear,
        imageQuality: front ? 80 : 85,
      );
    } on PlatformException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.code == 'camera_access_denied'
              ? 'Camera permission is required. Enable it from phone Settings > Apps > Aadrik Attendance.'
              : 'Could not open the camera. Please try again.';
        });
      }
      return null;
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not open the camera. Please try again.');
      return null;
    }
  }

  Future<void> _openFaceVerification() async {
    final outcome = await Navigator.of(context).push<FaceVerificationOutcome>(
      MaterialPageRoute(builder: (_) => const FaceVerificationScreen()),
    );
    if (outcome != null && mounted) {
      setState(() {
        _faceToken = outcome.faceToken;
        _faceSimilarity = outcome.similarity;
        _faceLocalPhoto = XFile(outcome.localPhotoPath);
      });
    }
  }

  // Odometer reading is optional -- most employees don't use a company
  // vehicle. If one is entered though, and the photo toggle is on, the
  // photo itself is still required (same as before).
  bool get _canSubmit {
    if (_position == null) return false;
    if (_faceRegistered) {
      if (_faceToken == null) return false;
    } else {
      if (_selfie == null) return false;
    }
    final hasOdometerReading = _odometerController.text.trim().isNotEmpty;
    if (hasOdometerReading && _odometerFromPhoto && _odometerPhoto == null) return false;
    return true;
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final path = widget.mode == PunchMode.punchIn ? '/attendance/punch-in' : '/attendance/punch-out';
      final odometerText = _odometerController.text.trim();
      final fields = {
        'lat': _position!.latitude.toString(),
        'lng': _position!.longitude.toString(),
        'accuracy': _position!.accuracy.toString(),
        if (odometerText.isNotEmpty) 'odometerReading': odometerText,
        if (odometerText.isNotEmpty) 'odometerSource': _odometerFromPhoto ? 'photo' : 'manual',
        // Face-registered employees prove presence with this token (minted
        // by /face/verify, checked server-side) instead of a fresh selfie
        // upload -- the backend already has that photo from the verify step.
        if (_faceRegistered) 'faceToken': _faceToken!,
      };
      final files = {
        if (!_faceRegistered) 'selfie': _selfie!.path,
        if (odometerText.isNotEmpty && _odometerFromPhoto && _odometerPhoto != null) 'odometerPhoto': _odometerPhoto!.path,
      };

      await ApiClient.postMultipart(path, fields: fields, files: files);

      if (widget.mode == PunchMode.punchIn) {
        await LocationTrackingService.start();
      } else {
        await LocationTrackingService.stop();
      }

      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not reach the server. Check your internet connection and try again.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final title = widget.mode == PunchMode.punchIn ? 'Punch In' : 'Punch Out';

    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _buildLocationCard(),
          const SizedBox(height: 16),
          _faceRegistered ? _buildFaceVerificationCard() : _buildSelfieCard(),
          const SizedBox(height: 16),
          _buildOdometerCard(),
          if (_error != null) ...[
            const SizedBox(height: 16),
            Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ],
          const SizedBox(height: 24),
          FilledButton(
            onPressed: (_canSubmit && !_submitting) ? _submit : null,
            child: _submitting
                ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                : Text(title),
          ),
        ],
      ),
    );
  }

  Widget _buildLocationCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            Icon(Icons.my_location, color: _position != null ? AppColors.success : Colors.grey),
            const SizedBox(width: 12),
            Expanded(
              child: _locating
                  ? const Text('Getting your location...')
                  : _position != null
                      ? Text('Location captured (±${_position!.accuracy.toStringAsFixed(0)}m)')
                      : Text(_locationError ?? 'Location not captured'),
            ),
            if (!_locating) IconButton(onPressed: _fetchLocation, icon: const Icon(Icons.refresh)),
          ],
        ),
      ),
    );
  }

  Widget _buildSelfieCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Selfie', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            if (_selfie != null)
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Image.file(File(_selfie!.path), height: 180, fit: BoxFit.cover),
              ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: _takeSelfie,
              icon: const Icon(Icons.camera_alt),
              label: Text(_selfie == null ? 'Take Selfie' : 'Retake Selfie'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFaceVerificationCard() {
    final verified = _faceToken != null;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Face Verification', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            if (verified && _faceLocalPhoto != null) ...[
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Image.file(File(_faceLocalPhoto!.path), height: 180, fit: BoxFit.cover),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  const Icon(Icons.check_circle, color: AppColors.success, size: 18),
                  const SizedBox(width: 6),
                  Text(
                    'Verified'
                    '${_faceSimilarity != null ? ' (${(_faceSimilarity! * 100).toStringAsFixed(0)}% match)' : ''}',
                    style: const TextStyle(color: AppColors.success),
                  ),
                ],
              ),
              const SizedBox(height: 8),
            ],
            OutlinedButton.icon(
              onPressed: _openFaceVerification,
              icon: const Icon(Icons.face),
              label: Text(verified ? 'Re-verify' : 'Verify Face'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildOdometerCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Odometer reading (km) -- optional', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 4),
            const Text('Only needed if you used a company vehicle today.', style: TextStyle(color: Colors.grey)),
            const SizedBox(height: 8),
            TextField(
              controller: _odometerController,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(hintText: 'e.g. 10452', suffixText: 'km'),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 8),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Attach odometer photo'),
              subtitle: const Text('Recommended -- backs up the number you typed'),
              value: _odometerFromPhoto,
              onChanged: (v) => setState(() => _odometerFromPhoto = v),
            ),
            if (_odometerFromPhoto) ...[
              if (_odometerPhoto != null)
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: Image.file(File(_odometerPhoto!.path), height: 160, fit: BoxFit.cover),
                ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: _takeOdometerPhoto,
                icon: const Icon(Icons.camera_alt),
                label: Text(_odometerPhoto == null ? 'Take Odometer Photo' : 'Retake Photo'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
