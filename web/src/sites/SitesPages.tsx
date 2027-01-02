import { useState } from 'react';
import clsx from 'clsx';
import { ExternalLink, Globe, Palette, Plus, RotateCcw, Save } from 'lucide-react';
import { Badge, Button, Card, Input, PageHeader, Select, Switch, Textarea } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { toast } from '@/store/toast';
import { monogram, siteAdmin, useSites, type SiteConfig } from './site';

const AGENCIES = [
  ['yousuf-estate-demo', 'Yousuf Estate & Builders'], ['crescent-realty', 'Crescent Realty'], ['lahore-estate-hub', 'Lahore Estate Hub'], ['capital-property-point', 'Capital Property Point'],
  ['al-noor-associates', 'Al-Noor Associates'], ['skyline-marketing', 'Skyline Real Estate Marketing'], ['green-acres-realtors', 'Green Acres Realtors'],
] as const;
const BUILDERS = [['yousuf-estate-demo', 'Yousuf Estate & Builders'], ['emaar-heights-builders', 'Heights Builders & Developers'], ['indus-developers', 'Indus Developers'], ['margalla-builders', 'Margalla Builders']] as const;

const blank = (): SiteConfig => ({
  slug: 'new-site', kind: 'AGENCY', agencySlug: 'lahore-estate-hub', builderSlug: null, displayName: 'Lahore Estate Hub', tagline: 'Homes and plots in Lahore', logoUrl: null, logoWhiteUrl: null,
  primary: '#1D4ED8', accent: '#0F172A', headline: 'Find your next home in Lahore', domain: 'lahoreestatehub.pk', phone: '+92 42 0000000', whatsapp: '92420000000',
  showProjects: false, showListings: true, showAgents: true, hidePoweredBy: false, live: false, updatedAt: '',
});

/** Control Center: the marketplace-style website each white-label customer gets. */
export function SitesPage() {
  const sites = useSites();
  const [edit, setEdit] = useState<SiteConfig | null>(null);
  return (
    <div>
      <PageHeader
        eyebrow="Control Center · white-label"
        title="Websites & marketplaces"
        subtitle="Every builder or agency you sell Stateown to gets its own marketplace website: its logo, colours and domain, showing only its own listings and projects."
        actions={<><Button variant="secondary" onClick={() => (siteAdmin.reset(), toast.info('Sample websites restored'))}><RotateCcw className="h-4 w-4" />Reset samples</Button><Button onClick={() => setEdit(blank())}><Plus className="h-4 w-4" />New website</Button></>}
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sites.map((s) => (
          <div key={s.slug} className="card card-interactive overflow-hidden !rounded-3xl">
            <div className="relative h-28 p-4 text-white" style={{ background: `linear-gradient(135deg, #0a0b0f, ${s.primary} 60%, ${s.accent})` }}>
              <span className="absolute end-3 top-3 flex gap-1">
                <Badge color={s.kind === 'BUILDER' ? 'purple' : 'blue'}>{s.kind === 'BUILDER' ? 'Builder marketplace' : 'Agency marketplace'}</Badge>
                <Badge color={s.live ? 'green' : 'gray'}>{s.live ? 'Live' : 'Draft'}</Badge>
              </span>
              <div className="absolute bottom-3 start-4 flex items-center gap-3">
                {s.logoWhiteUrl || s.logoUrl ? <img src={s.logoWhiteUrl ?? s.logoUrl!} alt="" className="h-10 w-auto max-w-[14rem]" /> : <><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 font-extrabold backdrop-blur">{monogram(s.displayName)}</span><span className="font-extrabold">{s.displayName}</span></>}
              </div>
            </div>
            <div className="space-y-1 p-4 text-sm">
              <p className="flex items-center gap-1.5 font-semibold"><Globe className="h-4 w-4 text-muted" /><span className="ltr-nums">{s.domain}</span></p>
              <p className="text-xs text-muted">Shows: {[s.showListings && (s.kind === 'BUILDER' ? 'units for sale' : 'listings'), s.showProjects && 'projects', s.showAgents && 'agents'].filter(Boolean).join(', ') || 'nothing yet'} · {s.hidePoweredBy ? 'no “Powered by Stateown”' : 'Powered by Stateown'}</p>
              <p className="text-2xs text-muted">Updated {s.updatedAt ? formatDate(s.updatedAt) : '—'}</p>
              <div className="flex gap-2 pt-2">
                <Button variant="secondary" className="flex-1" onClick={() => setEdit(s)}><Palette className="h-4 w-4" />Configure</Button>
                <a className="btn-primary flex-1" href={`/explore?site=${s.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />Open website</a>
              </div>
            </div>
          </div>
        ))}
      </div>
      {edit && <SiteEditor value={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function SiteEditor({ value, onClose }: { value: SiteConfig; onClose(): void }) {
  const [v, setV] = useState(value);
  const set = (p: Partial<SiteConfig>) => setV((x) => ({ ...x, ...p }));
  const save = () => {
    const slug = v.slug === 'new-site' ? (v.kind === 'AGENCY' ? v.agencySlug : v.builderSlug) ?? v.slug : v.slug;
    siteAdmin.save({ ...v, slug });
    toast.success(`${v.displayName} website saved`, v.live ? `Live at ${v.domain}` : 'Saved as a draft');
    onClose();
  };
  const color = (k: 'primary' | 'accent', label: string) => (
    <div className="flex items-end gap-2">
      <input type="color" aria-label={label} className="mb-1 h-9 w-10 cursor-pointer rounded border border-line" value={v[k]} onChange={(e) => set({ [k]: e.target.value.toUpperCase() })} />
      <Input label={label} dir="ltr" value={v[k]} onChange={(e) => set({ [k]: e.target.value })} wrapperClassName="flex-1" />
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="h-full w-full max-w-5xl overflow-y-auto bg-canvas p-5 shadow-pop" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center gap-2">
          <h2 className="me-auto text-xl font-extrabold">Configure website — {v.displayName}</h2>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button onClick={save}><Save className="h-4 w-4" />Save</Button>
        </div>
        <div className="grid gap-5 lg:grid-cols-[1fr_24rem]">
          <div className="space-y-4">
            <Card title="Customer & content">
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label="Website type" value={v.kind} onChange={(e) => set({ kind: e.target.value as SiteConfig['kind'], ...(e.target.value === 'BUILDER' ? { showProjects: true } : {}) })} options={[{ value: 'AGENCY', label: 'Agency / broker marketplace' }, { value: 'BUILDER', label: 'Builder / developer marketplace' }]} />
                <Input label="Display name" value={v.displayName} onChange={(e) => set({ displayName: e.target.value })} />
                <Select label="Agency listings from" value={v.agencySlug ?? ''} onChange={(e) => set({ agencySlug: e.target.value || null })} options={[{ value: '', label: '— none —' }, ...AGENCIES.map(([value, label]) => ({ value, label }))]} />
                <Select label="Builder projects from" value={v.builderSlug ?? ''} onChange={(e) => set({ builderSlug: e.target.value || null })} options={[{ value: '', label: '— none —' }, ...BUILDERS.map(([value, label]) => ({ value, label }))]} />
                <Input label="Tagline" value={v.tagline} onChange={(e) => set({ tagline: e.target.value })} wrapperClassName="sm:col-span-2" />
                <Textarea label="Hero headline" rows={2} value={v.headline} onChange={(e) => set({ headline: e.target.value })} wrapperClassName="sm:col-span-2" />
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Switch label={v.kind === 'BUILDER' ? 'Show units for sale' : 'Show listings'} checked={v.showListings} onChange={(x) => set({ showListings: x })} />
                <Switch label="Show projects" checked={v.showProjects} onChange={(x) => set({ showProjects: x })} />
                <Switch label="Show agents / team" checked={v.showAgents} onChange={(x) => set({ showAgents: x })} />
                <Switch label="Hide “Powered by Stateown”" checked={v.hidePoweredBy} onChange={(x) => set({ hidePoweredBy: x })} />
              </div>
            </Card>
            <Card title="Branding">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="Logo URL (light backgrounds)" dir="ltr" placeholder="https://… or upload" value={v.logoUrl ?? ''} onChange={(e) => set({ logoUrl: e.target.value || null })} />
                <Input label="Logo URL (dark backgrounds)" dir="ltr" placeholder="white version" value={v.logoWhiteUrl ?? ''} onChange={(e) => set({ logoWhiteUrl: e.target.value || null })} />
                {color('primary', 'Main colour')}
                {color('accent', 'Accent colour')}
              </div>
              <p className="mt-2 text-xs text-muted">No logo? The site shows the name with a monogram in the main colours.</p>
            </Card>
            <Card title="Website content">
              <div className="grid gap-3 sm:grid-cols-2">
                <Textarea label="About us (About page and home)" rows={4} value={v.about ?? ''} onChange={(e) => set({ about: e.target.value })} wrapperClassName="sm:col-span-2" />
                <Input label="Office address" value={v.address ?? ''} onChange={(e) => set({ address: e.target.value })} />
                <Input label="E-mail" dir="ltr" value={v.email ?? ''} onChange={(e) => set({ email: e.target.value })} />
                <Input label="Opening hours" value={v.hours ?? ''} onChange={(e) => set({ hours: e.target.value })} wrapperClassName="sm:col-span-2" />
              </div>
              <p className="mt-2 text-xs text-muted">The website has Home, Properties, Projects, About, Team and Contact pages. Team members come from the agency’s agents in Stateown.</p>
            </Card>
            <Card title="Domain & contact">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="Domain" dir="ltr" value={v.domain} onChange={(e) => set({ domain: e.target.value })} hint="Point a CNAME to sites.stateown.com" />
                <Input label="Phone" dir="ltr" value={v.phone} onChange={(e) => set({ phone: e.target.value })} />
                <Input label="WhatsApp number" dir="ltr" value={v.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} />
                <div className="flex items-end"><Switch label="Website is live" checked={v.live} onChange={(x) => set({ live: x })} /></div>
              </div>
            </Card>
          </div>
          <div className="lg:sticky lg:top-0">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Live preview</p>
            <div className="overflow-hidden rounded-3xl border border-line shadow-lift">
              <div className="flex items-center gap-1.5 bg-surface-2 px-3 py-2"><span className="h-2.5 w-2.5 rounded-full bg-red-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /><span className="ms-2 truncate rounded-md bg-surface px-2 py-0.5 text-2xs text-muted">https://{v.domain}</span></div>
              <div className="relative p-5 text-white" style={{ background: `linear-gradient(135deg, #05070d, ${v.primary} 60%, ${v.accent} 140%)` }}>
                <div className="mb-6 flex items-center gap-2">
                  {v.logoWhiteUrl || v.logoUrl ? <img src={v.logoWhiteUrl ?? v.logoUrl!} alt="" className="h-8 w-auto max-w-[12rem]" /> : <><span className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-extrabold" style={{ background: `linear-gradient(135deg, ${v.primary}, ${v.accent})` }}>{monogram(v.displayName)}</span><span className="text-sm font-extrabold">{v.displayName}</span></>}
                </div>
                <p className="text-xl font-extrabold leading-tight">{v.headline}</p>
                <p className="mt-1 text-xs text-white/75">{v.tagline}</p>
                <div className="mt-4 flex gap-1.5 rounded-xl bg-white p-1.5"><span className="flex-1 rounded-lg bg-slate-100 px-2 py-1.5 text-2xs text-slate-500">Search…</span><span className="rounded-lg px-3 py-1.5 text-2xs font-bold text-white" style={{ background: `linear-gradient(120deg, ${v.primary}, ${v.accent})` }}>Search</span></div>
              </div>
              <div className="grid grid-cols-2 gap-2 bg-surface p-3">
                {['/preview-media/stock/house-1.jpg', '/preview-media/stock/flat-2.jpg'].map((src) => <div key={src} className="overflow-hidden rounded-xl border border-line"><img src={src} alt="" className="aspect-[4/3] w-full object-cover" /><div className="p-2"><div className="h-2 w-2/3 rounded" style={{ background: v.primary }} /><div className="mt-1 h-1.5 w-1/2 rounded bg-line" /></div></div>)}
              </div>
              <p className={clsx('bg-surface pb-3 text-center text-2xs text-muted', v.hidePoweredBy && 'invisible')}>Powered by Stateown</p>
            </div>
            <a className="btn-secondary mt-3 w-full" href={`/explore?site=${v.slug === 'new-site' ? v.agencySlug ?? v.builderSlug : v.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />Open full website (after saving)</a>
          </div>
        </div>
      </div>
    </div>
  );
}
