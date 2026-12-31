import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/config/env.dart';
import '../../core/l10n/app_localizations.dart';
import '../../core/preview/preview_server.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/app_widgets.dart';

/// Customer self-service for buyers, sellers, owners and tenants: the same secure portal link the
/// agency sends (…/portal/<token>), opened natively in the app. No account needed; the token only
/// shows that person's own bookings, payment schedules, leases, deals and requests.

/// Extracts the portal token from a pasted link or a bare token.
String? portalTokenFrom(String input) {
  final s = input.trim();
  if (s.isEmpty) return null;
  final m = RegExp(r'/portal/([A-Za-z0-9_-]{16,})').firstMatch(s);
  if (m != null) return m.group(1);
  return RegExp(r'^[A-Za-z0-9_-]{16,}$').hasMatch(s) ? s : null;
}

final Dio _public = Dio(BaseOptions(baseUrl: Env.api, connectTimeout: const Duration(seconds: 20), receiveTimeout: const Duration(seconds: 30)))
  ..httpClientAdapter = Preview.enabled ? PreviewServer() : HttpClientAdapter();

Future<Map<String, dynamic>> _get(String path) async {
  final r = await _public.get<Map<String, dynamic>>(path);
  return (r.data?['data'] as Map?)?.cast<String, dynamic>() ?? <String, dynamic>{};
}

Future<void> _post(String path, Map<String, dynamic> body) => _public.post<Object?>(path, data: body);

/// Entry: paste the link the agency sent (or open it from the message).
class PortalEntryScreen extends StatefulWidget {
  const PortalEntryScreen({super.key, this.token});
  final String? token;
  @override
  State<PortalEntryScreen> createState() => _PortalEntryState();
}

class _PortalEntryState extends State<PortalEntryScreen> {
  final _input = TextEditingController();
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.token != null) _input.text = widget.token!;
  }

  void _open() {
    final t = portalTokenFrom(_input.text);
    if (t == null) {
      setState(() => _error = context.l10n.t('portalApp.invalid'));
      return;
    }
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PortalScreen(token: t)));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    if (widget.token != null && portalTokenFrom(widget.token!) != null) return PortalScreen(token: portalTokenFrom(widget.token!)!);
    return Scaffold(
      appBar: AppBar(title: Text(l.t('portalApp.title'))),
      body: ListView(padding: const EdgeInsets.all(20), children: [
        Text(l.t('portalApp.intro')),
        const SizedBox(height: 16),
        TextField(controller: _input, textDirection: TextDirection.ltr, decoration: InputDecoration(labelText: l.t('portalApp.link'), errorText: _error, border: const OutlineInputBorder())),
        const SizedBox(height: 12),
        FilledButton(onPressed: _open, child: Text(l.t('portalApp.open'))),
      ]),
    );
  }
}

class PortalScreen extends StatefulWidget {
  const PortalScreen({super.key, required this.token});
  final String token;
  @override
  State<PortalScreen> createState() => _PortalState();
}

class _PortalState extends State<PortalScreen> {
  late Future<Map<String, dynamic>> _future = _get('/public/portal/${widget.token}');

  void _reload() => setState(() => _future = _get('/public/portal/${widget.token}'));

  Future<void> _message() async {
    final l = context.l10n;
    final c = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.t('portalApp.message')),
        content: TextField(controller: c, minLines: 3, maxLines: 6),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l.t('common.cancel'))), FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l.t('portalApp.send')))],
      ),
    );
    if (ok != true || c.text.trim().length < 2 || !mounted) return;
    try {
      await _post('/public/portal/${widget.token}/requests', {'message': c.text.trim()});
      if (mounted) showMessage(context, l.t('portalApp.sent'));
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  Future<void> _maintenance(String? leaseId) async {
    final l = context.l10n;
    final title = TextEditingController();
    final desc = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.t('portalApp.maintenance')),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: title, decoration: InputDecoration(labelText: l.t('portalApp.problem'))),
          TextField(controller: desc, minLines: 2, maxLines: 5, decoration: InputDecoration(labelText: l.t('portalApp.details'))),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l.t('common.cancel'))), FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l.t('portalApp.send')))],
      ),
    );
    if (ok != true || title.text.trim().length < 3 || !mounted) return;
    try {
      await _post('/public/portal/${widget.token}/maintenance', {'title': title.text.trim(), if (desc.text.trim().isNotEmpty) 'description': desc.text.trim(), 'leaseId': ?leaseId});
      if (mounted) showMessage(context, l.t('portalApp.sent'));
      _reload();
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final lang = l.locale.languageCode;
    String money(Object? v) => formatPkr(v is num ? v : num.tryParse('$v') ?? 0, urdu: l.isRtl);
    String date(Object? v) => formatDate(v == null ? null : DateTime.tryParse('$v')?.toLocal(), locale: lang);
    List<Map<String, dynamic>> list(Object? v) => ((v as List?) ?? const []).whereType<Map>().map((e) => e.cast<String, dynamic>()).toList();

    return Scaffold(
      appBar: AppBar(title: Text(l.t('portalApp.title')), actions: [IconButton(tooltip: l.t('portalApp.message'), onPressed: _message, icon: const Icon(Icons.chat_bubble_outline))]),
      body: FutureBuilder<Map<String, dynamic>>(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) return const AppLoader();
          if (snap.hasError) return AppErrorState(error: snap.error!, onRetry: _reload);
          final d = snap.data!;
          final business = (d['business'] as Map?)?.cast<String, dynamic>() ?? {};
          final party = (d['party'] as Map?)?.cast<String, dynamic>() ?? {};
          final plans = list(d['installmentPlans']);
          final leases = list(d['leases']);
          final units = list(d['units']);
          final deals = list(d['deals']);
          final tickets = list(d['tickets']);
          final properties = list(d['properties']);
          Widget section(String title, List<Widget> children) => children.isEmpty
              ? const SizedBox.shrink()
              : Padding(padding: const EdgeInsets.only(top: 16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)), ...children]));
          return RefreshIndicator(
            onRefresh: () async => _reload(),
            child: ListView(padding: const EdgeInsets.all(16), children: [
              Text(l.t('portalApp.hello', {'name': '${party['fullName'] ?? ''}'}), style: Theme.of(context).textTheme.headlineSmall),
              Text('${business['name'] ?? ''}', style: Theme.of(context).textTheme.bodyMedium),
              Wrap(spacing: 8, children: [
                if (business['phone'] != null) ActionChip(avatar: const Icon(Icons.call, size: 18), label: Text('${business['phone']}'), onPressed: () => launchUrl(Uri.parse('tel:${business['phone']}'))),
                if (business['whatsapp'] != null) ActionChip(avatar: const Icon(Icons.chat, size: 18), label: const Text('WhatsApp'), onPressed: () => launchUrl(Uri.parse('https://wa.me/${'${business['whatsapp']}'.replaceAll(RegExp(r'[^0-9]'), '')}'), mode: LaunchMode.externalApplication)),
              ]),
              section(l.t('portalApp.units'), [
                for (final u in units)
                  Card(child: ListTile(title: Text('${(u['project'] as Map?)?['name'] ?? ''} · ${u['unit'] ?? ''}'), subtitle: Text('${u['status'] ?? ''}${u['fileNo'] != null ? ' · ${u['fileNo']}' : ''} · ${money(u['price'])}'))),
              ]),
              section(l.t('portalApp.payments'), [
                for (final p in plans)
                  Card(
                    child: ExpansionTile(
                      title: Text('${p['planNo'] ?? ''} · ${p['title'] ?? ''}'),
                      subtitle: Text('${l.t('portalApp.outstanding')}: ${money(p['outstanding'])}${(p['overdueAmount'] ?? 0) is num && (p['overdueAmount'] as num) > 0 ? ' · ${l.t('portalApp.overdue')}: ${money(p['overdueAmount'])}' : ''}'),
                      children: [
                        for (final i in list(p['items']))
                          ListTile(dense: true, title: Text('${i['label'] ?? ''}'), subtitle: Text(date(i['dueDate'])), trailing: Text('${money(i['amount'])} · ${i['status'] ?? ''}')),
                      ],
                    ),
                  ),
              ]),
              section(l.t('portalApp.leases'), [
                for (final ls in leases)
                  Card(
                    child: ListTile(
                      title: Text('${ls['leaseNo'] ?? ''} · ${ls['property'] ?? ''}'),
                      subtitle: Text('${money(ls['monthlyRent'])} / ${l.t('portalApp.month')}${ls['nextDue'] != null ? ' · ${l.t('portalApp.nextDue')}: ${date((ls['nextDue'] as Map?)?['dueDate'] ?? ls['nextDue'])}' : ''}'),
                      trailing: IconButton(tooltip: l.t('portalApp.maintenance'), icon: const Icon(Icons.build_outlined), onPressed: () => _maintenance('${ls['_id']}')),
                    ),
                  ),
              ]),
              section(l.t('portalApp.deals'), [
                for (final dl in deals) Card(child: ListTile(title: Text('${dl['dealNo'] ?? ''} · ${dl['property'] ?? ''}'), subtitle: Text('${dl['stage'] ?? ''} · ${money(dl['price'])}'))),
              ]),
              section(l.t('portalApp.properties'), [
                for (final pr in properties) Card(child: ListTile(title: Text('${pr['ref'] ?? ''} · ${pr['location'] ?? ''}'), subtitle: Text('${pr['status'] ?? ''} · ${money(pr['askingPrice'])} · ${pr['views'] ?? 0} views'))),
              ]),
              section(l.t('portalApp.requests'), [
                for (final t in tickets) Card(child: ListTile(title: Text('${t['ticketNo'] ?? ''} · ${t['title'] ?? ''}'), subtitle: Text('${t['status'] ?? ''}'))),
              ]),
              const SizedBox(height: 24),
              OutlinedButton.icon(onPressed: () => _maintenance(null), icon: const Icon(Icons.build_outlined), label: Text(l.t('portalApp.maintenance'))),
              const SizedBox(height: 8),
              OutlinedButton.icon(onPressed: _message, icon: const Icon(Icons.chat_bubble_outline), label: Text(l.t('portalApp.message'))),
            ]),
          );
        },
      ),
    );
  }
}

// ═════════════ App version policy ═════════════

/// Build number of this app, passed by the release pipeline (--dart-define=APP_BUILD=<run number>).
const appBuild = int.fromEnvironment('APP_BUILD', defaultValue: 0);

enum VersionStatus { ok, updateAvailable, updateRequired }

/// Compares this build with the server policy. Unknown local builds (0, developer builds) are never blocked.
VersionStatus versionStatus(int build, int minBuild, int latestBuild) {
  if (build <= 0) return VersionStatus.ok;
  if (minBuild > 0 && build < minBuild) return VersionStatus.updateRequired;
  if (latestBuild > 0 && build < latestBuild) return VersionStatus.updateAvailable;
  return VersionStatus.ok;
}

/// Wraps the app: blocks builds older than the platform's minimum and offers newer ones
/// (Control Center → Settings → Mobile app versions). Network failures never block the app.
class VersionGate extends StatefulWidget {
  const VersionGate({super.key, required this.child});
  final Widget child;
  @override
  State<VersionGate> createState() => _VersionGateState();
}

class _VersionGateState extends State<VersionGate> {
  VersionStatus _status = VersionStatus.ok;
  String? _url;
  String? _notes;
  bool _dismissed = false;

  @override
  void initState() {
    super.initState();
    _check();
  }

  Future<void> _check() async {
    try {
      final d = await _get('/public/app-version');
      final s = versionStatus(appBuild, (d['minBuild'] as num?)?.toInt() ?? 0, (d['latestBuild'] as num?)?.toInt() ?? 0);
      if (mounted) setState(() {
        _status = s;
        _url = d['downloadUrl'] as String?;
        _notes = d['releaseNotes'] as String?;
      });
    } catch (_) {
      // Offline or older server: keep working.
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_status == VersionStatus.ok || (_status == VersionStatus.updateAvailable && _dismissed)) return widget.child;
    final l = context.l10n;
    final required = _status == VersionStatus.updateRequired;
    final card = Material(
      color: Theme.of(context).colorScheme.surface,
      elevation: 6,
      borderRadius: BorderRadius.circular(16),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Icon(Icons.system_update_rounded, size: 40, color: Theme.of(context).colorScheme.primary),
          const SizedBox(height: 8),
          Text(required ? l.t('version.required') : l.t('version.available'), textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleMedium),
          if (_notes != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_notes!, textAlign: TextAlign.center)),
          const SizedBox(height: 16),
          if (_url != null) FilledButton(onPressed: () => launchUrl(Uri.parse(_url!), mode: LaunchMode.externalApplication), child: Text(l.t('version.update'))),
          if (!required) TextButton(onPressed: () => setState(() => _dismissed = true), child: Text(l.t('version.later'))),
        ]),
      ),
    );
    return Stack(children: [
      if (!required) widget.child,
      Positioned.fill(child: ColoredBox(color: Colors.black54, child: Center(child: Padding(padding: const EdgeInsets.all(24), child: card)))),
    ]);
  }
}
