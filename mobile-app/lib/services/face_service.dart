import 'api_client.dart';

class FaceRegistrationResult {
  final List<String> photos;
  FaceRegistrationResult(this.photos);
}

class FaceVerificationResult {
  final String faceToken;
  final double similarity;
  final String photoUrl;
  FaceVerificationResult({required this.faceToken, required this.similarity, required this.photoUrl});
}

/// Thin client for the face-recognition endpoints (see backend
/// controllers/faceController.js). Retries only on transient network
/// failures -- a clean rejection from the server (no face found, face not
/// recognized, etc. -- see ApiException) is a real, final answer the
/// employee needs to act on by retaking the photo, never something to
/// silently retry behind their back.
class FaceService {
  static const _maxNetworkRetries = 2;

  static Future<T> _withNetworkRetry<T>(Future<T> Function() attempt) async {
    for (var i = 0; ; i++) {
      try {
        return await attempt();
      } on ApiException {
        rethrow; // a real server response -- never retry
      } catch (_) {
        if (i >= _maxNetworkRetries) rethrow;
        await Future.delayed(Duration(milliseconds: 500 * (i + 1)));
      }
    }
  }

  /// Uploads exactly 3 enrollment photos. Throws ApiException with a
  /// user-facing message (e.g. "no face found in one of your photos") on a
  /// clean rejection from the server.
  static Future<FaceRegistrationResult> register(List<String> photoPaths) {
    return _withNetworkRetry(() async {
      final body = await ApiClient.postMultipartFileList(
        '/face/register',
        fields: const {},
        fileFieldName: 'photos',
        filePaths: photoPaths,
      );
      return FaceRegistrationResult(List<String>.from(body['photos'] as List? ?? const []));
    });
  }

  /// Uploads one live-captured frame for verification. On success, returns
  /// the short-lived faceToken to attach to the actual punch-in/out call.
  static Future<FaceVerificationResult> verify(String photoPath) {
    return _withNetworkRetry(() async {
      final body = await ApiClient.postMultipart('/face/verify', fields: const {}, files: {'photo': photoPath});
      return FaceVerificationResult(
        faceToken: body['faceToken'] as String,
        similarity: (body['similarity'] as num).toDouble(),
        photoUrl: body['photoUrl'] as String,
      );
    });
  }
}
