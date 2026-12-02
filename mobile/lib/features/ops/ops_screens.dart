import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path/path.dart' as p;

import '../../core/l10n/app_localizations.dart';
import '../../core/widgets/app_widgets.dart';
import '../auth/auth_controller.dart';
import '../more/online_kit.dart';

/// Construction (daily site reports with camera photos, change orders), investment portfolio and
/// association management on the phone. Online screens: the server applies permissions and licences.

// ═════════════ Construction ═════════════

class ConstructionScreen extends ConsumerStatefulWidget {
  const ConstructionScreen({super.key});
  @override
  ConsumerState<ConstructionScreen> createState() => _ConstructionState();
}

class _ConstructionState extends ConsumerState<ConstructionScreen> {
  String? _projectId;
  int _v = 0;

  Future<void> _newReport() async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: l.t('ops.con.newReport'), fields: [
      FormFieldSpec('workDone', l.t('ops.con.workDone'), kind: FieldKind.multiline, required: true),
      FormFieldSpec('labourCount', l.t('ops.con.labourCount'), kind: FieldKind.number),
      FormFieldSpec('weather', l.t('ops.con.weather'), kind: FieldKind.select, initial: 'CLEAR', options: {for (final w in const ['CLEAR', 'CLOUDY', 'RAIN', 'STORM', 'HEAT', 'COLD', 'DUST']) w: l.t('ops.weather.$w')}),
      FormFieldSpec('progressPct', l.t('ops.con.progress'), kind: FieldKind.number),
      FormFieldSpec('safetyIncidents', l.t('ops.con.safetyIncidents'), kind: FieldKind.number),
      FormFieldSpec('issues', l.t('ops.con.issues'), kind: FieldKind.multiline),
    ]);
    if (f == null || !mounted) return;
    final body = {
      'projectId': _projectId,
      'date': DateTime.now().toUtc().toIso8601String().substring(0, 10),
      'workDone': f['workDone'],
      if (f['labourCount'] != null) 'labourCount': (f['labourCount'] as num).toInt(),
      if (f['weather'] != null) 'weather': f['weather'],
      if (f['progressPct'] != null) 'progressPct': f['progressPct'],
      if (f['safetyIncidents'] != null) 'safetyIncidents': (f['safetyIncidents'] as num).toInt(),
      if (f['issues'] != null) 'issues': f['issues'],
    };
    if (await runAction(context, () => apiOf(ref).post<Object?>('/site-reports', body))) setState(() => _v++);
  }

  /// Camera or gallery → compressed JPEGs → POST /site-reports/:id/photos.
  Future<void> _addPhotos(String reportId, {required bool camera}) async {
    final picker = ImagePicker();
    final files = camera ? [await picker.pickImage(source: ImageSource.camera)].whereType<XFile>().toList() : await picker.pickMultiImage();
    if (files.isEmpty || !mounted) return;
    final parts = <MultipartFile>[];
    for (final x in files) {
      final bytes = await FlutterImageCompress.compressWithFile(x.path, minWidth: 2048, minHeight: 2048, quality: 80, format: CompressFormat.jpeg);
      parts.add(MultipartFile.fromBytes(bytes ?? await File(x.path).readAsBytes(), filename: '${p.basenameWithoutExtension(x.path)}.jpg', contentType: DioMediaType('image', 'jpeg')));
    }
    if (!mounted) return;
    if (await runAction(context, () => apiOf(ref).upload<Object?>('/site-reports/$reportId/photos', FormData.fromMap({'files': parts})), done: context.l10n.t('ops.con.photosAdded'))) setState(() => _v++);
  }

  Future<void> _newChangeOrder() async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: l.t('ops.con.newCo'), fields: [
      FormFieldSpec('title', l.t('ops.task.titleField'), required: true),
      FormFieldSpec('costImpact', l.t('ops.con.costImpact'), kind: FieldKind.number, required: true),
      FormFieldSpec('timeImpactDays', l.t('ops.con.timeImpact'), kind: FieldKind.number, required: true),
      FormFieldSpec('reason', l.t('ops.con.reason'), kind: FieldKind.multiline),
    ]);
    if (f == null || !mounted) return;
    final body = {'projectId': _projectId, 'title': f['title'], 'costImpact': f['costImpact'], 'timeImpactDays': (f['timeImpactDays'] as num).toInt(), if (f['reason'] != null) 'reason': f['reason']};
    if (await runAction(context, () => apiOf(ref).post<Object?>('/change-orders', body))) setState(() => _v++);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final manage = ref.watch(authProvider).can('construction:manage');
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(title: Text(l.t('ops.con.title')), bottom: TabBar(tabs: [Tab(text: l.t('ops.con.reports')), Tab(text: l.t('ops.con.changes'))])),
        floatingActionButton: manage && _projectId != null
            ? Builder(builder: (ctx) => FloatingActionButton(onPressed: () => DefaultTabController.of(ctx).index == 0 ? _newReport() : _newChangeOrder(), child: const Icon(Icons.add)))
            : null,
        body: OnlineView<List<Json>>(
          key: ValueKey('projects$_v'),
          load: () async => listOf(await apiOf(ref).get<List<dynamic>>('/projects', query: {'limit': 100})),
          builder: (context, projects, _) {
            if (projects.isEmpty) return ListView(children: [AppEmptyState(title: l.t('ops.con.noProjects'), icon: Icons.apartment_rounded)]);
            _projectId ??= str(projects.first['_id']);
            final picker = Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: DropdownButtonFormField<String>(
                initialValue: _projectId,
                items: [for (final pr in projects) DropdownMenuItem(value: str(pr['_id']), child: Text(str(pr['name'])))],
                onChanged: (v) => setState(() => _projectId = v),
              ),
            );
            return TabBarView(children: [
              Column(children: [picker, Expanded(child: _reports(manage))]),
              Column(children: [picker, Expanded(child: _changes(manage))]),
            ]);
          },
        ),
      ),
    );
  }

  Widget _reports(bool manage) {
    final l = context.l10n;
    return OnlineView<List<Json>>(
      key: ValueKey('reports$_projectId$_v'),
      load: () async => listOf(await apiOf(ref).get<List<dynamic>>('/site-reports', query: {'projectId': _projectId, 'limit': 30})),
      builder: (context, rows, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
        if (rows.isEmpty) AppEmptyState(title: l.t('ops.con.noReports'), icon: Icons.engineering_rounded),
        for (final r in rows)
          Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(day(context, r['date']), style: const TextStyle(fontWeight: FontWeight.w700))),
                  Text('${l.t('ops.weather.${str(r['weather'])}')} · ${l.t('ops.con.labour', {'n': r['labourCount']})}', style: Theme.of(context).textTheme.bodySmall),
                ]),
                const SizedBox(height: 4),
                Text(str(r['workDone'])),
                if (str(r['issues']).isNotEmpty) Text('${l.t('ops.con.issues')}: ${str(r['issues'])}', style: const TextStyle(color: Color(0xFFD97706))),
                if ((r['photoUrls'] as List?)?.isNotEmpty == true)
                  SizedBox(
                    height: 72,
                    child: ListView(scrollDirection: Axis.horizontal, children: [
                      for (final u in ((r['photoUrls'] as List?) ?? const []))
                        Padding(padding: const EdgeInsets.only(top: 6, right: 6), child: ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.network('$u', width: 72, height: 66, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox(width: 72, child: Icon(Icons.broken_image_outlined))))),
                    ]),
                  ),
                if (manage)
                  Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                    TextButton.icon(onPressed: () => _addPhotos(str(r['_id']), camera: true), icon: const Icon(Icons.photo_camera_outlined), label: Text(l.t('ops.con.camera'))),
                    TextButton.icon(onPressed: () => _addPhotos(str(r['_id']), camera: false), icon: const Icon(Icons.photo_library_outlined), label: Text(l.t('ops.con.gallery'))),
                  ]),
              ]),
            ),
          ),
      ]),
    );
  }

  Widget _changes(bool manage) {
    final l = context.l10n;
    return OnlineView<List<Json>>(
      key: ValueKey('co$_projectId$_v'),
      load: () async => listOf(await apiOf(ref).get<List<dynamic>>('/change-orders', query: {'projectId': _projectId})),
      builder: (context, rows, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
        if (rows.isEmpty) AppEmptyState(title: l.t('ops.con.noCo'), icon: Icons.change_circle_outlined),
        for (final c in rows)
          Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              title: Text('${str(c['changeNo'])} · ${str(c['title'])}'),
              subtitle: Text('${money(context, c['costImpact'])} · ${c['timeImpactDays']}d · ${l.t('ops.coStatus.${str(c['status'])}')}'),
              trailing: manage && (c['status'] == 'DRAFT' || c['status'] == 'REJECTED')
                  ? TextButton(
                      onPressed: () async {
                        if (await runAction(context, () => apiOf(ref).post<Object?>('/change-orders/${c['_id']}/submit'), done: l.t('ops.approval.sent'))) setState(() => _v++);
                      },
                      child: Text(l.t('ops.con.submit')),
                    )
                  : null,
            ),
          ),
      ]),
    );
  }
}

// ═════════════ Portfolio ═════════════

class PortfolioScreen extends ConsumerStatefulWidget {
  const PortfolioScreen({super.key});
  @override
  ConsumerState<PortfolioScreen> createState() => _PortfolioState();
}

class _PortfolioState extends ConsumerState<PortfolioScreen> {
  int _v = 0;

  Future<void> _addEntry(Json h) async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: str(h['name']), fields: [
      FormFieldSpec('type', l.t('ops.amount'), kind: FieldKind.select, initial: 'INCOME', options: {'INCOME': l.t('ops.pf.income'), 'EXPENSE': l.t('ops.pf.expense')}),
      FormFieldSpec('category', l.t('ops.pf.category'), required: true),
      FormFieldSpec('amount', l.t('ops.amount'), kind: FieldKind.number, required: true),
    ]);
    if (f == null || !mounted) return;
    final body = {...f, 'date': DateTime.now().toUtc().toIso8601String()};
    if (await runAction(context, () => apiOf(ref).post<Object?>('/portfolio/${h['_id']}/entries', body))) setState(() => _v++);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final manage = ref.watch(authProvider).can('portfolio:manage');
    return Scaffold(
      appBar: AppBar(title: Text(l.t('ops.pf.title'))),
      body: OnlineView<Json>(
        key: ValueKey(_v),
        load: () async => mapOf(await apiOf(ref).get<Map<String, dynamic>>('/portfolio')),
        builder: (context, d, _) {
          final totals = mapOf(d['totals']);
          final items = listOf(d['items']);
          return ListView(padding: const EdgeInsets.all(16), children: [
            StatCard(rows: [
              (l.t('ops.pf.invested'), money(context, totals['totalInvested'])),
              (l.t('ops.pf.value'), money(context, totals['currentValue'])),
              (l.t('ops.pf.noi'), money(context, totals['netOperatingIncome'])),
              (l.t('ops.pf.gain'), money(context, totals['capitalGain'])),
            ]),
            Text(str(mapOf(d['formulas'])['disclaimer']), style: Theme.of(context).textTheme.bodySmall),
            const SizedBox(height: 12),
            if (items.isEmpty) AppEmptyState(title: l.t('ops.pf.empty'), icon: Icons.pie_chart_outline),
            for (final h in items)
              StatCard(
                title: str(h['name']),
                trailing: manage ? IconButton(tooltip: l.t('common.add'), icon: const Icon(Icons.add_circle_outline), onPressed: () => _addEntry(h)) : null,
                rows: [
                  (l.t('ops.pf.invested'), money(context, mapOf(mapOf(h['figures'])['yourShare'])['totalInvested'])),
                  (l.t('ops.pf.value'), money(context, mapOf(mapOf(h['figures'])['yourShare'])['currentValue'])),
                  (l.t('ops.pf.yield'), mapOf(h['figures'])['cashYieldPct'] == null ? '—' : '${mapOf(h['figures'])['cashYieldPct']}%'),
                  (l.t('ops.pf.total'), mapOf(h['figures'])['totalReturnPct'] == null ? '—' : '${mapOf(h['figures'])['totalReturnPct']}%'),
                ],
              ),
          ]);
        },
      ),
    );
  }
}

// ═════════════ Association ═════════════

class AssociationScreen extends ConsumerStatefulWidget {
  const AssociationScreen({super.key});
  @override
  ConsumerState<AssociationScreen> createState() => _AssociationState();
}

class _AssociationState extends ConsumerState<AssociationScreen> {
  int _v = 0;
  String _status = '';

  ChipTone _tone(String s) => switch (s) { 'ACTIVE' => ChipTone.green, 'APPLIED' => ChipTone.amber, 'LAPSED' => ChipTone.grey, _ => ChipTone.red };

  Future<void> _open(Json m) async {
    await openPage<void>(context, _MemberScreen(id: str(m['_id']), manage: ref.read(authProvider).can('association:manage')));
    if (mounted) setState(() => _v++);
  }

  Future<void> _newComplaint() async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: l.t('ops.as.newComplaint'), fields: [
      FormFieldSpec('complainantName', l.t('ops.as.complainant'), required: true),
      FormFieldSpec('againstName', l.t('ops.as.against')),
      FormFieldSpec('subject', l.t('ops.as.subject'), required: true),
      FormFieldSpec('description', l.t('ops.description'), kind: FieldKind.multiline, required: true),
    ]);
    if (f == null || !mounted) return;
    if (await runAction(context, () => apiOf(ref).post<Object?>('/association/complaints', f))) setState(() => _v++);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final manage = ref.watch(authProvider).can('association:manage');
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(title: Text(l.t('ops.as.title')), bottom: TabBar(tabs: [Tab(text: l.t('ops.as.members')), Tab(text: l.t('ops.as.eventsTab')), Tab(text: l.t('ops.as.complaints'))])),
        floatingActionButton: manage ? FloatingActionButton(onPressed: _newComplaint, tooltip: l.t('ops.as.newComplaint'), child: const Icon(Icons.report_outlined)) : null,
        body: TabBarView(children: [
          Column(children: [
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: Row(children: [
                for (final s in const ['', 'APPLIED', 'ACTIVE', 'LAPSED', 'SUSPENDED'])
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(label: Text(s.isEmpty ? l.t('ops.as.allStatuses') : l.t('ops.asStatus.$s')), selected: _status == s, onSelected: (_) => setState(() => _status = s)),
                  ),
              ]),
            ),
            Expanded(
              child: OnlineView<List<Json>>(
                key: ValueKey('m$_status$_v'),
                load: () async => listOf(await apiOf(ref).get<List<dynamic>>('/association/members', query: {'limit': 100, if (_status.isNotEmpty) 'status': _status})),
                builder: (context, rows, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
                  if (rows.isEmpty) AppEmptyState(title: l.t('ops.as.empty'), icon: Icons.groups_outlined),
                  for (final m in rows)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text('${m['memberNo'] != null ? '${m['memberNo']} · ' : ''}${str(m['name'])}'),
                      subtitle: Text([str(m['firmName']), str(m['city'])].where((x) => x.isNotEmpty).join(' · ')),
                      trailing: AppChip(l.t('ops.asStatus.${str(m['status'])}'), tone: _tone(str(m['status']))),
                      onTap: () => _open(m),
                    ),
                ]),
              ),
            ),
          ]),
          OnlineView<List<Json>>(
            key: ValueKey('e$_v'),
            load: () async => listOf(await apiOf(ref).get<List<dynamic>>('/association/events')),
            builder: (context, rows, _) => ListView(padding: const EdgeInsets.all(16), children: [
              if (rows.isEmpty) AppEmptyState(title: l.t('ops.as.noEvents'), icon: Icons.event_outlined),
              for (final e in rows)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.event_rounded),
                  title: Text(str(e['title'])),
                  subtitle: Text('${day(context, e['startsAt'])} · ${str(e['venue'])} · ${l.t('ops.as.registered', {'n': ((e['registrations'] as List?) ?? const []).length, 'cap': e['capacity'] ?? '∞'})}'),
                ),
            ]),
          ),
          OnlineView<List<Json>>(
            key: ValueKey('c$_v'),
            load: () async => listOf(await apiOf(ref).get<List<dynamic>>('/association/complaints')),
            builder: (context, rows, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 96), children: [
              if (rows.isEmpty) AppEmptyState(title: l.t('ops.as.noComplaints'), icon: Icons.report_gmailerrorred_outlined),
              for (final c in rows)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('${str(c['complaintNo'])} · ${str(c['subject'])}'),
                  subtitle: Text('${str(c['complainantName'])}${str(c['againstName']).isNotEmpty ? ' → ${str(c['againstName'])}' : ''}'),
                  trailing: AppChip(l.t('ops.complaint.${str(c['status'])}')),
                ),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _MemberScreen extends ConsumerStatefulWidget {
  const _MemberScreen({required this.id, required this.manage});
  final String id;
  final bool manage;
  @override
  ConsumerState<_MemberScreen> createState() => _MemberState();
}

class _MemberState extends ConsumerState<_MemberScreen> {
  int _v = 0;

  Future<void> _act(Future<Object?> Function() call) async {
    if (await runAction(context, call)) setState(() => _v++);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final api = apiOf(ref);
    return Scaffold(
      appBar: AppBar(title: Text(l.t('ops.as.members'))),
      body: OnlineView<Json>(
        key: ValueKey(_v),
        load: () async => mapOf(await api.get<Map<String, dynamic>>('/association/members/${widget.id}')),
        builder: (context, m, _) {
          final status = str(m['status']);
          return ListView(padding: const EdgeInsets.all(16), children: [
            StatCard(title: '${m['memberNo'] != null ? '${m['memberNo']} · ' : ''}${str(m['name'])}', rows: [
              (l.t('ops.as.firm'), str(m['firmName'])),
              (l.t('ops.as.category'), str(m['category'])),
              (l.t('ops.mobile'), str(m['mobileNumber'])),
              (l.t('common.status'), l.t('ops.asStatus.$status')),
              if (m['expiresAt'] != null) ('', l.t('ops.as.until', {'d': day(context, m['expiresAt'])})),
            ]),
            if (widget.manage)
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (status == 'APPLIED' || status == 'SUSPENDED') FilledButton(onPressed: () => _act(() => api.post<Object?>('/association/members/${widget.id}/activate')), child: Text(l.t('ops.as.activate'))),
                if (status == 'ACTIVE' || status == 'LAPSED') OutlinedButton(onPressed: () => _act(() => api.post<Object?>('/association/members/${widget.id}/renew')), child: Text(l.t('ops.as.renew'))),
                if (status == 'APPLIED') TextButton(onPressed: () => _act(() => api.post<Object?>('/association/members/${widget.id}/status', {'status': 'REJECTED'})), child: Text(l.t('ops.as.reject'))),
              ]),
            const SizedBox(height: 12),
            Text(l.t('ops.as.dues'), style: Theme.of(context).textTheme.titleSmall),
            for (final d in listOf(m['dues']))
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('${str(d['period'])} · ${money(context, d['amount'])}'),
                subtitle: Text(day(context, d['dueDate'])),
                trailing: widget.manage && d['status'] == 'DUE'
                    ? TextButton(onPressed: () => _act(() => api.post<Object?>('/association/dues/${d['_id']}/pay', <String, dynamic>{})), child: Text(l.t('ops.as.markPaid')))
                    : AppChip(l.t('ops.dues.${str(d['status'])}'), tone: d['status'] == 'PAID' ? ChipTone.green : ChipTone.grey),
              ),
          ]);
        },
      ),
    );
  }
}
