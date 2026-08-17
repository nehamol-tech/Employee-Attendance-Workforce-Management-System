import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';

class LeaveScreen extends StatefulWidget {
  const LeaveScreen({super.key});

  @override
  State<LeaveScreen> createState() => _LeaveScreenState();
}

class _LeaveScreenState extends State<LeaveScreen> {
  String _type = 'leave';
  String _leaveCategory = 'paid';
  DateTime? _fromDate;
  DateTime? _toDate;
  DateTime? _permissionDate;
  TimeOfDay? _fromTime;
  TimeOfDay? _toTime;
  final _reasonController = TextEditingController();

  bool _submitting = false;
  bool _loadingList = true;
  String? _error;
  List<dynamic> _requests = [];

  @override
  void initState() {
    super.initState();
    _loadRequests();
  }

  @override
  void dispose() {
    _reasonController.dispose();
    super.dispose();
  }

  Future<void> _loadRequests() async {
    setState(() => _loadingList = true);
    try {
      final res = await ApiClient.get('/leave');
      if (mounted) setState(() => _requests = res['leaves'] as List<dynamic>);
    } catch (_) {
      // Non-fatal -- the form above still works even if history fails to load.
    } finally {
      if (mounted) setState(() => _loadingList = false);
    }
  }

  String _fmt(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  String _fmtTime(TimeOfDay t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

  bool get _canSubmit {
    if (_reasonController.text.trim().isEmpty) return false;
    if (_type == 'leave') return _fromDate != null && _toDate != null;
    return _permissionDate != null && _fromTime != null && _toTime != null;
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final body = <String, dynamic>{'type': _type, 'reason': _reasonController.text.trim()};
      if (_type == 'leave') {
        body['leaveCategory'] = _leaveCategory;
        body['fromDate'] = _fmt(_fromDate!);
        body['toDate'] = _fmt(_toDate!);
      } else {
        body['date'] = _fmt(_permissionDate!);
        body['fromTime'] = _fmtTime(_fromTime!);
        body['toTime'] = _fmtTime(_toTime!);
      }

      await ApiClient.post('/leave', body);
      _reasonController.clear();
      if (!mounted) return;
      setState(() {
        _fromDate = null;
        _toDate = null;
        _permissionDate = null;
        _fromTime = null;
        _toTime = null;
      });
      await _loadRequests();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Request submitted for approval')));
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not reach the server.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _pickDate(void Function(DateTime) onPicked) async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: now,
      firstDate: now.subtract(const Duration(days: 30)),
      lastDate: now.add(const Duration(days: 90)),
    );
    if (picked != null) onPicked(picked);
  }

  Future<void> _pickTime(void Function(TimeOfDay) onPicked) async {
    final picked = await showTimePicker(context: context, initialTime: TimeOfDay.now());
    if (picked != null) onPicked(picked);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Leave & Permission')),
      body: RefreshIndicator(
        onRefresh: _loadRequests,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    SegmentedButton<String>(
                      segments: const [
                        ButtonSegment(value: 'leave', label: Text('Leave')),
                        ButtonSegment(value: 'permission', label: Text('Permission')),
                      ],
                      selected: {_type},
                      onSelectionChanged: (s) => setState(() => _type = s.first),
                    ),
                    const SizedBox(height: 16),
                    if (_type == 'leave') ..._buildLeaveFields() else ..._buildPermissionFields(),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _reasonController,
                      decoration: const InputDecoration(labelText: 'Reason'),
                      maxLines: 2,
                      onChanged: (_) => setState(() {}),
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
                          : const Text('Submit request'),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 24),
            Text('My requests', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            if (_loadingList) const Center(child: CircularProgressIndicator()),
            if (!_loadingList && _requests.isEmpty) const Text('No requests yet.'),
            ..._requests.map((r) => _RequestTile(request: r as Map<String, dynamic>)),
          ],
        ),
      ),
    );
  }

  List<Widget> _buildLeaveFields() {
    return [
      DropdownButtonFormField<String>(
        initialValue: _leaveCategory,
        decoration: const InputDecoration(labelText: 'Category'),
        items: const [
          DropdownMenuItem(value: 'paid', child: Text('Paid')),
          DropdownMenuItem(value: 'casual', child: Text('Casual')),
          DropdownMenuItem(value: 'sick', child: Text('Sick')),
          DropdownMenuItem(value: 'unpaid', child: Text('Unpaid')),
        ],
        onChanged: (v) => setState(() => _leaveCategory = v!),
      ),
      const SizedBox(height: 12),
      Row(
        children: [
          Expanded(
            child: OutlinedButton(
              onPressed: () => _pickDate((d) => setState(() => _fromDate = d)),
              child: Text(_fromDate == null ? 'From date' : _fmt(_fromDate!)),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: OutlinedButton(
              onPressed: () => _pickDate((d) => setState(() => _toDate = d)),
              child: Text(_toDate == null ? 'To date' : _fmt(_toDate!)),
            ),
          ),
        ],
      ),
    ];
  }

  List<Widget> _buildPermissionFields() {
    return [
      OutlinedButton(
        onPressed: () => _pickDate((d) => setState(() => _permissionDate = d)),
        child: Text(_permissionDate == null ? 'Date' : _fmt(_permissionDate!)),
      ),
      const SizedBox(height: 12),
      Row(
        children: [
          Expanded(
            child: OutlinedButton(
              onPressed: () => _pickTime((t) => setState(() => _fromTime = t)),
              child: Text(_fromTime == null ? 'From time' : _fmtTime(_fromTime!)),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: OutlinedButton(
              onPressed: () => _pickTime((t) => setState(() => _toTime = t)),
              child: Text(_toTime == null ? 'To time' : _fmtTime(_toTime!)),
            ),
          ),
        ],
      ),
    ];
  }
}

class _RequestTile extends StatelessWidget {
  final Map<String, dynamic> request;
  const _RequestTile({required this.request});

  Color _statusColor(BuildContext context, String status) {
    switch (status) {
      case 'approved':
        return AppColors.success;
      case 'rejected':
        return Theme.of(context).colorScheme.error;
      default:
        return Colors.orange;
    }
  }

  @override
  Widget build(BuildContext context) {
    final type = request['type'] as String;
    final status = request['status'] as String;
    final subtitle = type == 'leave'
        ? '${request['fromDate']} to ${request['toDate']} (${request['leaveCategory']})'
        : '${request['date']} ${request['fromTime']}-${request['toTime']}';

    return Card(
      child: ListTile(
        title: Text(type == 'leave' ? 'Leave' : 'Permission'),
        subtitle: Text('$subtitle\n${request['reason']}'),
        isThreeLine: true,
        trailing: Chip(
          label: Text(status, style: const TextStyle(color: Colors.white)),
          backgroundColor: _statusColor(context, status),
        ),
      ),
    );
  }
}
