import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';

class ReportScreen extends StatefulWidget {
  const ReportScreen({super.key});

  @override
  State<ReportScreen> createState() => _ReportScreenState();
}

class _ReportScreenState extends State<ReportScreen> {
  late int _year;
  late int _month;
  Map<String, dynamic>? _report;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _year = now.year;
    _month = now.month;
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ApiClient.get('/reports/employee', query: {'year': '$_year', 'month': '$_month'});
      if (mounted) setState(() => _report = res['report'] as Map<String, dynamic>);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not reach the server.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _changeMonth(int delta) {
    setState(() {
      _month += delta;
      if (_month > 12) {
        _month = 1;
        _year += 1;
      } else if (_month < 1) {
        _month = 12;
        _year -= 1;
      }
    });
    _load();
  }

  static const _monthNames = [
    '', 'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  String _fmtHours(num minutes) {
    final h = (minutes / 60).floor();
    final m = (minutes % 60).round();
    return '${h}h ${m}m';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Monthly Report')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                IconButton(onPressed: () => _changeMonth(-1), icon: const Icon(Icons.chevron_left)),
                Text('${_monthNames[_month]} $_year', style: Theme.of(context).textTheme.titleLarge),
                IconButton(onPressed: () => _changeMonth(1), icon: const Icon(Icons.chevron_right)),
              ],
            ),
          ),
          if (_loading) const Expanded(child: Center(child: CircularProgressIndicator())),
          if (!_loading && _error != null) Expanded(child: Center(child: Text(_error!))),
          if (!_loading && _report != null) Expanded(child: _buildReport(_report!)),
        ],
      ),
    );
  }

  Widget _buildReport(Map<String, dynamic> report) {
    final totals = report['totals'] as Map<String, dynamic>;
    final days = report['days'] as List<dynamic>;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            childAspectRatio: 2.4,
            crossAxisSpacing: 8,
            mainAxisSpacing: 8,
            children: [
              _StatTile(label: 'Payable days', value: '${totals['payableDays']}'),
              _StatTile(label: 'LOP days', value: '${totals['lopDays']}'),
              _StatTile(label: 'Present', value: '${totals['presentDays']}'),
              _StatTile(label: 'Half-days', value: '${totals['halfDays']}'),
              _StatTile(label: 'Paid leave', value: '${totals['paidLeaveDays']}'),
              _StatTile(label: 'Unpaid leave', value: '${totals['unpaidLeaveDays']}'),
              _StatTile(label: 'Absent', value: '${totals['absentDays']}'),
              _StatTile(label: 'Holidays', value: '${totals['holidayDays']}'),
              _StatTile(label: 'Week-offs', value: '${totals['weekOffDays']}'),
              _StatTile(label: 'Late', value: '${totals['lateMinutes']} min'),
              _StatTile(label: 'Overtime', value: _fmtHours(totals['overtimeMinutes'] as num)),
              _StatTile(label: 'Permission', value: '${totals['permissionMinutes']} min'),
            ],
          ),
          const SizedBox(height: 8),
          Text('Hours worked: ${_fmtHours(totals['creditedMinutes'] as num)} of ${_fmtHours(totals['requiredMinutes'] as num)} required'),
          const SizedBox(height: 24),
          Text('Day by day', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          ...days.map((d) => _DayRow(day: d as Map<String, dynamic>)),
        ],
      ),
    );
  }
}

class _StatTile extends StatelessWidget {
  final String label;
  final String value;
  const _StatTile({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(value, style: Theme.of(context).textTheme.titleMedium),
            Text(label, style: Theme.of(context).textTheme.bodySmall),
          ],
        ),
      ),
    );
  }
}

class _DayRow extends StatelessWidget {
  final Map<String, dynamic> day;
  const _DayRow({required this.day});

  Color _bucketColor(String bucket) {
    switch (bucket) {
      case 'present':
        return AppColors.success;
      case 'half-day':
        return Colors.orange;
      case 'paid-leave':
        return Colors.blue;
      case 'unpaid-leave':
      case 'absent':
        return Colors.red;
      case 'holiday':
      case 'week-off':
        return Colors.grey;
      default:
        return Colors.black26;
    }
  }

  @override
  Widget build(BuildContext context) {
    final bucket = day['bucket'] as String;
    if (bucket == 'future') return const SizedBox.shrink();

    return ListTile(
      dense: true,
      leading: CircleAvatar(radius: 6, backgroundColor: _bucketColor(bucket)),
      title: Text(day['date'] as String),
      subtitle: Text(bucket.replaceAll('-', ' ')),
      trailing: (day['creditedMinutes'] as num) > 0 ? Text('${((day['creditedMinutes'] as num) / 60).toStringAsFixed(1)}h') : null,
    );
  }
}
