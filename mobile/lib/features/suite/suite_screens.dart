import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Enterprise-suite screens of the release preview (sales desk, books, commissions, procurement,
/// handover, land bank, inbox, calendar, marketplace desk, team hub, report builder).
/// They show sample data from assets/suite/suite.json (made by tools/preview/suite-mobile.mjs);
/// the real data comes from the API in releases 3 and 4.
class Suite {
  static Future<Map<String, dynamic>>? _data;
  static Future<Map<String, dynamic>> load() =>
      _data ??= rootBundle.loadString('assets/suite/suite.json').then((t) => jsonDecode(t) as Map<String, dynamic>);

  /// Menu entries: key, title, permission needed ('' = everyone, '!perm' = only members without it), icon, colour.
  static const menu = <(String, String, String, IconData, Color)>[
    ('network', 'Agents & allocation', 'partners:manage', Icons.handshake_rounded, Color(0xFF059669)),
    ('my-builders', 'Builders I sell for', '!deals:read_all', Icons.apartment_rounded, Color(0xFF0EA5E9)),
    ('inbox', 'Inbox', 'clients:read', Icons.inbox_rounded, Color(0xFF0891B2)),
    ('calendar', 'Team calendar', '', Icons.calendar_month_rounded, Color(0xFF4F46E5)),
    ('sales-desk', 'Sales desk', 'projects:read', Icons.storefront_rounded, Color(0xFF2563EB)),
    ('commissions', 'Commissions', 'deals:read_all', Icons.percent_rounded, Color(0xFF7C3AED)),
    ('books', 'Accounts & books', 'finance:read', Icons.calculate_rounded, Color(0xFF059669)),
    ('procurement', 'Procurement', 'construction:read', Icons.local_shipping_rounded, Color(0xFFEA580C)),
    ('handover', 'Possession & handover', 'projects:read', Icons.vpn_key_rounded, Color(0xFFD97706)),
    ('land', 'Land bank', 'projects:read', Icons.map_rounded, Color(0xFF16A34A)),
    ('marketplace-desk', 'Marketplace desk', 'properties:read', Icons.sell_rounded, Color(0xFFE11D48)),
    ('team-hub', 'Team hub', 'members:read', Icons.emoji_events_rounded, Color(0xFFCA8A04)),
    ('report-builder', 'Report builder', 'reports:read', Icons.bar_chart_rounded, Color(0xFF4F46E5)),
  ];
}

/// KPI colour: the row's tone when it has one, otherwise a spectrum hue by position.
Color _kpiColor(BuildContext context, String? tone, int i) {
  if (tone != null && tone.isNotEmpty) return _tone(context, tone);
  const hues = [Color(0xFF2563EB), Color(0xFF059669), Color(0xFFD97706), Color(0xFF0284C7), Color(0xFF65A30D)];
  return hues[i % hues.length];
}

Color _tone(BuildContext context, String? tone) {
  final scheme = Theme.of(context).colorScheme;
  switch (tone) {
    case 'good':
      return const Color(0xFF059669);
    case 'warn':
      return const Color(0xFFD97706);
    case 'bad':
      return const Color(0xFFDC2626);
    case 'brand':
      return scheme.primary;
    default:
      return scheme.onSurfaceVariant;
  }
}

void _notSaved(BuildContext context, String what) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(
    content: Text('$what · preview: nothing is saved until release 3'),
    behavior: SnackBarBehavior.floating,
  ));
}

class SuiteModuleScreen extends StatelessWidget {
  const SuiteModuleScreen({super.key, required this.moduleKey});
  final String moduleKey;

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Map<String, dynamic>>(
      future: Suite.load(),
      builder: (context, snap) {
        if (snap.hasError) {
          return Scaffold(appBar: AppBar(), body: const Center(child: Text('Sample data is missing from this build.')));
        }
        if (!snap.hasData) return Scaffold(appBar: AppBar(), body: const Center(child: CircularProgressIndicator()));
        final modules = (snap.data!['modules'] as List).cast<Map<String, dynamic>>();
        final m = modules.firstWhere((x) => x['key'] == moduleKey, orElse: () => modules.first);
        final tabs = (m['tabs'] as List).cast<Map<String, dynamic>>();
        final kpis = (m['kpis'] as List).cast<List<dynamic>>();
        final action = m['action'] as String? ?? 'New';
        return DefaultTabController(
          length: tabs.length,
          child: Scaffold(
            appBar: AppBar(
              title: Text(m['title'] as String),
              bottom: tabs.length > 1
                  ? TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [for (final t in tabs) Tab(text: t['title'] as String)])
                  : null,
            ),
            floatingActionButton: FloatingActionButton.extended(
              heroTag: 'suite-$moduleKey',
              onPressed: () => _notSaved(context, action),
              icon: const Icon(Icons.add_rounded),
              label: Text(action),
            ),
            body: TabBarView(children: [
              for (var i = 0; i < tabs.length; i++)
                _TabBody(tab: tabs[i], header: i == 0 ? _Header(subtitle: m['subtitle'] as String? ?? '', kpis: kpis) : null),
            ]),
          ),
        );
      },
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.subtitle, required this.kpis});
  final String subtitle;
  final List<List<dynamic>> kpis;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 4),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
            decoration: BoxDecoration(color: theme.colorScheme.primary.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
            child: Text('ENTERPRISE SUITE · NEW', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: theme.colorScheme.primary)),
          ),
        ]),
        const SizedBox(height: 8),
        Text(subtitle, style: theme.textTheme.bodySmall),
        const SizedBox(height: 12),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: 2.3,
          children: [
            for (final k in kpis)
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  gradient: LinearGradient(colors: [_kpiColor(context, k[2] as String?, kpis.indexOf(k)).withValues(alpha: 0.22), _kpiColor(context, k[2] as String?, kpis.indexOf(k)).withValues(alpha: 0.05)], begin: Alignment.topLeft, end: Alignment.bottomRight),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: _kpiColor(context, k[2] as String?, kpis.indexOf(k)).withValues(alpha: 0.35)),
                ),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
                  Text((k[0] as String).toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.labelSmall),
                  const SizedBox(height: 4),
                  Text(k[1] as String,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800, color: _kpiColor(context, k[2] as String?, kpis.indexOf(k)))),
                ]),
              ),
          ],
        ),
      ]),
    );
  }
}

class _TabBody extends StatelessWidget {
  const _TabBody({required this.tab, this.header});
  final Map<String, dynamic> tab;
  final Widget? header;

  @override
  Widget build(BuildContext context) {
    final grid = (tab['grid'] as List?)?.cast<Map<String, dynamic>>();
    final rows = (tab['rows'] as List?)?.cast<Map<String, dynamic>>() ?? const <Map<String, dynamic>>[];
    return ListView(
      padding: const EdgeInsets.only(bottom: 100),
      children: [
        if (header != null) header!,
        if (grid != null) _UnitGrid(units: grid),
        if (grid == null && rows.isEmpty) const Padding(padding: EdgeInsets.all(32), child: Center(child: Text('Nothing scheduled.'))),
        for (final r in rows) _RowTile(row: r),
      ],
    );
  }
}

class _RowTile extends StatelessWidget {
  const _RowTile({required this.row});
  final Map<String, dynamic> row;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final heading = row['h'] == true;
    final badge = row['b'] as String? ?? '';
    final value = row['v'] as String? ?? '';
    final sub = row['s'] as String? ?? '';
    final progress = (row['p'] as num?)?.toDouble();
    final detail = (row['d'] as List?)?.cast<List<dynamic>>() ?? const <List<dynamic>>[];
    final color = _tone(context, row['tone'] as String?);
    return Column(children: [
      ListTile(
        onTap: () => _showDetail(context, row, detail),
        title: Text(row['t'] as String, style: TextStyle(fontWeight: heading ? FontWeight.w800 : FontWeight.w600)),
        subtitle: sub.isEmpty && progress == null
            ? null
            : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (sub.isNotEmpty) Text(sub, maxLines: 2, overflow: TextOverflow.ellipsis),
                if (progress != null) ...[
                  const SizedBox(height: 6),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(value: progress.clamp(0.0, 1.0), minHeight: 5),
                  ),
                ],
              ]),
        trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
          if (value.isNotEmpty) Text(value, style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w700)),
          if (badge.isNotEmpty)
            Container(
              margin: const EdgeInsets.only(top: 4),
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
              child: Text(badge, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: color)),
            ),
        ]),
      ),
      Divider(height: 1, indent: 16, color: theme.colorScheme.outlineVariant.withValues(alpha: 0.5)),
    ]);
  }
}

void _showDetail(BuildContext context, Map<String, dynamic> row, List<List<dynamic>> detail) {
  final lines = <List<dynamic>>[
    if ((row['s'] as String? ?? '').isNotEmpty) ['Details', row['s']],
    if ((row['v'] as String? ?? '').isNotEmpty) ['Amount / value', row['v']],
    if ((row['b'] as String? ?? '').isNotEmpty) ['Status', row['b']],
    ...detail,
  ];
  showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(row['t'] as String, style: Theme.of(ctx).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 12),
          for (final l in lines)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 5),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SizedBox(width: 130, child: Text('${l[0]}', style: Theme.of(ctx).textTheme.bodySmall)),
                Expanded(child: Text('${l[1]}', style: const TextStyle(fontWeight: FontWeight.w600))),
              ]),
            ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: () {
                Navigator.of(ctx).pop();
                _notSaved(context, 'Update');
              },
              child: const Text('Update'),
            ),
          ),
        ]),
      ),
    ),
  );
}

class _UnitGrid extends StatelessWidget {
  const _UnitGrid({required this.units});
  final List<Map<String, dynamic>> units;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: GridView.count(
        crossAxisCount: 6,
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        mainAxisSpacing: 6,
        crossAxisSpacing: 6,
        children: [
          for (final u in units)
            InkWell(
              borderRadius: BorderRadius.circular(8),
              onTap: () => _showDetail(
                context,
                {'t': 'Unit ${u['n']}', 'b': '', 's': '', 'v': ''},
                (u['d'] as List).cast<List<dynamic>>(),
              ),
              child: Container(
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: _tone(context, u['tone'] as String?).withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: _tone(context, u['tone'] as String?).withValues(alpha: 0.4)),
                ),
                child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Text('${u['n']}', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800)),
                  Text('${u['s']}', style: const TextStyle(fontSize: 9)),
                ]),
              ),
            ),
        ],
      ),
    );
  }
}
