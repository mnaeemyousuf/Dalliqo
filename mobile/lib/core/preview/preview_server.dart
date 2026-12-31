import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/services.dart' show rootBundle;

/// Release-preview build (`--dart-define=PREVIEW=true`): the app runs on recorded sample data
/// bundled in assets/preview, so it works with no server. Normal builds never touch this.
class Preview {
  static const enabled = bool.fromEnvironment('PREVIEW');
  static const password = 'Demo@2026';

  /// Who can sign in to the preview; each replays the data recorded for that kind of user.
  static const personas = <(String key, String email, String role)>[
    ('owner', 'owner@demo.stateown.com', 'Business owner'),
    ('family', 'family@demo.stateown.com', "Owner's family / partner"),
    ('manager', 'manager@demo.stateown.com', 'Office manager'),
    ('agent', 'agent@demo.stateown.com', 'Estate agent'),
    ('accounts', 'accounts@demo.stateown.com', 'Accountant'),
    ('viewer', 'viewer@demo.stateown.com', 'Read-only (investor / auditor)'),
    ('platform', 'platform@demo.stateown.com', 'Stateown Control Center'),
  ];

  static String personaFor(String email) {
    final e = email.trim().toLowerCase();
    final local = e.split('@').first;
    for (final p in personas) {
      if (p.$1 == local || p.$2 == e) return p.$1;
    }
    return 'owner';
  }
}

/// Answers the app's API calls from the bundled sample data. The signed-in persona travels in
/// the access token (`preview-<persona>`), so it survives app restarts like a real session.
class PreviewServer implements HttpClientAdapter {
  static final _cache = <String, Future<Map<String, dynamic>>>{};
  static Future<Map<String, dynamic>> _load(String name) => _cache[name] ??= rootBundle
      .loadString('assets/preview/$name.json')
      .then((t) => jsonDecode(t) as Map<String, dynamic>)
      .catchError((_) => <String, dynamic>{'__recordedAt': '1970-01-01T00:00:00Z'});

  static final _iso = RegExp(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$');
  static final _objectId = RegExp(r'[0-9a-f]{24}');

  /// Whole calendar days (Pakistan time) since recording, so "today" and "overdue" stay true.
  static int _shiftMs(String recordedAt) {
    int day(int t) => ((t + 5 * 3600000) / 86400000).floor();
    final rec = DateTime.tryParse(recordedAt)?.millisecondsSinceEpoch ?? DateTime.now().millisecondsSinceEpoch;
    return (day(DateTime.now().millisecondsSinceEpoch) - day(rec)) * 86400000;
  }

  static Object? _shift(Object? v, int ms) {
    if (ms == 0) return v;
    if (v is String) return _iso.hasMatch(v) ? DateTime.parse(v).add(Duration(milliseconds: ms)).toUtc().toIso8601String() : v;
    if (v is List) return v.map((e) => _shift(e, ms)).toList();
    if (v is Map) return v.map((k, e) => MapEntry(k, _shift(e, ms)));
    return v;
  }

  static Object? _find(Map<String, dynamic> all, String method, String path, String key) {
    final exact = all['$method $key'] ?? all['$method $path'];
    if (exact != null) return exact;
    final want = Uri.splitQueryString(key.contains('?') ? key.split('?')[1] : '');
    String? best;
    var bestScore = -1 << 30;
    for (final k in all.keys) {
      if (!k.startsWith('$method $path?')) continue;
      final have = Uri.splitQueryString(k.split('?')[1]);
      var score = 0;
      for (final n in {...want.keys, ...have.keys}) {
        final a = want[n], b = have[n];
        if (a == null || b == null) {
          score -= 1;
        } else if (a == b) {
          score += 2;
        } else if (_iso.hasMatch(a) && _iso.hasMatch(b)) {
          score += 1;
        } else {
          score -= 2;
        }
      }
      if (score > bestScore) {
        best = k;
        bestScore = score;
      }
    }
    if (best != null) return all[best];
    final shape = path.replaceAll(_objectId, ':id');
    if (shape != path) {
      for (final k in all.keys) {
        if (k.replaceAll(_objectId, ':id').split('?').first == '$method $shape') return all[k];
      }
    }
    return null;
  }

  static String _fakeId() {
    final r = Random();
    return List.generate(24, (_) => '0123456789abcdef'[r.nextInt(16)]).join();
  }

  ResponseBody _json(int status, Object body) =>
      ResponseBody.fromString(jsonEncode(body), status, headers: {Headers.contentTypeHeader: [Headers.jsonContentType]});

  @override
  Future<ResponseBody> fetch(RequestOptions o, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    await Future<void>.delayed(const Duration(milliseconds: 150));
    final method = o.method.toUpperCase();
    var path = o.uri.path.replaceFirst(RegExp(r'^/api'), '');
    final params = Map<String, String>.from(o.uri.queryParameters);
    final qs = (params.keys.toList()..sort()).map((k) => '$k=${params[k]}').join('&');
    final body = o.data is Map ? Map<String, dynamic>.from(o.data as Map) : <String, dynamic>{};
    final auth = (o.headers['Authorization'] ?? o.headers['authorization'] ?? '').toString();
    var persona = auth.startsWith('Bearer preview-') ? auth.substring('Bearer preview-'.length) : 'owner';

    if (method == 'POST' && path == '/auth/login') {
      persona = Preview.personaFor(body['email']?.toString() ?? '');
      final all = await _load(persona);
      final login = Map<String, dynamic>.from(all['POST /auth/login'] as Map);
      final data = Map<String, dynamic>.from(login['data'] as Map)
        ..['accessToken'] = 'preview-$persona'
        ..['refreshToken'] = 'preview-$persona';
      return _json(200, _shift({...login, 'data': data}, _shiftMs(all['__recordedAt'] as String))!);
    }
    if (method == 'POST' && path == '/auth/refresh') {
      final rt = body['refreshToken']?.toString() ?? 'preview-owner';
      return _json(200, {'success': true, 'data': {'accessToken': rt, 'refreshToken': rt}});
    }
    if (method == 'POST' && path == '/sync/push') {
      final muts = (body['mutations'] as List? ?? const []).cast<Map>();
      return _json(200, {
        'success': true,
        'data': {
          'results': [
            for (final m in muts)
              {
                'mutationId': m['mutationId'],
                'status': 'applied',
                if (m['op'] != 'delete') 'record': {...?(m['data'] as Map?)?.cast<String, dynamic>(), '_id': _fakeId(), 'uuid': m['uuid'], 'version': 1},
              }
          ],
        },
      });
    }
    if (method != 'GET') {
      // Forms behave as if they worked; nothing is stored.
      if (method == 'DELETE') return _json(200, {'success': true, 'data': null});
      final id = _objectId.allMatches(path).map((m) => m.group(0)).lastOrNull ?? _fakeId();
      return _json(path.startsWith('/public/') ? 201 : 200, {'success': true, 'data': {...body, '_id': id, 'id': id}, 'message': 'Saved (preview)'});
    }

    // Any portal code opens the recorded portal of its kind.
    final portal = RegExp(r'^/public/(portal|partner)/([^/]+)(.*)$').firstMatch(path);
    if (portal != null) {
      final links = await _load('links');
      final known = {links['clientPortal'], links['ownerPortal'], links['partnerPortal']};
      if (!known.contains(portal.group(2))) path = '/public/${portal.group(1)}/${portal.group(1) == 'partner' ? links['partnerPortal'] : links['clientPortal']}${portal.group(3)}';
    }
    final sources = path.startsWith('/public/') && path != '/public/app-version' ? ['public', persona] : persona == 'owner' ? ['owner'] : [persona, 'owner'];
    for (final name in sources) {
      final all = await _load(name);
      final found = _find(all, method, path, qs.isEmpty ? path : '$path?$qs');
      if (found != null) return _json(200, _shift(found, _shiftMs(all['__recordedAt'] as String? ?? '1970-01-01T00:00:00Z'))!);
    }
    // Screens the recording did not visit open empty rather than failing.
    return _json(200, {'success': true, 'data': <Object>[], 'meta': {'page': 1, 'limit': 20, 'total': 0, 'totalPages': 0}});
  }

  @override
  void close({bool force = false}) {}
}
