import { Link } from 'react-router-dom';
import { PERSONAS, PREVIEW_PASSWORD, PREVIEW_RELEASE } from './config';

/** Preview sign-in: one card per kind of user; a click fills the form with that account. */
export function PreviewAccounts({ current, onPick }: { current: string; onPick(email: string, password: string): void }) {
  return (
    <div className="mb-5">
      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-subtle">Preview release {PREVIEW_RELEASE} · tap who to sign in as</p>
      <div className="grid gap-1.5">
        {PERSONAS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => onPick(p.email, PREVIEW_PASSWORD)}
            className={`rounded-[10px] border px-3 py-2 text-start transition hover:border-brand-400 hover:bg-brand-50/60 dark:hover:bg-brand-500/10 ${current === p.email ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10' : 'border-line'}`}
          >
            <span className="block text-sm font-semibold text-ink">{p.role}</span>
            <span className="block text-2xs text-muted">{p.email} · {p.note}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-2xs text-muted">
        Password for every account: <span className="font-mono font-semibold text-ink">{PREVIEW_PASSWORD}</span>. Buyers and tenants use the{' '}
        <Link to="/explore" className="font-medium text-brand-600">property marketplace</Link> instead.
      </p>
    </div>
  );
}
