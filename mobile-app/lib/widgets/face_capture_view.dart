import 'dart:async';
import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';
import '../services/face_capture_controller.dart';
import '../theme/app_colors.dart';

/// Live camera view that auto-detects a face and auto-captures once it's
/// well-framed -- used by both the one-time face-registration screen (3
/// shots) and the punch-in/out face-verification step (1 shot). Owns its
/// own camera permission request, app-lifecycle handling (releases the
/// camera when backgrounded, reacquires on resume), and the "hold steady"
/// debounce that avoids capturing a blurry mid-motion frame.
class FaceCaptureView extends StatefulWidget {
  final int shotsNeeded;
  final void Function(List<XFile> photos) onCaptured;
  final VoidCallback? onCancel;

  const FaceCaptureView({super.key, required this.shotsNeeded, required this.onCaptured, this.onCancel});

  @override
  State<FaceCaptureView> createState() => _FaceCaptureViewState();
}

class _FaceCaptureViewState extends State<FaceCaptureView> with WidgetsBindingObserver {
  final _controller = FaceCaptureController();
  StreamSubscription<FaceCaptureStatus>? _statusSub;

  FaceCaptureStatus _status = FaceCaptureStatus.initializing;
  final List<XFile> _captured = [];
  bool _capturing = false;
  bool _permissionDenied = false;
  bool _cameraReady = false;
  String? _error;

  // Consecutive "well-framed" frames required before auto-capturing --
  // at roughly one classification per processed frame, this is a fraction
  // of a second of genuinely holding still, enough to avoid a mid-blink or
  // mid-motion shot without making the wait feel long.
  static const _readyFramesRequired = 6;
  int _readyStreak = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _start();
  }

  Future<void> _start() async {
    // image_picker elsewhere in this app throws PlatformException on a
    // denied camera permission; permission_handler's explicit request here
    // instead lets this screen show a proper inline message with a path to
    // Settings, rather than surfacing a raw exception.
    final status = await Permission.camera.request();
    if (!status.isGranted) {
      if (mounted) setState(() => _permissionDenied = true);
      return;
    }
    try {
      await _controller.initialize();
      _statusSub = _controller.statusStream.listen(_onStatus);
      if (mounted) setState(() => _cameraReady = true);
    } on CameraException catch (e) {
      if (mounted) setState(() => _error = e.description ?? 'Could not start the camera.');
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not start the camera.');
    }
  }

  void _onStatus(FaceCaptureStatus status) {
    if (!mounted || _capturing) return;
    setState(() => _status = status);

    if (status == FaceCaptureStatus.faceReady) {
      _readyStreak++;
      if (_readyStreak >= _readyFramesRequired) {
        _readyStreak = 0;
        _capture();
      }
    } else {
      _readyStreak = 0;
    }
  }

  Future<void> _capture() async {
    setState(() {
      _capturing = true;
      _status = FaceCaptureStatus.capturing;
    });
    try {
      final photo = await _controller.capturePhoto();
      _captured.add(photo);

      if (_captured.length >= widget.shotsNeeded) {
        widget.onCaptured(List.of(_captured));
        return; // caller takes over (navigates away) -- no need to resume the stream
      }

      // Brief pause so "Got it!" is actually visible, and so the next shot
      // isn't taken from the exact same instant -- a little natural pose
      // variation across the 3 registration shots makes the eventual
      // CompreFace match more robust than 3 near-identical frames.
      await Future.delayed(const Duration(milliseconds: 900));
      await _controller.resumeStream();
      if (mounted) setState(() => _capturing = false);
    } catch (_) {
      if (mounted) {
        setState(() {
          _capturing = false;
          _error = 'Could not capture the photo. Please try again.';
        });
      }
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_cameraReady) return;
    if (state == AppLifecycleState.inactive || state == AppLifecycleState.paused) {
      _controller.dispose();
      _cameraReady = false;
    } else if (state == AppLifecycleState.resumed) {
      _start();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _statusSub?.cancel();
    _controller.dispose();
    super.dispose();
  }

  String get _guidance {
    switch (_status) {
      case FaceCaptureStatus.initializing:
        return 'Starting camera...';
      case FaceCaptureStatus.noFace:
        return 'Position your face in the frame';
      case FaceCaptureStatus.faceTooSmall:
        return 'Move a little closer';
      case FaceCaptureStatus.faceOffCenter:
        return 'Center your face in the frame';
      case FaceCaptureStatus.faceReady:
        return 'Hold still...';
      case FaceCaptureStatus.capturing:
        return 'Got it!';
      case FaceCaptureStatus.error:
        return 'Something went wrong';
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_permissionDenied) {
      return _messageState(
        icon: Icons.no_photography,
        message: 'Camera permission is required. Enable it from phone Settings > Apps > Aadrik Attendance.',
      );
    }
    if (_error != null) {
      return _messageState(icon: Icons.error_outline, message: _error!);
    }
    if (!_cameraReady || _controller.cameraController == null) {
      return const Center(child: CircularProgressIndicator());
    }

    final ready = _status == FaceCaptureStatus.faceReady || _status == FaceCaptureStatus.capturing;

    return Column(
      children: [
        Expanded(
          child: ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: Stack(
              fit: StackFit.expand,
              children: [
                CameraPreview(_controller.cameraController!),
                Center(
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 200),
                    width: 220,
                    height: 280,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(140),
                      border: Border.all(color: ready ? AppColors.success : Colors.white70, width: 3),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Text(_guidance, style: Theme.of(context).textTheme.titleMedium, textAlign: TextAlign.center),
        if (widget.shotsNeeded > 1) ...[
          const SizedBox(height: 8),
          Text(
            '${_captured.length} of ${widget.shotsNeeded} photos captured',
            style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
          ),
        ],
        const SizedBox(height: 8),
        if (widget.onCancel != null) TextButton(onPressed: widget.onCancel, child: const Text('Cancel')),
      ],
    );
  }

  Widget _messageState({required IconData icon, required String message}) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 48, color: Theme.of(context).colorScheme.error),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (widget.onCancel != null) ...[
              const SizedBox(height: 16),
              TextButton(onPressed: widget.onCancel, child: const Text('Cancel')),
            ],
          ],
        ),
      ),
    );
  }
}
