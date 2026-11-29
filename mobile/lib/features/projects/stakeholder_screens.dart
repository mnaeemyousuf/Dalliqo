import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/l10n/app_localizations.dart';
import '../../core/widgets/app_widgets.dart';
import '../auth/auth_controller.dart';
import '../more/online_kit.dart';

/// Developer projects (unit inventory, holds, bookings, allotment, possession, file transfers,
/// partner commission), channel partners and maintenance. Everything here works against the
/// server: unit availability must be decided centrally so two people can never sell one unit.

const _unitStatuses = ['AVAILABLE', 'HELD', 'BOOKED', 'ALLOTTED', 'POSSESSION', 'BLOCKED'];
const _sold = ['BOOKED', 'ALLOTTED', 'POSSESSION'];
const _paymentMethods = ['CASH', 'BANK_TRANSFER', 'CHEQUE', 'JAZZCASH', 'EASYPAISA', 'OTHER'];
const _categories = ['PLUMBING', 'ELECTRICAL', 'CARPENTRY', 'PAINTING', 'AIR_CONDITIONING', 'APPLIANCES', 'CLEANING', 'PEST_CONTROL', 'SECURITY', 'STRUCTURAL', 'GAS', 'INTERNET', 'GENERAL'];
const _priorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const _chargeTo = ['OWNER', 'TENANT', 'AGENCY', 'DEVELOPER', 'NONE'];
const _openTickets = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD'];

ChipTone unitTone(String s) => switch (s) {
      'AVAILABLE' => ChipTone.green,
      'HELD' => ChipTone.amber,
      'BOOKED' => ChipTone.blue,
      'ALLOTTED' => ChipTone.purple,
      'BLOCKED' => ChipTone.red,
      _ => ChipTone.grey,
    };

Color _unitColor(String s) => switch (s) {
      'AVAILABLE' => const Color(0xFF059669),
      'HELD' => const Color(0xFFD97706),
      'BOOKED' => const Color(0xFF0284C7),
      'ALLOTTED' => const Color(0xFF7C3AED),
      'BLOCKED' => const Color(0xFFDC2626),
      _ => const Color(0xFF64748B),
    };

ChipTone _standingTone(String s) => s == 'APPROVED' ? ChipTone.green : s == 'WARNING' ? ChipTone.red : ChipTone.amber;

String unitName(Json u) => str(u['block']).isEmpty ? str(u['unitNo']) : '${str(u['block'])}-${str(u['unitNo'])}';

int _natural(String a, String b) {
  final na = int.tryParse(a), nb = int.tryParse(b);
  if (na != null && nb != null) return na.compareTo(nb);
  return a.compareTo(b);
}

Future<Map<String, String>> _options(WidgetRef ref, String path, String Function(Json) label, {Map<String, dynamic>? query}) async {
  final items = (await apiOf(ref).page(path, query: {'limit': 100, ...?query})).items;
  return {for (final x in items) str(x['_id']): label(x)};
}

Future<Map<String, String>> _clientOptions(WidgetRef ref) => _options(ref, '/clients', (x) => '${str(x['fullName'])} · ${str(x['mobileNumber'])}');

Widget _bar(BuildContext context, num pct) => ClipRRect(
      borderRadius: BorderRadius.circular(6),
      child: LinearProgressIndicator(value: (pct / 100).clamp(0, 1).toDouble(), minHeight: 8),
    );

// ═════════════ Projects ═════════════

class ProjectsScreen extends ConsumerStatefulWidget {
  const ProjectsScreen({super.key});
  @override
  ConsumerState<ProjectsScreen> createState() => _ProjectsScreenState();
}

class _ProjectsScreenState extends ConsumerState<ProjectsScreen> {
  int _v = 0;

  Future<void> _add() async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: l.t('proj.add'), fields: [
      FormFieldSpec('name', l.t('proj.name'), required: true),
      FormFieldSpec('type', l.t('proj.type'), kind: FieldKind.select, required: true, initial: 'HOUSING_SOCIETY', options: {
        for (final x in const ['HOUSING_SOCIETY', 'APARTMENTS', 'COMMERCIAL', 'MIXED_USE', 'FARMHOUSES', 'VILLAS']) x: l.enumLabel('projectType', x),
      }),
      FormFieldSpec('status', l.t('common.status'), kind: FieldKind.select, initial: 'PLANNING', options: {
        for (final x in const ['PLANNING', 'PRE_LAUNCH', 'LAUNCHED', 'UNDER_CONSTRUCTION', 'COMPLETED', 'ON_HOLD']) x: l.enumLabel('projectStatus', x),
      }),
      FormFieldSpec('developerName', l.t('proj.developer'), hint: l.t('proj.developerHint')),
      FormFieldSpec('city', l.t('proj.city')),
      FormFieldSpec('address', l.t('proj.address')),
      FormFieldSpec('possessionDate', l.t('proj.possessionDate'), kind: FieldKind.date),
      FormFieldSpec('holdHours', l.t('proj.holdHours'), kind: FieldKind.number, initial: 48),
      FormFieldSpec('partnerCommissionPct', l.t('proj.partnerPct'), kind: FieldKind.number, initial: 2),
      FormFieldSpec('published', l.t('proj.publish'), kind: FieldKind.toggle),
    ]);
    if (f == null || !mounted) return;
    if (f['holdHours'] != null) f['holdHours'] = numOf(f['holdHours']).round();
    if (await runAction(context, () => apiOf(ref).post<Object?>('/projects', f), done: l.t('proj.created'))) setState(() => _v++);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final auth = ref.watch(authProvider);
    return Scaffold(
      appBar: AppBar(title: Text(l.t('proj.title')), actions: [
        if (auth.can('projects:manage')) IconButton(icon: const Icon(Icons.add), tooltip: l.t('proj.add'), onPressed: _add),
      ]),
      body: OnlineView<List<Json>>(
        key: ValueKey(_v),
        load: () async => (await apiOf(ref).page('/projects', query: {'limit': 100})).items,
        builder: (context, items, reload) => ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
          if (items.isEmpty) AppEmptyState(title: l.t('proj.empty'), hint: l.t('proj.emptyHint'), icon: Icons.apartment_outlined),
          for (final (i, p) in items.indexed)
            FadeSlideIn(
              index: i,
              child: Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  onTap: () async {
                    await openPage<void>(context, ProjectDetailScreen(id: str(p['_id'])));
                    reload();
                  },
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Expanded(child: Text(str(p['name']), style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))),
                      AppChip(l.enumLabel('projectStatus', str(p['status'])), tone: ChipTone.blue),
                    ]),
                    Text('${str(p['code'])} · ${l.enumLabel('projectType', str(p['type']))}${str(p['city']).isEmpty ? '' : ' · ${str(p['city'])}'}', style: Theme.of(context).textTheme.bodySmall),
                    const SizedBox(height: 10),
                    Row(children: [
                      Expanded(child: _stat(context, '${numOf(mapOf(p['stats'])['available'])}', l.t('proj.available'), const Color(0xFF059669))),
                      Expanded(child: _stat(context, '${numOf(mapOf(p['stats'])['sold'])}', l.t('proj.sold'), const Color(0xFF0284C7))),
                      Expanded(child: _stat(context, '${numOf(mapOf(p['stats'])['total'])}', l.t('proj.units'), null)),
                    ]),
                    const SizedBox(height: 10),
                    Row(children: [
                      const Icon(Icons.engineering_outlined, size: 16),
                      const SizedBox(width: 6),
                      Expanded(child: _bar(context, numOf(p['progressPct']))),
                      const SizedBox(width: 8),
                      Ltr('${numOf(p['progressPct'])}%'),
                    ]),
                  ]),
                ),
              ),
            ),
        ]),
      ),
    );
  }
}

Widget _stat(BuildContext context, String value, String label, Color? color) => Column(children: [
      Text(value, style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800, color: color)),
      Text(label, style: Theme.of(context).textTheme.bodySmall),
    ]);

class ProjectDetailScreen extends ConsumerStatefulWidget {
  const ProjectDetailScreen({super.key, required this.id});
  final String id;
  @override
  ConsumerState<ProjectDetailScreen> createState() => _ProjectDetailState();
}

class _ProjectDetailState extends ConsumerState<ProjectDetailScreen> {
  int _v = 0;
  String _status = '';
  String _block = '';

  Future<(Json, List<Json>)> _load() async {
    final api = apiOf(ref);
    final p = await api.get<Json>('/projects/${widget.id}');
    final units = (await api.page('/projects/${widget.id}/units', query: {'limit': 1000})).items;
    return (p, units);
  }

  void _reload() => setState(() => _v++);

  Future<void> _generate(Json p) async {
    final l = context.l10n;
    final types = listOf(p['unitTypes']);
    final f = await showFormSheet(context, title: l.t('proj.addUnits'), note: types.isEmpty ? l.t('proj.priceFirst') : l.t('proj.generateHint'), fields: [
      FormFieldSpec('block', l.t('proj.block')),
      FormFieldSpec('floor', l.t('proj.floor')),
      FormFieldSpec('prefix', l.t('proj.prefix'), hint: l.t('proj.prefixHint')),
      FormFieldSpec('unitTypeId', l.t('proj.unitType'), kind: FieldKind.select, initial: types.isEmpty ? null : str(types.first['_id']), options: {for (final t in types) str(t['_id']): '${str(t['name'])} · ${money(context, t['basePrice'])}'}),
      const FormFieldSpec('from', '#', kind: FieldKind.number, required: true, initial: 1),
      FormFieldSpec('to', l.t('proj.to'), kind: FieldKind.number, required: true, initial: 50),
    ]);
    if (f == null || !mounted) return;
    f['from'] = numOf(f['from']).round();
    f['to'] = numOf(f['to']).round();
    if (await runAction(context, () => apiOf(ref).post<Object?>('/projects/${widget.id}/units/generate', f))) _reload();
  }

  Future<void> _addMilestone() async {
    final l = context.l10n;
    final title = await promptText(context, title: l.t('proj.newMilestone'), label: l.t('proj.milestonePlaceholder'));
    if (title == null || title.trim().length < 2 || !mounted) return;
    if (await runAction(context, () => apiOf(ref).post<Object?>('/projects/${widget.id}/milestones', {'title': title.trim()}))) _reload();
  }

  Future<void> _postProgress(Json m) async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: '${l.t('proj.postUpdate')} · ${str(m['title'])}', note: m['shared'] == true ? l.t('proj.buyersSee') : null, fields: [
      FormFieldSpec('progressPct', l.t('proj.progressPct'), kind: FieldKind.number, required: true, initial: numOf(m['progressPct'])),
      FormFieldSpec('note', l.t('proj.whatHappened'), kind: FieldKind.multiline, required: true),
      FormFieldSpec('photo', l.t('proj.photoLinks'), hint: 'https://'),
    ]);
    if (f == null || !mounted) return;
    final body = {'note': f['note'], 'progressPct': numOf(f['progressPct']), if (f['photo'] != null) 'photoUrls': [f['photo']]};
    if (await runAction(context, () => apiOf(ref).post<Object?>('/projects/${widget.id}/milestones/${str(m['_id'])}/progress', body), done: l.t('proj.posted'))) _reload();
  }

  Future<void> _addApproval() async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: l.t('proj.addApproval'), note: l.t('proj.approvalDisclaimer'), fields: [
      FormFieldSpec('authority', l.t('proj.authority'), kind: FieldKind.select, required: true, initial: 'LDA', options: {
        for (final x in const ['LDA', 'CDA', 'RDA', 'KDA', 'SBCA', 'PHATA', 'DHA', 'TMA', 'EPA', 'DISTRICT_COUNCIL', 'OTHER']) x: l.enumLabel('approvalAuthority', x),
      }),
      FormFieldSpec('type', l.t('proj.approvalType'), kind: FieldKind.select, required: true, initial: 'NOC', options: {
        for (final x in const ['NOC', 'LAYOUT_PLAN', 'BUILDING_PLAN', 'ENVIRONMENT', 'LAND_TITLE', 'FIRE_SAFETY', 'COMPLETION', 'OTHER']) x: l.enumLabel('approvalType', x),
      }),
      FormFieldSpec('status', l.t('common.status'), kind: FieldKind.select, required: true, initial: 'APPLIED', options: {
        for (final x in const ['NOT_APPLIED', 'APPLIED', 'APPROVED', 'REJECTED', 'EXPIRED']) x: l.enumLabel('approvalStatus', x),
      }),
      FormFieldSpec('referenceNo', l.t('proj.referenceNo'), ltr: true),
      FormFieldSpec('issuedAt', l.t('proj.issued'), kind: FieldKind.date),
      FormFieldSpec('expiresAt', l.t('proj.expires'), kind: FieldKind.date),
    ]);
    if (f == null || !mounted) return;
    if (await runAction(context, () => apiOf(ref).post<Object?>('/projects/${widget.id}/approvals', f))) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final auth = ref.watch(authProvider);
    final manage = auth.can('projects:manage');
    return DefaultTabController(
      length: 4,
      child: Scaffold(
        appBar: AppBar(
          title: Text(l.t('proj.title')),
          bottom: TabBar(isScrollable: true, tabs: [
            Tab(text: l.t('proj.inventory')),
            Tab(text: l.t('proj.progress')),
            Tab(text: l.t('proj.approvals')),
            Tab(text: l.t('proj.report')),
          ]),
        ),
        body: OnlineView<(Json, List<Json>)>(
          key: ValueKey(_v),
          load: _load,
          builder: (context, data, reload) {
            final (p, units) = data;
            final stats = mapOf(p['stats']);
            final header = AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(str(p['name']), style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                Text('${str(p['code'])} · ${l.enumLabel('projectType', str(p['type']))}', style: Theme.of(context).textTheme.bodySmall),
                const SizedBox(height: 8),
                Wrap(spacing: 6, runSpacing: 6, children: [
                  AppChip(l.t('proj.standing.${str(p['standing']).isEmpty ? 'PENDING' : str(p['standing'])}'), tone: _standingTone(str(p['standing'])), icon: Icons.verified_user_outlined),
                  AppChip(l.enumLabel('projectStatus', str(p['status'])), tone: ChipTone.blue),
                  if (p['published'] == true) AppChip(l.t('proj.onWebsite'), tone: ChipTone.green),
                ]),
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(child: _stat(context, '${numOf(stats['available'])}', l.t('proj.available'), const Color(0xFF059669))),
                  Expanded(child: _stat(context, '${numOf(stats['held'])}', l.t('proj.held'), const Color(0xFFD97706))),
                  Expanded(child: _stat(context, '${numOf(stats['sold'])}', l.t('proj.sold'), const Color(0xFF0284C7))),
                ]),
                const SizedBox(height: 6),
                InfoRow(l.t('proj.bookedValue'), money(context, stats['bookedValue']), ltr: true),
                Row(children: [const Icon(Icons.engineering_outlined, size: 16), const SizedBox(width: 6), Expanded(child: _bar(context, numOf(p['progressPct']))), const SizedBox(width: 8), Ltr('${numOf(p['progressPct'])}%')]),
              ]),
            );
            return TabBarView(children: [
              _inventory(context, p, units, header, manage),
              _progress(context, p, manage),
              _approvals(context, p, manage),
              _ReportTab(projectId: widget.id),
            ]);
          },
        ),
      ),
    );
  }

  Widget _inventory(BuildContext context, Json p, List<Json> units, Widget header, bool manage) {
    final l = context.l10n;
    final blocks = <String>{for (final u in units) str(u['block'])}.toList()..sort(_natural);
    final shown = units.where((u) => (_status.isEmpty || str(u['status']) == _status) && (_block.isEmpty || str(u['block']) == _block)).toList();
    final byBlock = <String, List<Json>>{};
    for (final u in shown) {
      (byBlock[str(u['block'])] ??= []).add(u);
    }
    final keys = byBlock.keys.toList()..sort(_natural);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
      header,
      const SizedBox(height: 10),
      Row(children: [
        Expanded(child: AppDropdown<String>(label: l.t('common.status'), value: _status.isEmpty ? null : _status, allowEmpty: true, items: {for (final s in _unitStatuses) s: l.enumLabel('unitStatus', s)}, onChanged: (v) => setState(() => _status = v ?? ''))),
        const SizedBox(width: 8),
        Expanded(child: AppDropdown<String>(label: l.t('proj.block'), value: _block.isEmpty ? null : _block, allowEmpty: true, items: {for (final b in blocks) b: b.isEmpty ? '—' : b}, onChanged: (v) => setState(() => _block = v ?? ''))),
      ]),
      if (manage) Padding(padding: const EdgeInsets.only(top: 8), child: AppButton(label: l.t('proj.addUnits'), icon: Icons.add, outlined: true, expand: true, onPressed: () => _generate(p))),
      const SizedBox(height: 12),
      if (units.isEmpty) AppEmptyState(title: l.t('proj.noUnits'), hint: listOf(p['unitTypes']).isEmpty ? l.t('proj.priceFirst') : l.t('proj.noUnitsHint'), icon: Icons.grid_view_outlined),
      for (final b in keys) ...[
        SectionHeader('${l.t('proj.block')} ${b.isEmpty ? '—' : b} · ${byBlock[b]!.length}'),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final u in (byBlock[b]!..sort((x, y) => _natural(str(x['unitNo']), str(y['unitNo'])))))
            InkWell(
              onTap: () async {
                await openPage<void>(context, UnitScreen(id: str(u['_id'])));
                _reload();
              },
              borderRadius: BorderRadius.circular(8),
              child: Container(
                width: 74,
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(color: _unitColor(str(u['status'])).withValues(alpha: 0.14), border: Border.all(color: _unitColor(str(u['status']))), borderRadius: BorderRadius.circular(8)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(str(u['unitNo']), style: const TextStyle(fontWeight: FontWeight.w800)),
                  Text(money(context, mapOf(u['booking'])['agreedPrice'] ?? u['totalPrice']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10)),
                  if (refName(u['holderId']).isNotEmpty) Text(refName(u['holderId']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10)),
                ]),
              ),
            ),
        ]),
        const SizedBox(height: 12),
      ],
    ]);
  }

  Widget _progress(BuildContext context, Json p, bool manage) {
    final l = context.l10n;
    final ms = listOf(p['milestones']);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
      if (manage) AppButton(label: l.t('proj.newMilestone'), icon: Icons.add, outlined: true, expand: true, onPressed: _addMilestone),
      const SizedBox(height: 10),
      if (ms.isEmpty) AppEmptyState(title: l.t('proj.noMilestones'), hint: l.t('proj.noMilestonesHint'), icon: Icons.engineering_outlined),
      for (final m in ms)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: AppCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Text(str(m['title']), style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800))),
                AppChip(m['shared'] == true ? l.t('proj.sharedWithBuyers') : l.t('proj.internal'), tone: m['shared'] == true ? ChipTone.green : ChipTone.grey),
              ]),
              const SizedBox(height: 6),
              Row(children: [Expanded(child: _bar(context, numOf(m['progressPct']))), const SizedBox(width: 8), Ltr('${numOf(m['progressPct'])}%')]),
              for (final u in listOf(m['updates']).take(3)) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${day(context, u['date'])} — ${str(u['note'])}', style: Theme.of(context).textTheme.bodySmall)),
              if (manage) Align(alignment: AlignmentDirectional.centerEnd, child: TextButton.icon(icon: const Icon(Icons.add_a_photo_outlined), label: Text(l.t('proj.postUpdate')), onPressed: () => _postProgress(m))),
            ]),
          ),
        ),
    ]);
  }

  Widget _approvals(BuildContext context, Json p, bool manage) {
    final l = context.l10n;
    final list = listOf(p['approvals']);
    final standing = str(p['standing']).isEmpty ? 'PENDING' : str(p['standing']);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
      AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        AppChip(l.t('proj.standing.$standing'), tone: _standingTone(standing), icon: Icons.verified_user_outlined),
        const SizedBox(height: 6),
        Text(l.t('proj.standingHint.$standing'), style: Theme.of(context).textTheme.bodySmall),
      ])),
      const SizedBox(height: 10),
      if (manage) AppButton(label: l.t('proj.addApproval'), icon: Icons.add, outlined: true, expand: true, onPressed: _addApproval),
      const SizedBox(height: 10),
      if (list.isEmpty) AppEmptyState(title: l.t('proj.noApprovals'), hint: l.t('proj.noApprovalsHint'), icon: Icons.gpp_maybe_outlined),
      for (final a in list)
        Card(
          child: ListTile(
            title: Text('${l.enumLabel('approvalAuthority', str(a['authority']))} · ${l.enumLabel('approvalType', str(a['type']))}'),
            subtitle: Text([str(a['referenceNo']), if (a['expiresAt'] != null) '${l.t('proj.expires')}: ${day(context, a['expiresAt'])}'].where((s) => s.isNotEmpty).join(' · ')),
            trailing: AppChip(l.enumLabel('approvalStatus', str(a['status'])), tone: str(a['status']) == 'APPROVED' ? ChipTone.green : ['REJECTED', 'EXPIRED'].contains(str(a['status'])) ? ChipTone.red : ChipTone.amber),
          ),
        ),
      Padding(padding: const EdgeInsets.only(top: 8), child: Text(l.t('proj.approvalDisclaimer'), style: Theme.of(context).textTheme.bodySmall)),
    ]);
  }
}

class _ReportTab extends ConsumerWidget {
  const _ReportTab({required this.projectId});
  final String projectId;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    return OnlineView<Json>(
      load: () => apiOf(ref).get<Json>('/projects/$projectId/report'),
      builder: (context, r, _) {
        final c = mapOf(r['collections']);
        return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
          StatCard(title: l.t('proj.collected'), rows: [
            (l.t('proj.receivable'), money(context, c['total'])),
            (l.t('proj.collected'), money(context, c['paid'])),
            (l.t('finance5b.outstanding'), money(context, c['outstanding'])),
            (l.t('rental.overdue'), money(context, c['overdue'])),
          ]),
          StatCard(title: l.t('proj.byType'), rows: [for (final t in listOf(r['byType'])) (str(t['name']), '${numOf(t['sold'])}/${numOf(t['total'])} · ${money(context, t['soldValue'])}')]),
          if (listOf(r['byMonth']).isNotEmpty) ...[SectionHeader(l.t('proj.byMonth')), BarList(rows: [for (final m in listOf(r['byMonth'])) (str(m['_id']), numOf(m['units']))])],
          StatCard(title: l.t('proj.byPartner'), rows: [
            for (final p in listOf(r['byPartner'])) (refName(p['partner']).isEmpty ? '—' : refName(p['partner']), '${numOf(p['units'])} · ${money(context, p['commission'])}'),
          ]),
        ]);
      },
    );
  }
}

// ═════════════ Unit ═════════════

class UnitScreen extends ConsumerStatefulWidget {
  const UnitScreen({super.key, required this.id});
  final String id;
  @override
  ConsumerState<UnitScreen> createState() => _UnitScreenState();
}

class _UnitScreenState extends ConsumerState<UnitScreen> {
  int _v = 0;
  void _reload() => setState(() => _v++);
  String get _base => '/units/${widget.id}';

  Future<void> _act(Future<Object?> Function() action, {String? done}) async {
    if (await runAction(context, action, done: done)) _reload();
  }

  Future<void> _hold(Json u) async {
    final l = context.l10n;
    try {
      final clients = await _clientOptions(ref);
      if (!mounted) return;
      final f = await showFormSheet(context, title: l.t('proj.hold'), note: l.t('proj.holdHint'), fields: [
        FormFieldSpec('clientId', l.t('proj.forBuyer'), kind: FieldKind.select, options: clients),
        FormFieldSpec('hours', l.t('proj.holdHours'), kind: FieldKind.number, initial: numOf(mapOf(u['project'])['holdHours'])),
        FormFieldSpec('note', l.t('mm.notes'), kind: FieldKind.multiline),
      ]);
      if (f == null || !mounted) return;
      if (f['hours'] != null) f['hours'] = numOf(f['hours']).round();
      await _act(() => apiOf(ref).post<Object?>('$_base/hold', f), done: l.t('proj.heldOk'));
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  Future<void> _book(Json u) async {
    final l = context.l10n;
    try {
      final clients = await _clientOptions(ref);
      Map<String, String> partners = {};
      if (ref.read(authProvider).can('partners:manage')) {
        partners = await _options(ref, '/partners', (x) => '${str(x['name'])}${str(x['firmName']).isEmpty ? '' : ' (${str(x['firmName'])})'}', query: {'status': 'ACTIVE'});
      }
      if (!mounted) return;
      final plans = listOf(mapOf(u['project'])['paymentPlans']);
      final f = await showFormSheet(context, title: '${l.t('proj.book')} · ${unitName(u)}', note: l.t('proj.partnerHint'), submitLabel: l.t('proj.confirmBooking'), fields: [
        FormFieldSpec('clientId', l.t('proj.buyer'), kind: FieldKind.select, required: true, initial: refId(mapOf(u['hold'])['clientId']).isEmpty ? null : refId(mapOf(u['hold'])['clientId']), options: clients),
        FormFieldSpec('agreedPrice', l.t('proj.agreedPrice'), kind: FieldKind.number, initial: numOf(u['totalPrice'])),
        FormFieldSpec('bookingAmount', l.t('proj.bookingAmount'), kind: FieldKind.number, required: true, initial: (numOf(u['totalPrice']) * 0.1).round()),
        FormFieldSpec('paymentPlanId', l.t('proj.paymentPlan'), kind: FieldKind.select, initial: plans.isEmpty ? null : str(plans.first['_id']), options: {for (final p in plans) str(p['_id']): str(p['name'])}),
        if (partners.isNotEmpty) FormFieldSpec('partnerId', l.t('proj.partner'), kind: FieldKind.select, options: partners),
        FormFieldSpec('fileNo', l.t('proj.fileNo'), hint: l.t('proj.fileNoHint'), ltr: true),
        FormFieldSpec('startDate', l.t('proj.startDate'), kind: FieldKind.date, initial: DateTime.now().toUtc().toIso8601String()),
      ]);
      if (f == null || !mounted) return;
      await _act(() => apiOf(ref).post<Object?>('$_base/book', f), done: l.t('proj.bookedOk'));
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  Future<void> _transfer(Json u) async {
    final l = context.l10n;
    try {
      final clients = await _clientOptions(ref);
      if (!mounted) return;
      final f = await showFormSheet(context, title: l.t('proj.transfer'), note: l.t('proj.transferHint'), submitLabel: l.t('proj.startTransfer'), fields: [
        FormFieldSpec('toClientId', l.t('proj.newHolder'), kind: FieldKind.select, required: true, options: clients),
        FormFieldSpec('fee', l.t('proj.transferFee'), kind: FieldKind.number),
        FormFieldSpec('price', l.t('proj.salePrice'), kind: FieldKind.number, hint: l.t('proj.salePriceHint')),
      ]);
      if (f == null || !mounted) return;
      await _act(() => apiOf(ref).post<Object?>('$_base/transfers', f), done: l.t('proj.transferStarted'));
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  Future<void> _checklist(Json t) async {
    final l = context.l10n;
    final docs = mapOf(t['documentsChecked']);
    final f = await showFormSheet(context, title: str(t['transferNo']), fields: [
      for (final k in const ['cnic', 'biometric', 'affidavit', 'originalFile']) FormFieldSpec(k, l.t('proj.doc.$k'), kind: FieldKind.toggle, initial: docs[k] == true),
      FormFieldSpec('ndcIssued', l.t('proj.ndc'), kind: FieldKind.toggle, initial: t['ndcIssued'] == true),
      FormFieldSpec('approve', l.t('proj.approveTransfer'), kind: FieldKind.toggle),
    ]);
    if (f == null || !mounted) return;
    final body = {
      'documentsChecked': {for (final k in const ['cnic', 'biometric', 'affidavit', 'originalFile']) k: f[k] == true},
      'ndcIssued': f['ndcIssued'] == true,
      if (f['approve'] == true) 'status': 'APPROVED',
    };
    await _act(() => apiOf(ref).patch<Object?>('$_base/transfers/${str(t['_id'])}', body));
  }

  Future<void> _pay(Json u) async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: l.t('proj.payPayout'), note: l.t('proj.payHint'), submitLabel: l.t('proj.pay', {'amount': money(context, mapOf(u['partnerCommission'])['amount'])}), fields: [
      FormFieldSpec('method', l.t('finance.method'), kind: FieldKind.select, required: true, initial: 'BANK_TRANSFER', options: {for (final m in _paymentMethods) m: l.enumLabel('paymentMethod', m)}),
      FormFieldSpec('reference', l.t('finance.reference')),
    ]);
    if (f == null || !mounted) return;
    await _act(() => apiOf(ref).post<Object?>('$_base/payout/pay', f), done: l.t('proj.paidOk'));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final auth = ref.watch(authProvider);
    final book = auth.can('units:book');
    final manage = auth.can('projects:manage');
    return Scaffold(
      appBar: AppBar(title: Text(l.t('proj.unit'))),
      body: OnlineView<Json>(
        key: ValueKey(_v),
        load: () => apiOf(ref).get<Json>(_base),
        builder: (context, u, _) {
          final s = str(u['status']);
          final booking = mapOf(u['booking']);
          final plan = u['plan'] == null ? null : mapOf(u['plan']);
          final pc = u['partnerCommission'] == null ? null : mapOf(u['partnerCommission']);
          final type = listOf(mapOf(u['project'])['unitTypes']).where((t) => str(t['_id']) == str(u['unitTypeId'])).firstOrNull;
          final transfers = listOf(u['transfers']);
          final openTransfer = transfers.any((t) => !['COMPLETED', 'REJECTED'].contains(str(t['status'])));
          return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${str(mapOf(u['project'])['name'])} · ${unitName(u)}', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 6),
                Wrap(spacing: 6, children: [AppChip(l.enumLabel('unitStatus', s), tone: unitTone(s)), if (type != null) AppChip(str(type['name']))]),
                const SizedBox(height: 8),
                if (str(u['fileNo']).isNotEmpty) InfoRow(l.t('proj.fileNo'), str(u['fileNo']), ltr: true),
                InfoRow(l.t('proj.basePrice'), money(context, u['basePrice']), ltr: true),
                InfoRow(l.t('proj.premiums'), money(context, u['premiumAmount']), ltr: true),
                InfoRow(l.t('proj.listPrice'), money(context, u['totalPrice']), ltr: true),
                if (booking.isNotEmpty) InfoRow(l.t('proj.agreedPrice'), money(context, booking['agreedPrice']), ltr: true),
                if (refName(u['holderId']).isNotEmpty) InfoRow(l.t('proj.holder'), refName(u['holderId'])),
                if (s == 'HELD') InfoRow(l.t('proj.heldUntil'), '${day(context, mapOf(u['hold'])['until'])} ${refName(mapOf(u['hold'])['clientId'])}'),
                if (refName(booking['partnerId']).isNotEmpty) InfoRow(l.t('proj.partner'), refName(booking['partnerId'])),
                if (u['allotment'] != null) InfoRow(l.t('proj.allotment'), str(mapOf(u['allotment'])['letterNo']), ltr: true),
                if (u['possession'] != null) InfoRow(l.t('proj.possession'), day(context, mapOf(u['possession'])['date'])),
              ]),
            ),
            if (plan != null)
              StatCard(title: '${l.t('proj.paymentPlan')} · ${str(plan['planNo'])}', rows: [
                (l.t('rental.paid'), money(context, plan['paidTotal'])),
                (l.t('finance5b.outstanding'), money(context, plan['outstanding'])),
                (l.t('rental.overdue'), money(context, plan['overdueAmount'])),
                (l.t('rental.nextDue'), day(context, plan['nextDueDate'])),
              ]),
            if (pc != null)
              StatCard(title: l.t('proj.partnerCommission'), trailing: AppChip(l.enumLabel('payoutStatusPartner', str(pc['status'])), tone: str(pc['status']) == 'PAID' ? ChipTone.green : ChipTone.amber), rows: [
                ('${numOf(pc['pct'])}%', money(context, pc['amount'])),
              ]),
            if (pc != null && auth.can('partners:manage') && str(pc['status']) == 'DUE') AppButton(label: l.t('proj.approvePayout'), outlined: true, expand: true, onPressed: () => _act(() => apiOf(ref).post<Object?>('$_base/payout/approve'))),
            if (pc != null && auth.can('partners:manage') && str(pc['status']) == 'APPROVED') AppButton(label: l.t('proj.payPayout'), expand: true, onPressed: () => _pay(u)),
            if (transfers.isNotEmpty) ...[
              SectionHeader(l.t('proj.transfers')),
              for (final t in transfers)
                Card(
                  child: ListTile(
                    title: Ltr(str(t['transferNo'])),
                    subtitle: Text('${refName(t['fromClientId'])} → ${refName(t['toClientId'])}'),
                    trailing: AppChip(l.enumLabel('transferStatus', str(t['status'])), tone: str(t['status']) == 'COMPLETED' ? ChipTone.green : ChipTone.amber),
                    onTap: !book || ['COMPLETED', 'REJECTED'].contains(str(t['status']))
                        ? null
                        : () async {
                            if (str(t['status']) == 'APPROVED' && manage) {
                              if (await confirmDialog(context, title: l.t('proj.completeTransfer'), message: l.t('proj.transferHint'), danger: false)) {
                                await _act(() => apiOf(ref).post<Object?>('$_base/transfers/${str(t['_id'])}/complete'), done: l.t('proj.transferDone'));
                              }
                            } else {
                              await _checklist(t);
                            }
                          },
                  ),
                ),
            ],
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 8, children: [
              if (book && s == 'AVAILABLE') AppButton(label: l.t('proj.hold'), outlined: true, onPressed: () => _hold(u)),
              if (book && (s == 'AVAILABLE' || s == 'HELD')) AppButton(label: l.t('proj.book'), icon: Icons.check_circle_outline, onPressed: () => _book(u)),
              if (book && s == 'HELD') AppButton(label: l.t('proj.release'), outlined: true, onPressed: () => _act(() => apiOf(ref).post<Object?>('$_base/release'))),
              if (book && s == 'BOOKED') AppButton(label: l.t('proj.allot'), outlined: true, onPressed: () => _act(() => apiOf(ref).post<Object?>('$_base/allot'))),
              if (book && (s == 'BOOKED' || s == 'ALLOTTED')) AppButton(label: l.t('proj.handOver'), outlined: true, onPressed: () => _act(() => apiOf(ref).post<Object?>('$_base/possession'))),
              if (book && _sold.contains(s) && !openTransfer) AppButton(label: l.t('proj.transfer'), outlined: true, onPressed: () => _transfer(u)),
              if (manage && (s == 'BOOKED' || s == 'ALLOTTED'))
                AppButton(
                  label: l.t('proj.cancelBooking'),
                  danger: true,
                  onPressed: () async {
                    final reason = await promptText(context, title: l.t('proj.cancelBooking'), label: l.t('proj.reason'));
                    if (reason != null && reason.trim().length >= 3) await _act(() => apiOf(ref).post<Object?>('$_base/cancel', {'reason': reason.trim()}));
                  },
                ),
              if (manage && s == 'AVAILABLE') AppButton(label: l.t('proj.block_'), outlined: true, onPressed: () => _act(() => apiOf(ref).patch<Object?>(_base, {'blocked': true}))),
              if (manage && s == 'BLOCKED') AppButton(label: l.t('proj.unblock'), outlined: true, onPressed: () => _act(() => apiOf(ref).patch<Object?>(_base, {'blocked': false}))),
            ]),
          ]);
        },
      ),
    );
  }
}

// ═════════════ Channel partners ═════════════

class PartnersScreen extends ConsumerStatefulWidget {
  const PartnersScreen({super.key});
  @override
  ConsumerState<PartnersScreen> createState() => _PartnersState();
}

class _PartnersState extends ConsumerState<PartnersScreen> {
  int _v = 0;

  Future<void> _add() async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: l.t('partner.add'), fields: [
      FormFieldSpec('name', l.t('common.name'), required: true),
      FormFieldSpec('firmName', l.t('partner.firm')),
      FormFieldSpec('mobileNumber', l.t('common.mobile'), required: true, ltr: true),
      FormFieldSpec('city', l.t('proj.city')),
      FormFieldSpec('registrationNo', l.t('partner.registration')),
      FormFieldSpec('commissionPct', l.t('partner.commissionPct'), kind: FieldKind.number, hint: l.t('partner.commissionHint')),
    ]);
    if (f == null || !mounted) return;
    if (await runAction(context, () => apiOf(ref).post<Object?>('/partners', f))) setState(() => _v++);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Scaffold(
      appBar: AppBar(title: Text(l.t('partner.title')), actions: [IconButton(icon: const Icon(Icons.add), tooltip: l.t('partner.add'), onPressed: _add)]),
      body: OnlineView<List<Json>>(
        key: ValueKey(_v),
        load: () async => (await apiOf(ref).page('/partners', query: {'limit': 100})).items,
        builder: (context, items, reload) => ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
          if (items.isEmpty) AppEmptyState(title: l.t('partner.empty'), hint: l.t('partner.emptyHint'), icon: Icons.hub_outlined),
          for (final p in items)
            Card(
              child: ListTile(
                title: Text(str(p['name'])),
                subtitle: Text('${str(p['firmName']).isEmpty ? str(p['mobileNumber']) : str(p['firmName'])} · ${l.t('partner.bookings')}: ${numOf(mapOf(p['stats'])['units'])} · ${l.t('partner.due')}: ${money(context, mapOf(p['stats'])['due'])}'),
                trailing: AppChip(l.enumLabel('partnerStatus', str(p['status'])), tone: str(p['status']) == 'ACTIVE' ? ChipTone.green : ChipTone.red),
                onTap: () async {
                  await openPage<void>(context, PartnerDetailScreen(id: str(p['_id'])));
                  reload();
                },
              ),
            ),
        ]),
      ),
    );
  }
}

class PartnerDetailScreen extends ConsumerStatefulWidget {
  const PartnerDetailScreen({super.key, required this.id});
  final String id;
  @override
  ConsumerState<PartnerDetailScreen> createState() => _PartnerDetailState();
}

class _PartnerDetailState extends ConsumerState<PartnerDetailScreen> {
  int _v = 0;
  void _reload() => setState(() => _v++);

  Future<void> _register() async {
    final l = context.l10n;
    try {
      final projects = await _options(ref, '/projects', (x) => str(x['name']));
      if (!mounted) return;
      final f = await showFormSheet(context, title: l.t('partner.registerBuyer'), note: l.t('partner.protectionExplained'), submitLabel: l.t('partner.register'), fields: [
        FormFieldSpec('projectId', l.t('nav.projects'), kind: FieldKind.select, required: true, options: projects),
        FormFieldSpec('name', l.t('proj.buyer'), required: true),
        FormFieldSpec('mobileNumber', l.t('common.mobile'), required: true, ltr: true),
      ]);
      if (f == null || !mounted) return;
      if (await runAction(context, () => apiOf(ref).post<Object?>('/partners/${widget.id}/leads', f), done: l.t('partner.registered'))) _reload();
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  Future<void> _portal(Json p) async {
    final l = context.l10n;
    try {
      final r = await apiOf(ref).post<Json>('/partners/${widget.id}/portal');
      final url = str(r['url']);
      await SharePlus.instance.share(ShareParams(text: l.t('partner.portalMessage', {'name': str(p['name']), 'url': url})));
      _reload();
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Scaffold(
      appBar: AppBar(title: Text(l.t('partner.title')), actions: [IconButton(icon: const Icon(Icons.person_add_alt_1_outlined), tooltip: l.t('partner.registerBuyer'), onPressed: _register)]),
      body: OnlineView<Json>(
        key: ValueKey(_v),
        load: () => apiOf(ref).get<Json>('/partners/${widget.id}'),
        builder: (context, p, _) {
          final leads = listOf(p['leads']);
          final units = listOf(p['units']);
          return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(str(p['name']), style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                Text([str(p['partnerNo']), str(p['firmName']), str(p['mobileNumber'])].where((s) => s.isNotEmpty).join(' · '), style: Theme.of(context).textTheme.bodySmall),
                const SizedBox(height: 10),
                Text(l.t('partner.portalHint'), style: Theme.of(context).textTheme.bodySmall),
                const SizedBox(height: 8),
                AppButton(label: p['hasPortal'] == true ? l.t('partner.newLink') : l.t('partner.createLink'), icon: Icons.share_outlined, outlined: true, expand: true, onPressed: () => _portal(p)),
              ]),
            ),
            SectionHeader(l.t('partner.leads')),
            if (leads.isEmpty) Text(l.t('partner.noLeads'), style: Theme.of(context).textTheme.bodySmall),
            for (final x in leads)
              Card(
                child: ListTile(
                  title: Text(str(x['name'])),
                  subtitle: Text('${refName(x['projectId'])} · ${l.t('partner.protectedUntil', {'date': day(context, x['protectedUntil'])})}'),
                  trailing: AppChip(l.enumLabel('partnerLeadStatus', str(x['status'])), tone: str(x['status']) == 'BOOKED' ? ChipTone.green : ChipTone.blue),
                  onTap: str(x['status']) != 'REGISTERED'
                      ? null
                      : () async {
                          if (await runAction(context, () => apiOf(ref).patch<Object?>('/partner-leads/${str(x['_id'])}', {'status': 'VISITED'}), done: l.t('partner.markVisited'))) _reload();
                        },
                ),
              ),
            SectionHeader(l.t('partner.bookingsAndCommission')),
            if (units.isEmpty) Text(l.t('partner.noBookings'), style: Theme.of(context).textTheme.bodySmall),
            for (final u in units)
              Card(
                child: ListTile(
                  title: Text('${refName(u['projectId'])} · ${unitName(u)}'),
                  subtitle: Text('${refName(u['holderId'])} · ${money(context, mapOf(u['booking'])['agreedPrice'])}'),
                  trailing: u['partnerCommission'] == null ? null : AppChip('${money(context, mapOf(u['partnerCommission'])['amount'])} · ${l.enumLabel('payoutStatusPartner', str(mapOf(u['partnerCommission'])['status']))}', tone: str(mapOf(u['partnerCommission'])['status']) == 'PAID' ? ChipTone.green : ChipTone.amber),
                ),
              ),
            Padding(padding: const EdgeInsets.only(top: 8), child: Text(l.t('partner.payFromUnit'), style: Theme.of(context).textTheme.bodySmall)),
          ]);
        },
      ),
    );
  }
}

// ═════════════ Maintenance ═════════════

class MaintenanceScreen extends ConsumerStatefulWidget {
  const MaintenanceScreen({super.key});
  @override
  ConsumerState<MaintenanceScreen> createState() => _MaintenanceState();
}

class _MaintenanceState extends ConsumerState<MaintenanceScreen> {
  int _v = 0;
  String _filter = 'open';

  Future<void> _addTicket() async {
    final l = context.l10n;
    try {
      final props = await _options(ref, '/properties', (x) => '${str(x['propertyId'])} · ${str(x['society'])}');
      final vendors = await _options(ref, '/vendors', (x) => str(x['name']), query: {'active': true});
      if (!mounted) return;
      final f = await showFormSheet(context, title: l.t('mnt.add'), fields: [
        FormFieldSpec('propertyId', l.t('nav.properties'), kind: FieldKind.select, options: props),
        FormFieldSpec('title', l.t('mnt.problem'), required: true),
        FormFieldSpec('description', l.t('mnt.details'), kind: FieldKind.multiline),
        FormFieldSpec('category', l.t('mnt.category'), kind: FieldKind.select, initial: 'GENERAL', options: {for (final c in _categories) c: l.enumLabel('maintenanceCategory', c)}),
        FormFieldSpec('priority', l.t('mnt.priority'), kind: FieldKind.select, initial: 'NORMAL', options: {for (final p in _priorities) p: l.enumLabel('maintenancePriority', p)}),
        FormFieldSpec('vendorId', l.t('mnt.vendor'), kind: FieldKind.select, options: vendors),
        FormFieldSpec('reporterName', l.t('mnt.reporter')),
        FormFieldSpec('estimatedCost', l.t('mnt.estimate'), kind: FieldKind.number),
        FormFieldSpec('chargeTo', l.t('mnt.chargeTo'), kind: FieldKind.select, initial: 'OWNER', options: {for (final c in _chargeTo) c: l.enumLabel('maintenanceChargeTo', c)}),
      ]);
      if (f == null || !mounted) return;
      if (await runAction(context, () => apiOf(ref).post<Object?>('/maintenance', f), done: l.t('mnt.created'))) setState(() => _v++);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  Future<void> _addVendor() async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: l.t('mnt.addVendor'), fields: [
      FormFieldSpec('name', l.t('common.name'), required: true),
      FormFieldSpec('companyName', l.t('mnt.company')),
      FormFieldSpec('mobileNumber', l.t('common.mobile'), required: true, ltr: true),
      FormFieldSpec('trade', l.t('mnt.trades'), kind: FieldKind.select, required: true, options: {for (final c in _categories) c: l.enumLabel('maintenanceCategory', c)}),
      FormFieldSpec('city', l.t('proj.city')),
    ]);
    if (f == null || !mounted) return;
    final trade = f.remove('trade');
    if (await runAction(context, () => apiOf(ref).post<Object?>('/vendors', {...f, 'trades': [trade]}))) setState(() => _v++);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final manage = ref.watch(authProvider).can('maintenance:manage');
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: Text(l.t('mnt.title')),
          bottom: TabBar(tabs: [Tab(text: l.t('mnt.tickets')), Tab(text: l.t('mnt.vendors'))]),
        ),
        floatingActionButton: manage ? Builder(builder: (c) => FloatingActionButton(tooltip: l.t('mnt.add'), onPressed: () => DefaultTabController.of(c).index == 0 ? _addTicket() : _addVendor(), child: const Icon(Icons.add))) : null,
        body: TabBarView(children: [
          OnlineView<(Json, List<Json>)>(
            key: ValueKey('t$_v$_filter'),
            load: () async {
              final api = apiOf(ref);
              final summary = await api.get<Json>('/maintenance/summary');
              final items = (await api.page('/maintenance', query: {'limit': 100, if (_filter == 'open') 'open': 'true', if (_filter == 'overdue') 'overdue': 'true'})).items;
              return (summary, items);
            },
            builder: (context, data, reload) {
              final (s, items) = data;
              return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
                Row(children: [
                  Expanded(child: _stat(context, '${numOf(s['open'])}', l.t('mnt.open'), null)),
                  Expanded(child: _stat(context, '${numOf(s['overdue'])}', l.t('mnt.overdue'), const Color(0xFFDC2626))),
                  Expanded(child: _stat(context, money(context, s['closed90d']), l.t('mnt.cost90'), null)),
                ]),
                const SizedBox(height: 8),
                Wrap(spacing: 8, children: [
                  for (final f in const ['open', 'overdue', 'all'])
                    ChoiceChip(label: Text(f == 'open' ? l.t('mnt.openOnly') : f == 'overdue' ? l.t('mnt.overdueOnly') : l.t('common.all')), selected: _filter == f, onSelected: (_) => setState(() => _filter = f)),
                ]),
                const SizedBox(height: 8),
                if (items.isEmpty) AppEmptyState(title: l.t('mnt.empty'), hint: l.t('mnt.emptyHint'), icon: Icons.build_outlined),
                for (final t in items)
                  Card(
                    child: ListTile(
                      title: Text(str(t['title'])),
                      subtitle: Text('${str(t['ticketNo'])} · ${l.enumLabel('maintenanceCategory', str(t['category']))} · ${l.t('mnt.due')}: ${day(context, t['dueAt'])}'),
                      trailing: AppChip(l.enumLabel('maintenanceStatus', str(t['status'])), tone: _openTickets.contains(str(t['status'])) ? (str(t['priority']) == 'URGENT' ? ChipTone.red : ChipTone.amber) : ChipTone.green),
                      onTap: () async {
                        await openPage<void>(context, TicketScreen(id: str(t['_id'])));
                        reload();
                      },
                    ),
                  ),
              ]);
            },
          ),
          OnlineView<List<Json>>(
            key: ValueKey('v$_v'),
            load: () async => (await apiOf(ref).page('/vendors', query: {'limit': 100})).items,
            builder: (context, items, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
              if (items.isEmpty) AppEmptyState(title: l.t('mnt.noVendors'), hint: l.t('mnt.noVendorsHint'), icon: Icons.handyman_outlined),
              for (final v in items)
                Card(
                  child: ListTile(
                    title: Text(str(v['name'])),
                    subtitle: Text('${(v['trades'] as List? ?? const []).map((x) => l.enumLabel('maintenanceCategory', '$x')).join(', ')} · ${str(v['mobileNumber'])}'),
                    trailing: v['rating'] == null ? null : AppChip('★ ${numOf(v['rating'])}', tone: ChipTone.amber),
                  ),
                ),
            ]),
          ),
        ]),
      ),
    );
  }
}

class TicketScreen extends ConsumerStatefulWidget {
  const TicketScreen({super.key, required this.id});
  final String id;
  @override
  ConsumerState<TicketScreen> createState() => _TicketState();
}

class _TicketState extends ConsumerState<TicketScreen> {
  int _v = 0;
  String get _base => '/maintenance/${widget.id}';

  Future<void> _act(Future<Object?> Function() a, {String? done}) async {
    if (await runAction(context, a, done: done)) setState(() => _v++);
  }

  Future<void> _close(Json t) async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: l.t('mnt.closeJob'), note: l.t('mnt.closeHint'), fields: [
      FormFieldSpec('actualCost', l.t('mnt.actual'), kind: FieldKind.number, initial: t['estimatedCost']),
      FormFieldSpec('chargeTo', l.t('mnt.chargeTo'), kind: FieldKind.select, initial: str(t['chargeTo']), options: {for (final c in _chargeTo) c: l.enumLabel('maintenanceChargeTo', c)}),
      FormFieldSpec('method', l.t('finance.method'), kind: FieldKind.select, initial: 'CASH', options: {for (final m in _paymentMethods) m: l.enumLabel('paymentMethod', m)}),
      if (t['vendorId'] != null) FormFieldSpec('vendorRating', l.t('mnt.rateVendor'), kind: FieldKind.select, options: {for (final n in const ['5', '4', '3', '2', '1']) n: '★' * int.parse(n)}),
      FormFieldSpec('note', l.t('mnt.closingNote'), kind: FieldKind.multiline),
    ]);
    if (f == null || !mounted) return;
    if (f['vendorRating'] != null) f['vendorRating'] = int.parse('${f['vendorRating']}');
    await _act(() => apiOf(ref).post<Object?>('$_base/close', f), done: l.t('mnt.closed'));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final manage = ref.watch(authProvider).can('maintenance:manage');
    const next = {
      'OPEN': ['IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CANCELLED'],
      'ASSIGNED': ['IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CANCELLED'],
      'IN_PROGRESS': ['ON_HOLD', 'RESOLVED', 'CANCELLED'],
      'ON_HOLD': ['IN_PROGRESS', 'RESOLVED', 'CANCELLED'],
      'RESOLVED': ['IN_PROGRESS'],
    };
    return Scaffold(
      appBar: AppBar(title: Text(l.t('mnt.ticket'))),
      body: OnlineView<Json>(
        key: ValueKey(_v),
        load: () => apiOf(ref).get<Json>(_base),
        builder: (context, t, _) {
          final s = str(t['status']);
          final open = !['CLOSED', 'CANCELLED'].contains(s);
          return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(str(t['title']), style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 6),
                Wrap(spacing: 6, children: [
                  AppChip(l.enumLabel('maintenanceStatus', s), tone: open ? ChipTone.amber : ChipTone.green),
                  AppChip(l.enumLabel('maintenancePriority', str(t['priority'])), tone: str(t['priority']) == 'URGENT' ? ChipTone.red : ChipTone.blue),
                  AppChip(l.enumLabel('maintenanceCategory', str(t['category']))),
                ]),
                if (str(t['description']).isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(str(t['description']))),
                const SizedBox(height: 8),
                InfoRow('#', str(t['ticketNo']), ltr: true),
                if (refName(t['propertyId']).isNotEmpty) InfoRow(l.t('nav.properties'), refName(t['propertyId'])),
                InfoRow(l.t('mnt.reportedBy'), '${l.enumLabel('maintenanceReporter', str(t['reportedBy']))} ${str(t['reporterName'])}'),
                if (refName(t['vendorId']).isNotEmpty) InfoRow(l.t('mnt.vendor'), '${refName(t['vendorId'])} · ${t['vendorId'] is Map ? str((t['vendorId'] as Map)['mobileNumber']) : ''}'),
                InfoRow(l.t('mnt.due'), day(context, t['dueAt'])),
                InfoRow(l.t('mnt.chargeTo'), l.enumLabel('maintenanceChargeTo', str(t['chargeTo']))),
                if (t['actualCost'] != null) InfoRow(l.t('mnt.actual'), money(context, t['actualCost']), ltr: true),
              ]),
            ),
            if (manage && open) ...[
              const SizedBox(height: 10),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final n in next[s] ?? const <String>[]) AppButton(label: l.t('mnt.to.$n'), outlined: true, onPressed: () => _act(() => apiOf(ref).patch<Object?>(_base, {'status': n}))),
                AppButton(label: l.t('mnt.closeJob'), icon: Icons.check, onPressed: () => _close(t)),
                AppButton(
                  label: l.t('mnt.addUpdate'),
                  outlined: true,
                  onPressed: () async {
                    final text = await promptText(context, title: l.t('mnt.updates'), label: l.t('mnt.showReporter'), maxLines: 3);
                    if (text != null && text.trim().isNotEmpty) await _act(() => apiOf(ref).post<Object?>('$_base/comments', {'text': text.trim(), 'public': true}));
                  },
                ),
              ]),
            ],
            SectionHeader(l.t('mnt.updates')),
            if (listOf(t['comments']).isEmpty) Text(l.t('mnt.noUpdates'), style: Theme.of(context).textTheme.bodySmall),
            for (final c in listOf(t['comments']))
              Card(child: ListTile(title: Text(str(c['text'])), subtitle: Text('${day(context, c['at'])} · ${c['public'] == true ? l.t('mnt.visibleToReporter') : l.t('mnt.internal')}'))),
          ]);
        },
      ),
    );
  }
}
