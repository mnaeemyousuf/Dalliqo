// ignore_for_file: avoid_print
// Renders the real Stateown mobile screens used in the user manuals (Rev. G) to PNG, without a phone or
// emulator. Server answers come from a fake HTTP adapter with demo data, so every screen draws exactly
// what the app draws for those answers. Not part of the regular suite (lives outside test/):
//
//   flutter test test_render/manual_render_test.dart   → build/manual_renders/*.png
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_estate_crm/core/database/app_database.dart';
import 'package:real_estate_crm/core/l10n/app_localizations.dart';
import 'package:real_estate_crm/core/network/api_client.dart';
import 'package:real_estate_crm/core/providers.dart';
import 'package:real_estate_crm/core/storage/secure_store.dart';
import 'package:real_estate_crm/core/theme/app_theme.dart';
import 'package:real_estate_crm/core/theme/brand_tokens.dart';
import 'package:real_estate_crm/features/auth/auth_controller.dart';
import 'package:real_estate_crm/features/auth/auth_screens.dart';
import 'package:real_estate_crm/features/dashboard/dashboard_screens.dart';
import 'package:real_estate_crm/features/home/home_shell.dart';
import 'package:real_estate_crm/features/ops/ops_screens.dart';
import 'package:real_estate_crm/features/portal/portal_screens.dart';
import 'package:real_estate_crm/features/work/work_screens.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

const _size = Size(412, 892); // a typical Android phone in logical pixels
const _ratio = 2.0;
final _out = Directory('build/manual_renders');
final _now = DateTime.now();
String _d(int days) => _now.add(Duration(days: days)).toUtc().toIso8601String();

Future<void> _loadFonts() async {
  final jakarta = FontLoader(Brand.fontFamily);
  for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold']) {
    jakarta.addFont(rootBundle.load('assets/fonts/PlusJakartaSans-$w.ttf'));
  }
  await jakarta.load();
  final artifacts = File(Platform.resolvedExecutable).parent.parent.parent.path;
  final icons = File('$artifacts/material_fonts/MaterialIcons-Regular.otf');
  if (icons.existsSync()) {
    await (FontLoader('MaterialIcons')..addFont(Future.value(ByteData.sublistView(icons.readAsBytesSync())))).load();
  } else {
    print('Material icons font not found at ${icons.path}');
  }
}

// ── Demo answers of the server (same shapes the API returns) ──

final _project = {'_id': 'p1', 'name': 'Yousuf Residencia', 'type': 'APARTMENTS'};
final Map<String, Object?> _routes = {
  '/tasks': [
    {'_id': 't1', 'title': 'Call Bilal Ahmed about the DHA visit', 'priority': 'HIGH', 'status': 'OPEN', 'dueAt': _d(0), 'link': {'label': 'Bilal Ahmed'}},
    {'_id': 't2', 'title': 'Send Clifton brochure to Sana Ansari', 'priority': 'MEDIUM', 'status': 'OPEN', 'dueAt': _d(1), 'link': {'label': 'RE-000009'}},
    {'_id': 't3', 'title': 'Collect token cheque, unit B-1204', 'priority': 'URGENT', 'status': 'OPEN', 'dueAt': _d(-1)},
    {'_id': 't4', 'title': 'Renew lease LS-000001', 'priority': 'LOW', 'status': 'OPEN', 'dueAt': _d(12), 'link': {'label': 'LS-000001'}},
  ],
  '/approvals': [
    {'_id': 'a1', 'title': '3% discount — Bilal Ahmed, DHA plot', 'kind': 'DISCOUNT', 'amount': 2580000, 'status': 'PENDING', 'requiredApprovals': 2, 'decisions': [{'decision': 'APPROVED'}]},
    {'_id': 'a2', 'title': 'CO-0003 extra waterproofing', 'kind': 'CHANGE_ORDER', 'amount': 420000, 'status': 'PENDING', 'requiredApprovals': 1, 'decisions': []},
    {'_id': 'a3', 'title': 'Refund booking token A-0702', 'kind': 'REFUND', 'amount': 500000, 'status': 'APPROVED', 'requiredApprovals': 2, 'decisions': [{'decision': 'APPROVED'}, {'decision': 'APPROVED'}]},
  ],
  '/projects': [_project, {'_id': 'p2', 'name': 'Gulshan Heights'}],
  '/site-reports': [
    {'_id': 'r1', 'date': _d(0), 'weather': 'CLEAR', 'labourCount': 46, 'workDone': 'Slab 9 shuttering 80% complete, Block B', 'issues': 'Cement short for Saturday casting', 'photoUrls': []},
    {'_id': 'r2', 'date': _d(-1), 'weather': 'HEAT', 'labourCount': 44, 'workDone': 'Steel binding for slab 9; columns C-14 to C-18 cast', 'photoUrls': []},
    {'_id': 'r3', 'date': _d(-2), 'weather': 'CLOUDY', 'labourCount': 39, 'workDone': 'Plaster on floors 3 and 4, Block A', 'photoUrls': []},
  ],
  '/change-orders': [
    {'_id': 'c1', 'changeNo': 'CO-0003', 'title': 'Extra waterproofing, roof B', 'costImpact': 420000, 'timeImpactDays': 4, 'status': 'PENDING_APPROVAL'},
    {'_id': 'c2', 'changeNo': 'CO-0002', 'title': 'Lift upgrade to 13 persons', 'costImpact': 1800000, 'timeImpactDays': 10, 'status': 'APPROVED'},
    {'_id': 'c3', 'changeNo': 'CO-0004', 'title': 'Extra parking lights', 'costImpact': 150000, 'timeImpactDays': 2, 'status': 'DRAFT'},
  ],
  '/portfolio': {
    'totals': {'totalInvested': 184000000, 'currentValue': 231000000, 'netOperatingIncome': 16200000, 'capitalGain': 47000000},
    'formulas': {'disclaimer': 'Net yield = (income − expenses) ÷ current value. Total return adds the value gain.'},
    'items': [
      {'_id': 'h1', 'name': 'Clifton Block 5 · 3-bed flat', 'figures': {'yourShare': {'totalInvested': 31000000, 'currentValue': 42000000}, 'cashYieldPct': 4.4, 'totalReturnPct': 41.5}},
      {'_id': 'h2', 'name': 'DHA Phase 6 · shop 12', 'figures': {'yourShare': {'totalInvested': 54000000, 'currentValue': 66000000}, 'cashYieldPct': 9.1, 'totalReturnPct': 33.3}},
    ],
  },
  '/association/members': [
    {'_id': 'm1', 'memberNo': 'KEAA-0412', 'name': 'Tariq Aziz', 'firmName': 'Aziz Properties', 'city': 'Karachi', 'status': 'ACTIVE'},
    {'_id': 'm2', 'name': 'Usman Qureshi', 'firmName': 'Qureshi Estate', 'city': 'Karachi', 'status': 'APPLIED'},
    {'_id': 'm3', 'memberNo': 'KEAA-0688', 'name': 'Farah Rizvi', 'firmName': 'Rizvi Realty', 'city': 'Karachi', 'status': 'LAPSED'},
    {'_id': 'm4', 'memberNo': 'KEAA-0129', 'name': 'Khurram Hussain', 'firmName': 'KH Builders', 'city': 'Karachi', 'status': 'SUSPENDED'},
  ],
  '/association/events': <Object>[],
  '/association/complaints': <Object>[],
};

/// Answers every request from [_routes] (path without query); unknown paths get an empty list.
class _FakeServer implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    final data = _routes[options.path] ?? <Object>[];
    return ResponseBody.fromString(jsonEncode({'success': true, 'data': data}), 200, headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    });
  }

  @override
  void close({bool force = false}) {}
}

const _ownerPerms = [
  'clients:read', 'properties:read', 'tasks:read_all', 'approvals:decide', 'construction:read', 'construction:manage',
  'portfolio:read', 'portfolio:manage', 'association:read', 'association:manage', 'projects:read', 'deals:read', 'finance:read',
  'rentals:read', 'reports:read', 'members:read', 'audit:read', 'settings:manage',
];

class _SignedIn extends AuthController {
  _SignedIn(super.ref) {
    state = const AuthState(
      status: AuthStatus.signedIn,
      user: {'_id': 'u1', 'fullName': 'Muhammad Yousuf', 'email': 'owner@demo.recrm.test'},
      business: {'_id': 'b1', 'name': 'Yousuf Estate & Builders', 'currency': 'PKR'},
      membership: {'role': 'OWNER', 'permissions': _ownerPerms},
    );
  }
}

void main() {
  late AppDatabase db;
  setUpAll(() async {
    FlutterSecureStorage.setMockInitialValues({});
    sqfliteFfiInit();
    db = await AppDatabase.open(path: inMemoryDatabasePath, factory: databaseFactoryFfi);
    await _loadFonts();
    _out.createSync(recursive: true);
  });

  final fakeApi = ApiClient(SecureStore(), dio: Dio(BaseOptions(baseUrl: 'http://demo.local'))..httpClientAdapter = _FakeServer());

  Future<void> render(WidgetTester tester, String name, Widget home, {List<Object> extra = const [], Locale locale = const Locale('en'), int tab = 0}) async {
    tester.view.physicalSize = _size * _ratio;
    tester.view.devicePixelRatio = _ratio;
    addTearDown(tester.view.reset);
    final key = GlobalKey();
    await tester.pumpWidget(ProviderScope(
      overrides: [
        databaseProvider.overrideWithValue(db),
        apiClientProvider.overrideWithValue(fakeApi),
        authProvider.overrideWith((ref) => _SignedIn(ref)),
        ...extra.cast(),
      ],
      child: RepaintBoundary(
        key: key,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          locale: locale,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: const [AppLocalizations.delegate, ...GlobalMaterialLocalizations.delegates],
          theme: AppTheme.light(locale),
          home: home,
        ),
      ),
    ));
    for (var i = 0; i < 8; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 150)));
      await tester.pump(const Duration(milliseconds: 100));
    }
    if (tab > 0) {
      await tester.tap(find.byType(Tab).at(tab));
      for (var i = 0; i < 6; i++) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 150)));
        await tester.pump(const Duration(milliseconds: 200));
      }
    }
    await tester.pump(const Duration(seconds: 2));
    final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final bytes = await tester.runAsync(() async {
      final image = await boundary.toImage(pixelRatio: _ratio);
      return (await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();
    });
    File('${_out.path}/$name.png').writeAsBytesSync(bytes!);
    print('rendered $name');
    await tester.pumpWidget(const SizedBox());
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 100)));
  }

  final myDay = <String, dynamic>{
    'overdueFollowUps': [
      {'_id': 'f1', 'title': 'Call about DHA portion', 'type': 'CALL', 'status': 'PENDING', 'priority': 'HIGH', 'dueAt': _d(-1), 'clientId': {'_id': 'c1', 'fullName': 'Kamran Hussain'}},
    ],
    'todaysFollowUps': [
      {'_id': 'f2', 'title': 'Share brochure', 'type': 'WHATSAPP', 'status': 'PENDING', 'priority': 'MEDIUM', 'dueAt': _now.add(const Duration(hours: 2)).toIso8601String(), 'clientId': {'_id': 'c2', 'fullName': 'Ayesha Baig'}},
    ],
    'todaysMeetings': [],
    'propertyVisits': [],
    'newMatches': [],
    'newClients': [
      {'_id': 'c3', 'fullName': 'Imran Memon', 'minBudget': 15000000, 'maxBudget': 22000000},
    ],
    'newProperties': [],
  };
  final myDayFake = [myDayProvider.overrideWith((ref) async => (data: myDay, cachedAt: null))];

  testWidgets('sign in', (t) => render(t, 'm-signin', const LoginScreen()));
  testWidgets('portal entry', (t) => render(t, 'm-portal-entry', const PortalEntryScreen()));
  testWidgets('my day', (t) => render(t, 'm-myday', const MyDayScreen(), extra: myDayFake));
  testWidgets('more', (t) => render(t, 'm-more', const MoreScreen()));
  testWidgets('tasks', (t) => render(t, 'm-tasks', const TasksScreen()));
  testWidgets('approvals', (t) => render(t, 'm-approvals', const ApprovalsScreen()));
  testWidgets('construction reports', (t) => render(t, 'm-construction', const ConstructionScreen()));
  testWidgets('construction change orders', (t) => render(t, 'm-change-orders', const ConstructionScreen(), tab: 1));
  testWidgets('portfolio', (t) => render(t, 'm-portfolio', const PortfolioScreen()));
  testWidgets('association', (t) => render(t, 'm-association', const AssociationScreen()));
  testWidgets('tasks urdu', (t) => render(t, 'm-tasks-ur', const TasksScreen(), locale: const Locale('ur')));
}
