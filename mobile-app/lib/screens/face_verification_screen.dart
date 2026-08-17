import 'package:flutter/material.dart';
import 'package:camera/camera.dart';
import '../services/api_client.dart';
import '../services/face_service.dart';
import '../widgets/face_capture_view.dart';

enum _Stage { capturing, verifying, error }

/// Result of a successful face verification, handed back to PunchScreen.
class FaceVerificationOutcome {
  final String faceToken;
  final double similarity;
  final String localPhotoPath; // for an on-screen preview, same file that was uploaded
  FaceVerificationOutcome({required this.faceToken, required this.similarity, required this.localPhotoPath});
}

/// One-shot face verification step for punch-in/out: captures a single
/// frame via the live face-detection camera, sends it to the backend (which
/// checks it against CompreFace and confirms it's actually THIS employee),
/// and returns the resulting faceToken for PunchScreen to submit alongside
/// the rest of the punch. Pops with null on cancel.
class FaceVerificationScreen extends StatefulWidget {
  const FaceVerificationScreen({super.key});

  @override
  State<FaceVerificationScreen> createState() => _FaceVerificationScreenState();
}

class _FaceVerificationScreenState extends State<FaceVerificationScreen> {
  _Stage _stage = _Stage.capturing;
  String? _error;
  int _captureAttempt = 0;

  Future<void> _onCaptured(List<XFile> photos) async {
    final photo = photos.first;
    setState(() => _stage = _Stage.verifying);
    try {
      final result = await FaceService.verify(photo.path);
      if (!mounted) return;
      Navigator.of(context).pop(
        FaceVerificationOutcome(faceToken: result.faceToken, similarity: result.similarity, localPhotoPath: photo.path),
      );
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
      appBar: AppBar(title: const Text('Verify Your Face')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: _buildBody(),
      ),
    );
  }

  Widget _buildBody() {
    switch (_stage) {
      case _Stage.capturing:
        return FaceCaptureView(
          key: ValueKey(_captureAttempt),
          shotsNeeded: 1,
          onCaptured: _onCaptured,
          onCancel: () => Navigator.of(context).pop(),
        );

      case _Stage.verifying:
        return const Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircularProgressIndicator(),
              SizedBox(height: 16),
              Text('Verifying your identity...'),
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
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
                  const SizedBox(width: 12),
                  FilledButton(onPressed: _retry, child: const Text('Try Again')),
                ],
              ),
            ],
          ),
        );
    }
  }
}
