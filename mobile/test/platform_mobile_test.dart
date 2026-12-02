import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_estate_crm/features/auth/auth_controller.dart';
import 'package:real_estate_crm/features/portal/portal_screens.dart';

void main() {
  group('customer portal links', () {
    test('accepts a full link or a bare token, rejects anything else', () {
      expect(portalTokenFrom('https://dalliqo.naiqlabs.com/portal/AbCdEf0123456789_-xyZ'), 'AbCdEf0123456789_-xyZ');
      expect(portalTokenFrom('  AbCdEf0123456789xyz  '), 'AbCdEf0123456789xyz');
      expect(portalTokenFrom('hello'), isNull);
      expect(portalTokenFrom('https://evil.example/portal/short'), isNull);
      expect(portalTokenFrom(''), isNull);
    });
  });

  group('app version policy', () {
    test('blocks below the minimum, offers below the latest, never blocks developer builds', () {
      expect(versionStatus(20, 25, 30), VersionStatus.updateRequired);
      expect(versionStatus(26, 25, 30), VersionStatus.updateAvailable);
      expect(versionStatus(30, 25, 30), VersionStatus.ok);
      expect(versionStatus(0, 25, 30), VersionStatus.ok);
      expect(versionStatus(10, 0, 0), VersionStatus.ok);
    });
  });

  group('licence-aware menus', () {
    test('modules unknown until /auth/me loads, then only licensed ones', () {
      const before = AuthState();
      expect(before.hasModule('portfolio'), isTrue);
      final after = before.copyWith(modules: ['crm', 'projects']);
      expect(after.hasModule('projects'), isTrue);
      expect(after.hasModule('portfolio'), isFalse);
      expect(after.hasModule('association'), isFalse);
    });

    test('white-label colour parsing', () {
      expect(parseHexColor('#0F766E'), const Color(0xFF0F766E));
      expect(parseHexColor('red'), isNull);
      expect(parseHexColor(null), isNull);
      final s = const AuthState().copyWith(branding: {'primaryColor': '#1D4ED8'});
      expect(s.brandColor, const Color(0xFF1D4ED8));
    });
  });
}
