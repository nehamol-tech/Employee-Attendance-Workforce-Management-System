import 'package:flutter/material.dart';
import 'package:camera/camera.dart';
import '../services/api_client.dart';
import '../services/face_service.dart';
import '../services/session_service.dart';
import '../widgets/face_capture_view.dart';
import '../theme/app_colors.dart';

enum _Stage { capturing, uploading, error, done }

/// One-time face enrollment: captures 3 photos via the live face-detection
/// camera and uploads them to the backend, which registers them against
/// this employee's CompreFace subject. On success, punch-in/out switches
/// from manual selfies to automatic face verification for this employee
/// going forward (see punch_screen.dart).
class FaceRegistrationScreen extends StatefulWidget {
  const FaceRegistrationScreen({super.key});

  @override
  State<FaceRegistrationScreen> createState() => _FaceRegistrationScreenState();
}

class _FaceRegistrationScreenState extends State<FaceRegistrationScreen> {
  _Stage _stage = _Stage.capturing;
  String? _error;
  // Bumps the FaceCaptureView's key on retry, forcing a clean remount
  // (fresh camera session, capture count reset to 0) instead of trying to
  // resume a half-finished 3-shot sequence after an upload failure.
  int _captureAttempt = 0;

  Future<void> _onCaptured(List<XFile> photos) async {
    setState(() => _stage = _Stage.uploading);
    try {
      await FaceService.register(photos.map((p) => p.path).toList());
      await SessionService.setFaceRegistered(true);
      if (mounted) setState(() => _stage = _Stage.done);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _stage = _Stage.error;
          _error = e.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _stage = _Stage.error;
          _error = 'Could not reach the server. Check your internet connection and try again.';
        });
      }
    }
  }

  void _retry() {
    setState(() {
      _stage = _Stage.capturing;
      _error = null;
      _captureAttempt++;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Register Your Face')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: _buildBody(),
      ),
    );
  }

  Widget _buildBody() {
    switch (_stage) {
      case _Stage.capturing:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Look straight at the camera and hold still. We\'ll automatically take 3 photos.',
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 16),
            Expanded(
              child: FaceCaptureView(
                key: ValueKey(_captureAttempt),
                shotsNeeded: 3,
                onCaptured: _onCaptured,
                onCancel: () => Navigator.of(context).pop(false),
              ),
            ),
          ],
        );

      case _Stage.uploading:
        return const Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircularProgressIndicator(),
              SizedBox(height: 16),
              Text('Registering your face...'),
            ],
          ),
        );

      case _Stage.error:
        return Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.error_outline, size: 48, color: Theme.of(context).colorScheme.error),
              const SizedBox(height: 12),
              Text(_error ?? 'Something went wrong.', textAlign: TextAlign.center),
              const SizedBox(height: 20),
              FilledButton(onPressed: _retry, child: const Text('Try Again')),
            ],
          ),
        );

      case _Stage.done:
        return Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.check_circle, size: 56, color: AppColors.success),
              const SizedBox(height: 12),
              const Text('Face registered!', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
              const SizedBox(height: 8),
              const Text(
                'You\'ll now verify your face automatically to punch in and out.',
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 20),
              FilledButton(
                onPressed: () => Navigator.of(context).pop(true),
                child: const Text('Done'),
              ),
            ],
          ),
        );
    }
  }
}
