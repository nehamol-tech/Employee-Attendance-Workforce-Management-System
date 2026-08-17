import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show PlatformException;
import 'package:image_picker/image_picker.dart';
import '../services/api_client.dart';
import '../services/location_service.dart';
import '../theme/app_colors.dart';

class FuelScreen extends StatefulWidget {
  const FuelScreen({super.key});

  @override
  State<FuelScreen> createState() => _FuelScreenState();
}

class _FuelScreenState extends State<FuelScreen> {
  final _picker = ImagePicker();

  final _odometerController = TextEditingController();
  final _litresController = TextEditingController();
  final _rateController = TextEditingController();
  final _amountController = TextEditingController();
  final _billNumberController = TextEditingController();

  bool _odometerFromPhoto = true;
  XFile? _odometerPhoto;
  XFile? _billPhoto;
  bool _amountEditedManually = false;

  bool _submitting = false;
  String? _error;
  bool _loadingHistory = true;
  List<dynamic> _entries = [];

  @override
  void initState() {
    super.initState();
    _litresController.addListener(_recalculateAmount);
    _rateController.addListener(_recalculateAmount);
    _loadHistory();
  }

  @override
  void dispose() {
    _odometerController.dispose();
    _litresController.dispose();
    _rateController.dispose();
    _amountController.dispose();
    _billNumberController.dispose();
    super.dispose();
  }

  void _recalculateAmount() {
    if (_amountEditedManually) return;
    final litres = double.tryParse(_litresController.text);
    final rate = double.tryParse(_rateController.text);
    if (litres != null && rate != null) {
      _amountController.text = (litres * rate).toStringAsFixed(2);
    }
  }

  Future<void> _loadHistory() async {
    setState(() => _loadingHistory = true);
    try {
      final res = await ApiClient.get('/fuel');
      if (mounted) setState(() => _entries = res['fuelEntries'] as List<dynamic>);
    } catch (_) {
      // Non-fatal.
    } finally {
      if (mounted) setState(() => _loadingHistory = false);
    }
  }

  Future<void> _takeOdometerPhoto() async {
    final file = await _pickFromCamera();
    if (file != null && mounted) setState(() => _odometerPhoto = file);
  }

  Future<void> _takeBillPhoto() async {
    final file = await _pickFromCamera();
    if (file != null && mounted) setState(() => _billPhoto = file);
  }

  // image_picker throws rather than returning null when the camera
  // permission is denied (PlatformException(code: 'camera_access_denied')
  // on Android) -- without this, tapping the button would silently do
  // nothing, with no feedback that anything went wrong.
  Future<XFile?> _pickFromCamera() async {
    try {
      return await _picker.pickImage(source: ImageSource.camera, preferredCameraDevice: CameraDevice.rear, imageQuality: 85);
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

  bool get _canSubmit {
    if (_odometerController.text.trim().isEmpty) return false;
    if (_odometerFromPhoto && _odometerPhoto == null) return false;
    if (_litresController.text.trim().isEmpty) return false;
    if (_rateController.text.trim().isEmpty) return false;
    if (_amountController.text.trim().isEmpty) return false;
    return true;
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      // Best-effort: GPS isn't required to log fuel (unlike punch-in/out,
      // where it's mandatory), so a location failure here shouldn't block
      // saving the entry -- it just gets saved without coordinates.
      String? lat;
      String? lng;
      try {
        final position = await LocationService.getCurrentPosition();
        lat = position.latitude.toString();
        lng = position.longitude.toString();
      } catch (_) {
        // Ignored -- see comment above.
      }

      final fields = {
        'odometerReading': _odometerController.text.trim(),
        'odometerSource': _odometerFromPhoto ? 'photo' : 'manual',
        'litres': _litresController.text.trim(),
        'ratePerLitre': _rateController.text.trim(),
        'amount': _amountController.text.trim(),
        if (_billNumberController.text.trim().isNotEmpty) 'billNumber': _billNumberController.text.trim(),
        'lat': ?lat,
        'lng': ?lng,
      };
      final files = {
        if (_odometerFromPhoto && _odometerPhoto != null) 'odometerPhoto': _odometerPhoto!.path,
        if (_billPhoto != null) 'billPhoto': _billPhoto!.path,
      };

      await ApiClient.postMultipart('/fuel', fields: fields, files: files);

      _odometerController.clear();
      _litresController.clear();
      _rateController.clear();
      _amountController.clear();
      _billNumberController.clear();
      if (!mounted) return;
      setState(() {
        _odometerPhoto = null;
        _billPhoto = null;
        _amountEditedManually = false;
      });
      await _loadHistory();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Fuel entry saved')));
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not reach the server.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Fuel Entry')),
      body: RefreshIndicator(
        onRefresh: _loadHistory,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextField(
                      controller: _odometerController,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(labelText: 'Odometer reading (km)'),
                      onChanged: (_) => setState(() {}),
                    ),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Attach odometer photo'),
                      value: _odometerFromPhoto,
                      onChanged: (v) => setState(() => _odometerFromPhoto = v),
                    ),
                    if (_odometerFromPhoto) ...[
                      if (_odometerPhoto != null)
                        ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: Image.file(File(_odometerPhoto!.path), height: 140, fit: BoxFit.cover),
                        ),
                      const SizedBox(height: 8),
                      OutlinedButton.icon(
                        onPressed: _takeOdometerPhoto,
                        icon: const Icon(Icons.camera_alt),
                        label: Text(_odometerPhoto == null ? 'Take Odometer Photo' : 'Retake Photo'),
                      ),
                    ],
                    const Divider(height: 32),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _litresController,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            decoration: const InputDecoration(labelText: 'Litres'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: TextField(
                            controller: _rateController,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            decoration: const InputDecoration(labelText: 'Rate/litre (₹)'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _amountController,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(labelText: 'Amount (₹)', helperText: 'Auto-filled from litres x rate; edit if it printed differently on the bill'),
                      onChanged: (_) {
                        _amountEditedManually = true;
                        setState(() {});
                      },
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _billNumberController,
                      decoration: const InputDecoration(labelText: 'Bill number (optional)'),
                    ),
                    const SizedBox(height: 12),
                    if (_billPhoto != null)
                      ClipRRect(
                        borderRadius: BorderRadius.circular(8),
                        child: Image.file(File(_billPhoto!.path), height: 140, fit: BoxFit.cover),
                      ),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _takeBillPhoto,
                      icon: const Icon(Icons.receipt_long),
                      label: Text(_billPhoto == null ? 'Photo of Bill (optional)' : 'Retake Bill Photo'),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                    ],
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: (_canSubmit && !_submitting) ? _submit : null,
                      child: _submitting
                          ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                          : const Text('Save Fuel Entry'),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 24),
            Text('Recent entries', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            if (_loadingHistory) const Center(child: CircularProgressIndicator()),
            if (!_loadingHistory && _entries.isEmpty) const Text('No fuel entries yet.'),
            ..._entries.map((e) => _FuelTile(entry: e as Map<String, dynamic>)),
          ],
        ),
      ),
    );
  }
}

class _FuelTile extends StatelessWidget {
  final Map<String, dynamic> entry;
  const _FuelTile({required this.entry});

  @override
  Widget build(BuildContext context) {
    final exceptions = (entry['exceptions'] as List<dynamic>? ?? []);
    return Card(
      child: ListTile(
        title: Text('${entry['litres']} L @ ₹${entry['ratePerLitre']}/L -- ₹${entry['amount']}'),
        subtitle: Text('${entry['date']}  •  Odometer: ${entry['odometerReading']} km'),
        trailing: exceptions.isEmpty
            ? const Icon(Icons.check_circle, color: AppColors.success)
            : Tooltip(
                message: exceptions.map((e) => (e as Map<String, dynamic>)['message']).join('\n'),
                child: const Icon(Icons.warning_amber, color: Colors.orange),
              ),
      ),
    );
  }
}
