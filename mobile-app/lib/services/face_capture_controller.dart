import 'dart:async';
import 'dart:io' show Platform;
import 'dart:ui' show Size;
import 'package:camera/camera.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';

/// What the live camera preview currently sees, used to decide whether it's
/// a good moment to auto-capture. Deliberately conservative (too-small /
/// off-center both block capture) -- a shot taken from far away or at a
/// steep angle is exactly the kind of low-quality enrollment/verification
/// photo that makes CompreFace matching unreliable later.
enum FaceCaptureStatus { initializing, noFace, faceTooSmall, faceOffCenter, faceReady, capturing, error }

/// Wraps a front-facing [CameraController] and an ML Kit [FaceDetector]
/// together: streams live frames through the detector, classifies whether
/// there's currently a clear, centered, close-enough face, and can capture
/// a still photo on demand. All face *detection* happens on-device --
/// nothing here ever leaves the phone. The actual identity check (is this
/// face who they say they are) happens server-side against CompreFace; this
/// class only ever answers "is there a well-framed face right now".
class FaceCaptureController {
  CameraController? _cameraController;
  FaceDetector? _faceDetector;
  bool _isProcessingFrame = false;
  bool _isDisposed = false;

  final _statusController = StreamController<FaceCaptureStatus>.broadcast();
  Stream<FaceCaptureStatus> get statusStream => _statusController.stream;

  CameraController? get cameraController => _cameraController;
  bool get isInitialized => _cameraController?.value.isInitialized ?? false;

  Future<void> initialize() async {
    final cameras = await availableCameras();
    if (cameras.isEmpty) {
      throw CameraException('noCameraAvailable', 'No cameras found on this device.');
    }
    final frontCamera = cameras.firstWhere(
      (c) => c.lensDirection == CameraLensDirection.front,
      orElse: () => cameras.first,
    );

    _cameraController = CameraController(
      frontCamera,
      ResolutionPreset.medium,
      enableAudio: false,
      // NV21 (Android) / BGRA8888 (iOS) are the two formats ML Kit's Flutter
      // plugin actually supports converting into InputImage -- requesting
      // anything else here would silently break face detection.
      imageFormatGroup: Platform.isAndroid ? ImageFormatGroup.nv21 : ImageFormatGroup.bgra8888,
    );
    await _cameraController!.initialize();

    _faceDetector = FaceDetector(
      options: FaceDetectorOptions(
        performanceMode: FaceDetectorMode.fast,
        // Face must fill at least ~22% of the frame width -- close enough
        // that the captured still is actually usable for recognition, not
        // just "a face detected somewhere in a wide shot".
        minFaceSize: 0.22,
      ),
    );

    if (!_isDisposed) {
      await _cameraController!.startImageStream(_processFrame);
    }
  }

  Future<void> _processFrame(CameraImage image) async {
    // ML Kit processing is slower than the camera's frame rate -- skipping
    // frames that arrive while still processing the last one (rather than
    // queuing them) is what keeps the preview responsive instead of
    // backing up an ever-growing queue of stale frames.
    if (_isProcessingFrame || _isDisposed) return;
    _isProcessingFrame = true;
    try {
      final inputImage = _toInputImage(image);
      if (inputImage == null) return;
      final faces = await _faceDetector!.processImage(inputImage);
      if (!_isDisposed) _statusController.add(_classify(faces, image));
    } catch (_) {
      // A single malformed frame isn't fatal -- the next frame just tries again.
    } finally {
      _isProcessingFrame = false;
    }
  }

  FaceCaptureStatus _classify(List<Face> faces, CameraImage image) {
    if (faces.isEmpty) return FaceCaptureStatus.noFace;
    // If more than one face is in frame, track the largest -- almost always
    // the person holding the phone, not someone in the background.
    final face = faces.reduce(
      (a, b) => a.boundingBox.width * a.boundingBox.height > b.boundingBox.width * b.boundingBox.height ? a : b,
    );

    final faceWidthRatio = face.boundingBox.width / image.width;
    if (faceWidthRatio < 0.22) return FaceCaptureStatus.faceTooSmall;

    final centerX = face.boundingBox.left + face.boundingBox.width / 2;
    final frameCenterX = image.width / 2;
    if ((centerX - frameCenterX).abs() > image.width * 0.2) return FaceCaptureStatus.faceOffCenter;

    return FaceCaptureStatus.faceReady;
  }

  InputImage? _toInputImage(CameraImage image) {
    final camera = _cameraController!.description;
    final rotation = InputImageRotationValue.fromRawValue(camera.sensorOrientation) ?? InputImageRotation.rotation0deg;

    final format = InputImageFormatValue.fromRawValue(image.format.raw);
    if (format == null) return null;
    // Guards against a device/OS combo that ignored our requested
    // imageFormatGroup above -- better to skip the frame than feed ML Kit a
    // format it will misinterpret.
    if (Platform.isAndroid && format != InputImageFormat.nv21) return null;
    if (Platform.isIOS && format != InputImageFormat.bgra8888) return null;
    if (image.planes.isEmpty) return null;

    final plane = image.planes.first;
    return InputImage.fromBytes(
      bytes: plane.bytes,
      metadata: InputImageMetadata(
        size: Size(image.width.toDouble(), image.height.toDouble()),
        rotation: rotation,
        format: format,
        bytesPerRow: plane.bytesPerRow,
      ),
    );
  }

  /// Stops the live detection stream and takes one still photo -- the two
  /// can't run concurrently on most devices/plugin versions. Call
  /// [resumeStream] afterwards if more shots are still needed (registration
  /// takes 3; verification only needs this once).
  Future<XFile> capturePhoto() async {
    final controller = _cameraController;
    if (controller == null || !controller.value.isInitialized) {
      throw CameraException('notInitialized', 'Camera is not ready yet.');
    }
    if (controller.value.isStreamingImages) {
      await controller.stopImageStream();
    }
    return controller.takePicture();
  }

  Future<void> resumeStream() async {
    final controller = _cameraController;
    if (controller != null && controller.value.isInitialized && !controller.value.isStreamingImages && !_isDisposed) {
      await controller.startImageStream(_processFrame);
    }
  }

  Future<void> dispose() async {
    _isDisposed = true;
    await _faceDetector?.close();
    await _cameraController?.dispose();
    await _statusController.close();
  }
}
