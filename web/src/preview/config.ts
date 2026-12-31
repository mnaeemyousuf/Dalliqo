/**
 * Release previews: a static build of the web app (no server) that runs on recorded sample data.
 * Built with VITE_PREVIEW_RELEASE=<n>; a normal build leaves it unset and none of this is active.
 */
export const PREVIEW_RELEASE = Number(import.meta.env.VITE_PREVIEW_RELEASE ?? 0) || 0;
export const isPreview = PREVIEW_RELEASE > 0;

/** Password shown on the preview's sign-in page (any password is accepted). */
export const PREVIEW_PASSWORD = 'Demo@2026';

/** Who can sign in to the preview: each persona replays the data recorded for that kind of user. */
export const PERSONAS = [
  { key: 'owner', email: 'owner@demo.stateown.com', role: 'Business owner', note: 'Everything: all branches, finance, settings, team' },
  { key: 'family', email: 'family@demo.stateown.com', role: "Owner's family / partner", note: 'Day-to-day work, deals and finance; no account admin' },
  { key: 'manager', email: 'manager@demo.stateown.com', role: 'Office manager', note: 'Team, approvals, projects, construction, verification' },
  { key: 'agent', email: 'agent@demo.stateown.com', role: 'Estate agent', note: 'Own leads, listings, follow-ups and deals' },
  { key: 'accounts', email: 'accounts@demo.stateown.com', role: 'Accountant', note: 'Finance, installments, rent, receipts, reports' },
  { key: 'viewer', email: 'viewer@demo.stateown.com', role: 'Read-only (investor / auditor)', note: 'Sees records and reports, changes nothing' },
  { key: 'platform', email: 'platform@demo.stateown.com', role: 'Stateown Control Center', note: 'All agencies, plans, licences, announcements' },
] as const;
export type PersonaKey = (typeof PERSONAS)[number]['key'];
export const CLIENT_EMAIL = 'client@demo.stateown.com';

export function personaFor(email: string): PersonaKey | null {
  const local = email.trim().toLowerCase().split('@')[0] ?? '';
  return PERSONAS.find((p) => p.key === local || p.email === email.trim().toLowerCase())?.key ?? null;
}

/** Screens open in release 1; release 2 opens every screen except those in LATER. */
const RELEASE_1 = ['/', '/my-day', '/clients', '/properties', '/projects', '/deals', '/followups', '/notifications'];
/** Screens that arrive after the complete frontend. */
const LATER: Record<string, number> = { '/assistant': 6 };

/** The release a screen arrives in. */
export function releaseFor(path: string): number {
  const root = '/' + (path.split('/')[1] ?? '');
  if (LATER[root]) return LATER[root]!;
  return RELEASE_1.includes(root) ? 1 : 2;
}

export function previewAllows(path: string): boolean {
  return !isPreview || releaseFor(path) <= PREVIEW_RELEASE;
}
