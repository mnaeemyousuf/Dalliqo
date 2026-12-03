import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PERMISSIONS } from '@recrm/shared';
import { Guard } from '@/App';
import { useAuth } from '@/store/auth';

// Audit (Dec 2026): pages opened by URL must follow the sidebar's permission and plan rules.
describe('route guard', () => {
  afterEach(() => useAuth.setState({ membership: null, entitlements: null } as never));

  it('hides a page from a member without its permission', () => {
    useAuth.setState({ membership: { permissions: [PERMISSIONS.CLIENTS_READ] }, entitlements: null } as never);
    render(<Guard perm={PERMISSIONS.FINANCE_READ} module="finance"><div>Finance secrets</div></Guard>);
    expect(screen.queryByText('Finance secrets')).toBeNull();
    expect(screen.getByText(/access to this page/i)).toBeTruthy();
  });

  it('hides a page whose module is not in the plan', () => {
    useAuth.setState({ membership: { permissions: [PERMISSIONS.FINANCE_READ] }, entitlements: { modules: ['crm'] } } as never);
    render(<Guard perm={PERMISSIONS.FINANCE_READ} module="finance"><div>Finance secrets</div></Guard>);
    expect(screen.queryByText('Finance secrets')).toBeNull();
  });

  it('shows the page when both rules pass', () => {
    useAuth.setState({ membership: { permissions: [PERMISSIONS.FINANCE_READ] }, entitlements: { modules: ['finance'] } } as never);
    render(<Guard perm={PERMISSIONS.FINANCE_READ} module="finance"><div>Finance secrets</div></Guard>);
    expect(screen.getByText('Finance secrets')).toBeTruthy();
  });
});
