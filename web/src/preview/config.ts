/**
 * Release previews: a static build of the web app (no server) that runs on recorded sample data.
 * Built with VITE_PREVIEW_RELEASE=<n>; a normal build leaves it unset and none of this is active.
 */
export const PREVIEW_RELEASE = Number(import.meta.env.VITE_PREVIEW_RELEASE ?? 0) || 0;
export const isPreview = PREVIEW_RELEASE > 0;

/** Screens open in each release; everything else shows "coming in a later release". */
const OPEN: Record<number, string[]> = {
  1: ['/', '/my-day', '/clients', '/properties', '/projects', '/deals', '/followups', '/notifications'],
};

/** Screens that arrive after the complete frontend (release 2). */
const LATER: Record<string, number> = { '/assistant': 6, '/platform': 6 };

/** The release a screen arrives in (screens not listed anywhere arrive in release 2). */
export function releaseFor(path: string): number {
  const root = '/' + (path.split('/')[1] ?? '');
  if (LATER[root]) return LATER[root]!;
  for (const r of Object.keys(OPEN).map(Number).sort((a, b) => a - b)) if (OPEN[r]!.includes(root)) return r;
  return 2;
}

export function previewAllows(path: string): boolean {
  return !isPreview || releaseFor(path) <= PREVIEW_RELEASE;
}
