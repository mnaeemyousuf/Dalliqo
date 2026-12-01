import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PLATFORM_ROLE_PERMISSIONS } from '@recrm/shared';
import { platformApi } from '@/api/platform';
import { AnnouncementBanner } from '@/components/AnnouncementBanner';
import { applyBranding } from '@/lib/branding';
import { ControlCenterPage } from '@/pages/PlatformPages';
import { useAuth } from '@/store/auth';

const wrap = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);

describe('white-label branding at run time', () => {
  afterEach(() => applyBranding(null));

  it('derives the brand scale from one colour for both themes and restores the default', () => {
    applyBranding({ name: 'Skyline Homes', primaryColor: '#0F766E', accentColor: '#F97316', logoUrl: null, faviconUrl: 'https://cdn.example.com/f.png', loginTitle: null, loginSubtitle: null, supportEmail: null, supportPhone: null, hidePoweredBy: false });
    const css = document.getElementById('tenant-brand')!.textContent!;
    expect(css).toContain(':root{--brand-50:');
    expect(css).toContain('--brand-600:15 118 110;');
    expect(css).toContain('.dark{--brand-50:');
    expect(css).toContain('--accent:249 115 22;');
    expect(document.title).toBe('Skyline Homes');
    applyBranding(null);
    expect(document.getElementById('tenant-brand')).toBeNull();
    expect(document.title).toContain('Stateown');
  });

  it('ignores an invalid colour', () => {
    applyBranding({ name: 'X', primaryColor: 'red;}body{display:none', accentColor: null, logoUrl: null, faviconUrl: null, loginTitle: null, loginSubtitle: null, supportEmail: null, supportPhone: null, hidePoweredBy: false });
    expect(document.getElementById('tenant-brand')).toBeNull();
  });
});

describe('Control Center', () => {
  it('shows only the tabs the staff role allows', async () => {
    vi.spyOn(platformApi, 'tenants').mockResolvedValue({ items: [], meta: { page: 1, limit: 25, total: 0, totalPages: 0 } } as never);
    vi.spyOn(platformApi, 'plans').mockResolvedValue([]);
    vi.spyOn(platformApi, 'dashboard').mockReturnValue(new Promise(() => undefined));
    useAuth.setState({ platform: { role: 'BILLING', permissions: [...PLATFORM_ROLE_PERMISSIONS.BILLING] } });
    const { container } = wrap(<ControlCenterPage />);
    expect(await screen.findByText('Control Center')).toBeTruthy();
    const labels = Array.from(container.querySelectorAll('button')).map((b) => b.textContent?.trim());
    expect(labels).toEqual(expect.arrayContaining(['Overview', 'Tenants', 'Plans', 'Audit log']));
    expect(labels).not.toContain('Staff');
  });

  it('refuses tenants', () => {
    useAuth.setState({ platform: null });
    wrap(<ControlCenterPage />);
    expect(screen.getByText(/Only Stateown platform administrators/)).toBeTruthy();
  });
});

describe('announcement banner', () => {
  it('shows announcements and the maintenance message, with safe links only', () => {
    useAuth.setState({
      announcements: [
        { _id: 'a1', title: 'Downtime tonight', body: 'Short maintenance at 2 am.', level: 'WARNING', linkUrl: 'javascript:alert(1)', linkLabel: 'Details', startsAt: null, endsAt: null },
      ],
      support: { productName: 'Stateown', supportEmail: null, supportPhone: null, maintenanceMessage: 'Read-only for 10 minutes' },
    });
    wrap(<AnnouncementBanner />);
    expect(screen.getByText('Downtime tonight')).toBeTruthy();
    expect(screen.getByText('Read-only for 10 minutes')).toBeTruthy();
    expect(screen.queryByText('Details')).toBeNull();
  });
});
