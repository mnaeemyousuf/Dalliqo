import { useState, type ReactNode } from 'react';
import { Activity, Megaphone } from 'lucide-react';
import { useAuth } from '@/store/auth';

/* ═════════════ Announcement banner (every signed-in page) ═════════════ */

const DISMISS_KEY = 'stateown.dismissedAnnouncements';

export function AnnouncementBanner(): ReactNode {
  const items = useAuth((s) => s.announcements);
  const support = useAuth((s) => s.support);
  const [dismissed, setDismissed] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(DISMISS_KEY) ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const visible = items.filter((a) => !dismissed.includes(a._id)).slice(0, 2);
  const dismiss = (id: string) => {
    const next = [...dismissed, id].slice(-50);
    setDismissed(next);
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify(next));
    } catch {
      /* private mode */
    }
  };
  const tone: Record<string, string> = {
    INFO: 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100',
    SUCCESS: 'border-green-200 bg-green-50 text-green-900 dark:border-green-900 dark:bg-green-950 dark:text-green-100',
    WARNING: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100',
    CRITICAL: 'border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100',
  };
  if (!visible.length && !support?.maintenanceMessage) return null;
  return (
    <div className="mb-4 space-y-2">
      {support?.maintenanceMessage && <div role="status" className={`rounded-xl border px-4 py-2 text-sm ${tone.WARNING}`}><Activity className="me-2 inline h-4 w-4" />{support.maintenanceMessage}</div>}
      {visible.map((a) => (
        <div key={a._id} role="status" className={`flex items-start gap-3 rounded-xl border px-4 py-2 text-sm ${tone[a.level] ?? tone.INFO}`}>
          <Megaphone className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{a.title}</p>
            <p>{a.body}{a.linkUrl && /^https?:\/\//.test(a.linkUrl) && <> · <a className="underline" href={a.linkUrl} target="_blank" rel="noreferrer noopener">{a.linkLabel || a.linkUrl}</a></>}</p>
          </div>
          <button type="button" aria-label="Dismiss" className="shrink-0 opacity-70 hover:opacity-100" onClick={() => dismiss(a._id)}>×</button>
        </div>
      ))}
    </div>
  );
}

