import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import '../config/api_config.dart';
import 'session_service.dart';

// image_picker's camera capture always produces JPEG on both Android and
// iOS; PNG/WEBP are only reachable if a future gallery-picker path is added.
// http.MultipartFile.fromPath doesn't infer Content-Type from the file
// extension on its own -- left unset, it defaults to application/octet-stream,
// which the backend's image-signature upload middleware rejects outright.
MediaType _imageContentType(String path) {
  final lower = path.toLowerCase();
  if (lower.endsWith('.png')) return MediaType('image', 'png');
  if (lower.endsWith('.webp')) return MediaType('image', 'webp');
  return MediaType('image', 'jpeg');
}

class ApiException implements Exception {
  final int statusCode;
  final String message;
  ApiException(this.statusCode, this.message);

  @override
  String toString() => message;
}

/// Thin wrapper around http.Client: attaches the bearer token, decodes JSON,
/// and turns a non-2xx response into an ApiException carrying the backend's
/// own error message (see errorHandler.js on the server) instead of a raw
/// status code, so screens can just show e.toString() to the user.
class ApiClient {
  static Future<Map<String, String>> _authHeaders() async {
    final token = await SessionService.getToken();
    return {
      if (token != null) 'Authorization': 'Bearer $token',
    };
  }

  static Map<String, dynamic> _decode(http.Response response) {
    Map<String, dynamic> body;
    try {
      body = response.body.isEmpty ? {} : jsonDecode(response.body) as Map<String, dynamic>;
    } catch (_) {
      body = {};
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, body['message'] as String? ?? 'Request failed (${response.statusCode})');
    }
    return body;
  }

  static Future<Map<String, dynamic>> get(String path, {Map<String, String>? query}) async {
    final uri = Uri.parse('$apiBaseUrl$path').replace(queryParameters: query);
    final response = await http.get(uri, headers: await _authHeaders());
    return _decode(response);
  }

  static Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body, {bool auth = true}) async {
    final uri = Uri.parse('$apiBaseUrl$path');
    final headers = {
      'Content-Type': 'application/json',
      if (auth) ...await _authHeaders(),
    };
    final response = await http.post(uri, headers: headers, body: jsonEncode(body));
    return _decode(response);
  }

  /// Multipart POST for endpoints that accept photos: [fields] are plain
  /// text form fields, [files] maps a form field name (e.g. "selfie") to a
  /// local file path.
  static Future<Map<String, dynamic>> postMultipart(
    String path, {
    required Map<String, String> fields,
    required Map<String, String> files,
  }) async {
    final uri = Uri.parse('$apiBaseUrl$path');
    final request = http.MultipartRequest('POST', uri);
    request.headers.addAll(await _authHeaders());
    request.fields.addAll(fields);
    for (final entry in files.entries) {
      request.files.add(await http.MultipartFile.fromPath(
        entry.key,
        entry.value,
        contentType: _imageContentType(entry.value),
      ));
    }
    final streamed = await request.send();
    final response = await http.Response.fromStream(streamed);
    return _decode(response);
  }

  /// Like [postMultipart], but for endpoints that accept several files
  /// under one repeated field name (face registration's 3 "photos", all
  /// under a single field) -- postMultipart's `Map<String,String>` can only
  /// ever hold one path per field name, which doesn't fit that shape.
  static Future<Map<String, dynamic>> postMultipartFileList(
    String path, {
    required Map<String, String> fields,
    required String fileFieldName,
    required List<String> filePaths,
  }) async {
    final uri = Uri.parse('$apiBaseUrl$path');
    final request = http.MultipartRequest('POST', uri);
    request.headers.addAll(await _authHeaders());
    request.fields.addAll(fields);
    for (final filePath in filePaths) {
      request.files.add(await http.MultipartFile.fromPath(
        fileFieldName,
        filePath,
        contentType: _imageContentType(filePath),
      ));
    }
    final streamed = await request.send();
    final response = await http.Response.fromStream(streamed);
    return _decode(response);
  }
}
