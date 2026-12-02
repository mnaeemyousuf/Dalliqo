import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ALL_PERMISSIONS } from '@recrm/shared';
import { approvalApi, portfolioApi, taskApi } from '@/api/ops';
import { ApprovalsPage, PortfolioPage, TasksPage } from '@/pages/OperationsPages';
import { useAuth } from '@/store/auth';

const page = <T,>(items: T[]) => ({ items, meta: { page: 1, limit: 30, total: items.length, totalPages: 1 } }) as never;
const wrap = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
const signIn = (userId: string, permissions: string[]) => useAuth.setState({ status: 'authenticated', user: { _id: userId, fullName: 'Me' } as never, membership: { _id: 'm1', role: 'MEMBER', permissions } as never });

describe('Tasks page', () => {
  it('lists my tasks, flags overdue ones and completes a task', async () => {
    signIn('u1', ['clients:read']);
    vi.spyOn(taskApi, 'summary').mockResolvedValue({ open: 2, overdue: 1, dueNext24h: 0 });
    vi.spyOn(taskApi, 'list').mockResolvedValue(page([
      { _id: 't1', title: 'Call Bilal', status: 'OPEN', priority: 'HIGH', dueAt: new Date(Date.now() - 3_600_000).toISOString(), assigneeId: { _id: 'u1', fullName: 'Me' }, recurrence: 'NONE', source: 'USER', createdBy: 'u1' },
      { _id: 't2', title: 'Send brochure', status: 'OPEN', priority: 'LOW', dueAt: null, assigneeId: { _id: 'u1', fullName: 'Me' }, recurrence: 'WEEKLY', source: 'AI', createdBy: 'u1' },
    ]));
    const done = vi.spyOn(taskApi, 'complete').mockResolvedValue({} as never);
    wrap(<TasksPage />);
    expect(await screen.findByText('Call Bilal')).toBeTruthy();
    expect(screen.getByText('Send brochure')).toBeTruthy();
    expect(screen.queryByText('Everyone')).toBeNull(); // tasks:read_all only
    fireEvent.click(screen.getAllByLabelText('Mark done')[0]);
    await waitFor(() => expect(done).toHaveBeenCalledWith('t1'));
  });
});

describe('Approvals page', () => {
  it('lets an approver decide others’ requests but never their own', async () => {
    signIn('u1', ['approvals:decide']);
    vi.spyOn(approvalApi, 'list').mockResolvedValue(page([
      { _id: 'a1', kind: 'DISCOUNT', title: 'Discount on A-12', amount: 500000, status: 'PENDING', requiredApprovals: 2, decisions: [], requestedBy: { _id: 'u2', fullName: 'Ahmed' }, viaAi: false, createdAt: new Date().toISOString() },
      { _id: 'a2', kind: 'REFUND', title: 'My own refund', amount: 1000, status: 'PENDING', requiredApprovals: 1, decisions: [], requestedBy: { _id: 'u1', fullName: 'Me' }, viaAi: true, createdAt: new Date().toISOString() },
    ]));
    wrap(<ApprovalsPage />);
    expect(await screen.findByText('Discount on A-12')).toBeTruthy();
    expect(screen.getByText('0 of 2 approvals')).toBeTruthy();
    expect(screen.getAllByText('Approve')).toHaveLength(1);
  });
});

describe('Portfolio page', () => {
  it('shows totals with the disclaimer and formulas', async () => {
    signIn('u1', [...ALL_PERMISSIONS]);
    vi.spyOn(portfolioApi, 'list').mockResolvedValue({
      items: [{ _id: 'h1', name: 'Shop 12', status: 'HELD', acquisitionDate: '2025-01-01', acquisitionCost: 100, capitalCosts: 0, ownershipPct: 100, partners: [], valuations: [], figures: { totalInvested: 100, currentValue: 120, netOperatingIncome: 10, capitalGain: 20, cashYieldPct: 10, totalReturnPct: 30, yourShare: { totalInvested: 100, currentValue: 120, netOperatingIncome: 10, capitalGain: 20 } } }],
      totals: { holdings: 1, totalInvested: 100, currentValue: 120, netOperatingIncome: 10, capitalGain: 20 },
      formulas: { totalInvested: 'acquisition cost + capital costs', disclaimer: 'Figures are arithmetic on the entries and valuations you recorded. They are not forecasts or guaranteed returns.' },
    });
    wrap(<PortfolioPage />);
    expect(await screen.findByText('Shop 12')).toBeTruthy();
    expect(screen.getByText(/not forecasts or guaranteed returns/)).toBeTruthy();
    expect(screen.getByText('acquisition cost + capital costs')).toBeTruthy();
    expect(screen.getByText('30%')).toBeTruthy();
  });
});
