import { useMemo, useState, type FormEvent, type ReactNode, type SelectHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import {
  BadgeCheck, Bath, BedDouble, Bell, Building, Building2, CalendarClock, ChevronLeft, ChevronRight, Heart, Home, LogOut, MapPin, MessageCircle,
  Phone, Ruler, Search, Send, ShieldCheck, Store, Trees, UserRound, Users,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { useSizeLabel } from '@/components/domain';
import { Badge, Button, EmptyState, Field, Input, PageLoader, Textarea } from '@/components/ui';
import { formatDate, formatPkr } from '@/lib/format';
import { useUi } from '@/store/ui';
import { Calculators } from '@/pages/StakeholderPublic';
import { CLIENT_EMAIL, PREVIEW_PASSWORD } from '@/preview/config';
import links from '@/preview/fixtures/links.json';
import { client, useClient, useMarket, type Listing, type Market, type Project } from './data';

const human = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const TYPE_ICON: Record<string, ReactNode> = { HOUSE: <Home />, FLAT: <Building />, RESIDENTIAL_PLOT: <MapPin />, COMMERCIAL_PLOT: <MapPin />, SHOP: <Store />, OFFICE: <Building2 />, FARMHOUSE: <Trees /> };
const TYPES = ['HOUSE', 'FLAT', 'RESIDENTIAL_PLOT', 'COMMERCIAL_PLOT', 'SHOP', 'OFFICE', 'FARMHOUSE'];

/** Native select with the app's field styling; options are written as children. */
function Select({ label, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return <Field label={label} className={className}>{(id) => <select id={id} className="input" {...rest}>{children}</select>}</Field>;
}

function useData(): Market | null {
  return useMarket().data ?? null;
}

// ── Shell ──────────────────────────────────────────────────────────────────────

function Shell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const me = useClient();
  const { lang, setLang } = useUi();
  const nav = 'whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-muted transition hover:bg-ink/[0.05] hover:text-ink';
  return (
    <div className="min-h-screen bg-canvas">
      <div className="bg-brand-700 px-4 py-1.5 text-center text-xs font-medium text-white">Preview release 2 · marketplace with sample listings · inquiries are not sent</div>
      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3">
          <Link to="/explore" className="flex items-center gap-2">
            <BrandLogo className="h-7" />
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-2xs font-bold uppercase tracking-wider text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">Explore</span>
          </Link>
          <nav className="order-3 flex w-full gap-1 overflow-x-auto lg:order-none lg:ms-6 lg:w-auto">
            <NavLink to="/explore/search?purpose=SALE" className={nav}>Buy</NavLink>
            <NavLink to="/explore/search?purpose=RENT" className={nav}>Rent</NavLink>
            <NavLink to="/explore/projects" className={nav}>New projects</NavLink>
            <NavLink to="/explore/agencies" className={nav}>Agencies</NavLink>
            <NavLink to="/explore/dealers" className={nav}>Verified dealers</NavLink>
          </nav>
          <div className="ms-auto flex items-center gap-1.5">
            <button type="button" className="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface-2" onClick={() => setLang(lang === 'en' ? 'ur' : 'en')}>{lang === 'en' ? 'اردو' : 'English'}</button>
            <Link to="/explore/account?tab=saved" className="icon-btn relative" aria-label="Saved properties">
              <Heart className="h-[18px] w-[18px]" />
              {me.saved.length > 0 && <span className="absolute end-0.5 top-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{me.saved.length}</span>}
            </Link>
            {me.signedIn ? (
              <Link to="/explore/account" className="btn-ghost !h-9 !rounded-full !px-3"><UserRound className="h-4 w-4" /><span className="hidden xl:inline">My account</span></Link>
            ) : (
              <Link to="/explore/signin" className="btn-primary !h-9 !rounded-full !px-4">Sign in</Link>
            )}
            <Link to="/login" className="hidden whitespace-nowrap text-xs font-medium text-muted hover:text-brand-600 xl:inline">For agencies →</Link>
          </div>
        </div>
      </header>
      <main className={clsx('mx-auto px-4 py-6', wide ? 'max-w-7xl' : 'max-w-6xl')}>{children}</main>
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-sm sm:grid-cols-3">
          <div>
            <BrandLogo className="h-6" />
            <p className="mt-2 text-xs text-muted">Every Property. Every Lead. One Platform. Listings come straight from agencies, builders and dealers who run their business on Stateown.</p>
          </div>
          <div className="space-y-1.5">
            <p className="font-semibold">Explore</p>
            <Link className="block text-muted hover:text-brand-600" to="/explore/search?purpose=SALE">Properties for sale</Link>
            <Link className="block text-muted hover:text-brand-600" to="/explore/search?purpose=RENT">Properties for rent</Link>
            <Link className="block text-muted hover:text-brand-600" to="/explore/projects">New projects</Link>
          </div>
          <div className="space-y-1.5">
            <p className="font-semibold">Support</p>
            <p className="text-muted">NaiqLabs · connect@naiqlabs.com</p>
            <p className="text-muted">+92 303 0361644</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Loading() {
  return <Shell><PageLoader /></Shell>;
}

// ── Cards ──────────────────────────────────────────────────────────────────────

function Photo({ src, type, className }: { src?: string | null; type: string; className?: string }) {
  if (src) return <img src={src} alt="" loading="lazy" className={clsx('h-full w-full object-cover', className)} />;
  return (
    <div className={clsx('flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-100 via-surface-2 to-brand-50 text-brand-400 dark:from-brand-500/20 dark:to-surface-2 [&_svg]:h-10 [&_svg]:w-10', className)}>
      {TYPE_ICON[type] ?? <Building2 />}
    </div>
  );
}

function SaveButton({ id, className }: { id: string; className?: string }) {
  const me = useClient();
  const on = me.saved.includes(id);
  return (
    <button
      type="button"
      aria-label={on ? 'Remove from saved' : 'Save'}
      onClick={(e) => (e.preventDefault(), client.toggleSaved(id))}
      className={clsx('flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-sm transition hover:scale-105', className)}
    >
      <Heart className={clsx('h-4 w-4', on ? 'fill-red-500 text-red-500' : 'text-slate-600')} />
    </button>
  );
}

function PriceText({ l, className }: { l: Pick<Listing, 'price' | 'purpose'>; className?: string }) {
  return (
    <span className={clsx('ltr-nums font-bold text-brand-600', className)}>
      {formatPkr(l.price)}
      {l.purpose === 'RENT' && <span className="text-xs font-normal text-muted"> / month</span>}
    </span>
  );
}

function ListingCard({ l, m }: { l: Listing; m: Market }) {
  const { t } = useTranslation();
  const size = useSizeLabel();
  const agency = m.agencies.find((a) => a.slug === l.agencySlug);
  return (
    <Link to={`/explore/property/${l.id}`} className="card group block overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative aspect-[4/3] overflow-hidden bg-surface-2">
        <Photo src={l.images[0]} type={l.type} className="transition duration-500 group-hover:scale-105" />
        <span className="absolute start-2 top-2 flex gap-1">
          <span className="rounded-full bg-white/95 px-2 py-0.5 text-2xs font-semibold text-slate-800 shadow-sm">{l.purpose === 'RENT' ? 'For rent' : 'For sale'}</span>
          {l.featured && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-2xs font-semibold text-amber-950 shadow-sm">Featured</span>}
        </span>
        <SaveButton id={l.id} className="absolute end-2 top-2" />
        {l.images.length > 1 && <span className="absolute bottom-2 end-2 rounded-full bg-black/55 px-2 py-0.5 text-2xs text-white">{l.images.length} photos</span>}
      </div>
      <div className="space-y-1 p-3">
        <PriceText l={l} className="text-lg" />
        <p className="line-clamp-1 font-medium">{l.title}</p>
        <p className="line-clamp-1 flex items-center gap-1 text-xs text-muted"><MapPin className="h-3.5 w-3.5 shrink-0" />{[l.block, l.area, l.city].filter(Boolean).join(', ')}</p>
        <p className="flex flex-wrap gap-3 pt-1 text-xs text-muted">
          <span className="flex items-center gap-1"><Ruler className="h-3.5 w-3.5" />{size(l.size, l.sizeUnit as never)}</span>
          {!!l.beds && <span className="flex items-center gap-1"><BedDouble className="h-3.5 w-3.5" />{l.beds}</span>}
          {!!l.baths && <span className="flex items-center gap-1"><Bath className="h-3.5 w-3.5" />{l.baths}</span>}
          <span className="ms-auto">{t(`enums.propertyType.${l.type}`)}</span>
        </p>
        <p className="flex items-center gap-1 border-t border-line pt-2 text-2xs text-muted">
          {agency?.verified && <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />}
          <span className="truncate">{agency?.name}</span>
          {l.verified && <span className="ms-auto font-semibold text-emerald-700 dark:text-emerald-400">Verified listing</span>}
        </p>
      </div>
    </Link>
  );
}

function ProjectCard({ p, m }: { p: Project; m: Market }) {
  const builder = m.builders.find((b) => b.slug === p.builderSlug);
  return (
    <Link to={`/explore/projects/${p.slug}`} className="card group block overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative aspect-[16/9] overflow-hidden bg-surface-2">
        <Photo src={p.cover} type={p.type === 'COMMERCIAL' ? 'OFFICE' : 'FLAT'} className="transition duration-500 group-hover:scale-105" />
        <span className="absolute start-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-2xs font-semibold text-slate-800 shadow-sm">{human(p.status)}</span>
      </div>
      <div className="space-y-1.5 p-3">
        <p className="font-semibold">{p.name}</p>
        <p className="text-xs text-muted">{builder?.name} · {p.area}, {p.city}</p>
        <p className="text-sm">From <span className="ltr-nums font-bold text-brand-600">{formatPkr(p.priceFrom)}</span></p>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand-500" style={{ width: `${p.progressPct}%` }} /></div>
        <p className="flex justify-between text-2xs text-muted"><span>{p.progressPct}% built</span><span>{p.available} of {p.total} units available</span></p>
      </div>
    </Link>
  );
}

// ── Home ───────────────────────────────────────────────────────────────────────

export function ExploreHomePage() {
  const m = useData();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'SALE' | 'RENT' | 'PROJECTS'>('SALE');
  const [f, setF] = useState({ city: '', type: '', q: '' });
  if (!m) return <Loading />;
  const cities = [...new Set(m.listings.map((l) => l.city))].sort();
  const search = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'PROJECTS') return navigate(`/explore/projects${f.city ? `?city=${encodeURIComponent(f.city)}` : ''}`);
    const p = new URLSearchParams({ purpose: mode, ...(f.city && { city: f.city }), ...(f.type && { type: f.type }), ...(f.q && { q: f.q }) });
    navigate(`/explore/search?${p}`);
  };
  const featured = m.listings.filter((l) => l.featured).slice(0, 8);
  const fresh = [...m.listings].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 8);
  return (
    <Shell wide>
      <section className="relative -mx-4 -mt-6 overflow-hidden bg-gradient-to-br from-brand-800 via-brand-700 to-indigo-700 px-4 pb-16 pt-14 text-white">
        <div className="mx-auto max-w-4xl text-center">
          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">Find your next property, anywhere in Pakistan</h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-white/80 md:text-base">{m.listings.length} listings from {m.agencies.length} agencies and {m.builders.length} builders — homes, plots, shops and new projects, no sign-in needed.</p>
          <form onSubmit={search} className="mx-auto mt-8 rounded-2xl bg-white p-3 text-start text-ink shadow-2xl dark:bg-surface">
            <div className="mb-3 flex gap-1">
              {(['SALE', 'RENT', 'PROJECTS'] as const).map((x) => (
                <button key={x} type="button" onClick={() => setMode(x)} className={clsx('rounded-full px-4 py-1.5 text-sm font-semibold transition', mode === x ? 'bg-brand-600 text-white' : 'text-muted hover:bg-surface-2')}>
                  {x === 'SALE' ? 'Buy' : x === 'RENT' ? 'Rent' : 'New projects'}
                </button>
              ))}
            </div>
            <div className="grid gap-2 md:grid-cols-[1fr_1fr_1.4fr_auto]">
              <Select aria-label="City" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}>
                <option value="">All cities</option>
                {cities.map((c) => <option key={c}>{c}</option>)}
              </Select>
              <Select aria-label="Property type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} disabled={mode === 'PROJECTS'}>
                <option value="">All types</option>
                {TYPES.map((x) => <option key={x} value={x}>{human(x)}</option>)}
              </Select>
              <Input aria-label="Area or keyword" placeholder="Area, society or keyword (e.g. DHA, Bahria)" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} disabled={mode === 'PROJECTS'} />
              <Button type="submit" size="lg"><Search className="h-4 w-4" />Search</Button>
            </div>
          </form>
        </div>
      </section>

      <section className="-mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          [m.listings.length, 'Live listings', <Home key="h" className="h-5 w-5" />],
          [m.agencies.length, 'Agencies', <Users key="u" className="h-5 w-5" />],
          [m.projects.length, 'New projects', <Building key="b" className="h-5 w-5" />],
          [m.dealers.filter((d) => d.standing === 'APPROVED').length, 'Verified dealers', <ShieldCheck key="s" className="h-5 w-5" />],
        ].map(([n, label, icon]) => (
          <div key={String(label)} className="card flex items-center gap-3 p-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10">{icon}</span>
            <span><span className="block text-xl font-bold">{n as number}</span><span className="text-xs text-muted">{label as string}</span></span>
          </div>
        ))}
      </section>

      <Section title="Browse by type">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {TYPES.map((x) => (
            <Link key={x} to={`/explore/search?type=${x}`} className="card flex flex-col items-center gap-2 p-4 text-center transition hover:border-brand-400 hover:shadow-md [&_svg]:h-6 [&_svg]:w-6">
              <span className="text-brand-600">{TYPE_ICON[x]}</span>
              <span className="text-sm font-medium">{human(x)}</span>
              <span className="text-2xs text-muted">{m.listings.filter((l) => l.type === x).length} listings</span>
            </Link>
          ))}
        </div>
      </Section>

      <Section title="Featured properties" more={{ to: '/explore/search', label: 'See all' }}>
        <Grid>{featured.map((l) => <ListingCard key={l.id} l={l} m={m} />)}</Grid>
      </Section>

      <Section title="New projects by builders" more={{ to: '/explore/projects', label: 'All projects' }}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{m.projects.slice(0, 6).map((p) => <ProjectCard key={p.slug} p={p} m={m} />)}</div>
      </Section>

      <Section title="Just listed" more={{ to: '/explore/search?sort=newest', label: 'See all' }}>
        <Grid>{fresh.map((l) => <ListingCard key={l.id} l={l} m={m} />)}</Grid>
      </Section>

      <Section title="Popular cities">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {cities.map((c) => (
            <Link key={c} to={`/explore/search?city=${encodeURIComponent(c)}`} className="card p-4 transition hover:border-brand-400">
              <p className="font-semibold">{c}</p>
              <p className="text-xs text-muted">{m.listings.filter((l) => l.city === c).length} properties</p>
            </Link>
          ))}
        </div>
      </Section>

      <Section title="Trusted agencies" more={{ to: '/explore/agencies', label: 'All agencies' }}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{m.agencies.slice(0, 4).map((a) => <AgencyCard key={a.slug} slug={a.slug} m={m} />)}</div>
      </Section>

      <section className="mt-12 grid gap-4 rounded-2xl bg-surface p-6 ring-1 ring-line md:grid-cols-[1fr_auto] md:items-center">
        <div>
          <p className="text-lg font-bold">Are you an agency, builder or dealer?</p>
          <p className="text-sm text-muted">Run your listings, leads, deals and projects on Stateown — every listing you publish shows here automatically.</p>
        </div>
        <Link to="/login" className="btn-primary">Sign in to Stateown</Link>
      </section>
    </Shell>
  );
}

function Section({ title, more, children }: { title: string; more?: { to: string; label: string }; children: ReactNode }) {
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-end justify-between gap-2">
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {more && <Link to={more.to} className="text-sm font-medium text-brand-600 hover:underline">{more.label} →</Link>}
      </div>
      {children}
    </section>
  );
}
function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>;
}

// ── Search ─────────────────────────────────────────────────────────────────────

export function ExploreSearchPage() {
  const m = useData();
  const [params, setParams] = useSearchParams();
  const me = useClient();
  const navigate = useNavigate();
  const [shown, setShown] = useState(24);
  const get = (k: string) => params.get(k) ?? '';
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
    setShown(24);
  };
  const results = useMemo(() => {
    if (!m) return [];
    const q = get('q').toLowerCase();
    const r = m.listings.filter((l) =>
      (!get('purpose') || l.purpose === get('purpose')) &&
      (!get('city') || l.city === get('city')) &&
      (!get('type') || l.type === get('type')) &&
      (!get('min') || l.price >= Number(get('min'))) &&
      (!get('max') || l.price <= Number(get('max'))) &&
      (!get('beds') || (l.beds ?? 0) >= Number(get('beds'))) &&
      (!get('verified') || l.verified) &&
      (!q || `${l.title} ${l.area} ${l.block ?? ''} ${l.city}`.toLowerCase().includes(q)),
    );
    const sort = get('sort') || 'featured';
    return r.sort((a, b) => sort === 'price-asc' ? a.price - b.price : sort === 'price-desc' ? b.price - a.price : sort === 'newest' ? b.publishedAt.localeCompare(a.publishedAt) : Number(b.featured) - Number(a.featured));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, params]);
  if (!m) return <Loading />;
  const cities = [...new Set(m.listings.map((l) => l.city))].sort();
  const label = [get('purpose') === 'RENT' ? 'For rent' : get('purpose') === 'SALE' ? 'For sale' : 'All properties', get('type') && human(get('type')), get('city') && `in ${get('city')}`, get('q') && `“${get('q')}”`].filter(Boolean).join(' · ');
  const saveSearch = () => {
    if (!me.signedIn) return navigate(`/explore/signin?next=${encodeURIComponent(`/explore/search?${params}`)}`);
    client.saveSearch(label, params.toString());
  };
  return (
    <Shell wide>
      <div className="grid gap-6 lg:grid-cols-[17rem_1fr]">
        <aside className="card h-fit space-y-3 p-4 lg:sticky lg:top-24">
          <p className="font-semibold">Filters</p>
          <div className="flex gap-1 rounded-full bg-surface-2 p-1">
            {[['', 'All'], ['SALE', 'Buy'], ['RENT', 'Rent']].map(([v, l]) => (
              <button key={v} type="button" onClick={() => set('purpose', v)} className={clsx('flex-1 rounded-full py-1 text-sm font-medium', get('purpose') === v ? 'bg-surface text-ink shadow-sm' : 'text-muted')}>{l}</button>
            ))}
          </div>
          <Select label="City" value={get('city')} onChange={(e) => set('city', e.target.value)}><option value="">All cities</option>{cities.map((c) => <option key={c}>{c}</option>)}</Select>
          <Select label="Type" value={get('type')} onChange={(e) => set('type', e.target.value)}><option value="">All types</option>{TYPES.map((x) => <option key={x} value={x}>{human(x)}</option>)}</Select>
          <Input label="Area or keyword" value={get('q')} onChange={(e) => set('q', e.target.value)} placeholder="DHA, Bahria, Gulberg…" />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Min price" inputMode="numeric" value={get('min')} onChange={(e) => set('min', e.target.value.replace(/\D/g, ''))} />
            <Input label="Max price" inputMode="numeric" value={get('max')} onChange={(e) => set('max', e.target.value.replace(/\D/g, ''))} />
          </div>
          <Select label="Bedrooms" value={get('beds')} onChange={(e) => set('beds', e.target.value)}><option value="">Any</option>{[1, 2, 3, 4, 5].map((b) => <option key={b} value={b}>{b}+</option>)}</Select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!get('verified')} onChange={(e) => set('verified', e.target.checked ? '1' : '')} />Verified listings only</label>
          <Button variant="secondary" className="w-full" onClick={() => setParams({}, { replace: true })}>Clear filters</Button>
        </aside>
        <div>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="me-auto">
              <h1 className="text-xl font-bold">{label}</h1>
              <p className="text-sm text-muted">{results.length} properties</p>
            </div>
            <Button variant="secondary" onClick={saveSearch}><Bell className="h-4 w-4" />Save search &amp; get alerts</Button>
            <Select aria-label="Sort" value={get('sort') || 'featured'} onChange={(e) => set('sort', e.target.value)} className="!w-auto">
              <option value="featured">Featured first</option>
              <option value="newest">Newest</option>
              <option value="price-asc">Price: low to high</option>
              <option value="price-desc">Price: high to low</option>
            </Select>
          </div>
          {results.length ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{results.slice(0, shown).map((l) => <ListingCard key={l.id} l={l} m={m} />)}</div>
              {shown < results.length && <div className="mt-6 text-center"><Button variant="secondary" onClick={() => setShown(shown + 24)}>Show more ({results.length - shown})</Button></div>}
            </>
          ) : (
            <EmptyState title="No properties match these filters" hint="Try another city or a wider price range." icon={<Search className="h-6 w-6" />} />
          )}
        </div>
      </div>
    </Shell>
  );
}

// ── Property ───────────────────────────────────────────────────────────────────

export function ExplorePropertyPage() {
  const { id } = useParams();
  const m = useData();
  const { t } = useTranslation();
  const size = useSizeLabel();
  const [img, setImg] = useState(0);
  if (!m) return <Loading />;
  const l = m.listings.find((x) => x.id === id);
  if (!l) return <Shell><EmptyState title="This listing is no longer available" icon={<Search className="h-6 w-6" />} /></Shell>;
  const agency = m.agencies.find((a) => a.slug === l.agencySlug)!;
  const agent = agency.agents.find((a) => a.id === l.agentId) ?? agency.agents[0];
  const similar = m.listings.filter((x) => x.id !== l.id && x.type === l.type && x.purpose === l.purpose).slice(0, 4);
  const facts: [string, ReactNode][] = [
    ['Type', t(`enums.propertyType.${l.type}`)], ['Purpose', l.purpose === 'RENT' ? 'Rent' : 'Sale'], ['Size', size(l.size, l.sizeUnit as never)],
    ...(l.beds ? [['Bedrooms', l.beds] as [string, ReactNode]] : []), ...(l.baths ? [['Bathrooms', l.baths] as [string, ReactNode]] : []),
    ['Location', [l.block, l.area, l.city].filter(Boolean).join(', ')], ['Listed', formatDate(l.publishedAt)], ['Reference', l.id.slice(-6).toUpperCase()],
  ];
  const n = Math.max(l.images.length, 1);
  return (
    <Shell wide>
      <Link to="/explore/search" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-600"><ChevronLeft className="h-4 w-4" />Back to results</Link>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-5">
          <div className="card overflow-hidden">
            <div className="relative aspect-[16/10] bg-surface-2">
              <Photo src={l.images[img]} type={l.type} />
              {n > 1 && (
                <>
                  <button type="button" aria-label="Previous photo" className="absolute start-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow" onClick={() => setImg((img - 1 + n) % n)}><ChevronLeft className="h-5 w-5 text-slate-700" /></button>
                  <button type="button" aria-label="Next photo" className="absolute end-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow" onClick={() => setImg((img + 1) % n)}><ChevronRight className="h-5 w-5 text-slate-700" /></button>
                </>
              )}
              <SaveButton id={l.id} className="absolute end-3 top-3 !h-10 !w-10" />
            </div>
            {l.images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto p-2">
                {l.images.map((src, i) => (
                  <button key={src} type="button" onClick={() => setImg(i)} className={clsx('h-16 w-24 shrink-0 overflow-hidden rounded-lg ring-2', i === img ? 'ring-brand-500' : 'ring-transparent')}><img src={src} alt="" className="h-full w-full object-cover" /></button>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="flex flex-wrap gap-1.5">
              <Badge color={l.purpose === 'RENT' ? 'purple' : 'blue'}>{l.purpose === 'RENT' ? 'For rent' : 'For sale'}</Badge>
              {l.verified && <Badge color="green">Verified listing</Badge>}
              {l.featured && <Badge color="amber">Featured</Badge>}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">{l.title}</h1>
            <p className="mt-1 flex items-center gap-1 text-sm text-muted"><MapPin className="h-4 w-4" />{[l.block, l.area, l.city].filter(Boolean).join(', ')}</p>
            <PriceText l={l} className="mt-2 block text-3xl" />
          </div>
          <div className="card grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4">
            {facts.map(([k, v]) => <div key={k} className="bg-surface p-3"><p className="text-2xs uppercase tracking-wide text-muted">{k}</p><p className="mt-0.5 text-sm font-semibold">{v}</p></div>)}
          </div>
          <div className="card p-4">
            <p className="mb-2 font-semibold">Description</p>
            <p className="whitespace-pre-line text-sm leading-relaxed text-ink-2">{l.description}</p>
            {l.amenities.length > 0 && (
              <>
                <p className="mb-2 mt-4 font-semibold">Features</p>
                <div className="flex flex-wrap gap-1.5">{l.amenities.map((a) => <span key={a} className="chip bg-surface-2">{a}</span>)}</div>
              </>
            )}
          </div>
          <div className="card p-4">
            <p className="mb-3 font-semibold">{l.purpose === 'RENT' ? 'Rental yield' : 'Loan and installment calculator'}</p>
            <Calculators price={l.price} rent={l.purpose === 'RENT'} />
          </div>
          {similar.length > 0 && (
            <div>
              <p className="mb-3 text-lg font-bold">Similar properties</p>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{similar.map((x) => <ListingCard key={x.id} l={x} m={m} />)}</div>
            </div>
          )}
        </div>
        <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
          <div className="card p-4">
            <Link to={`/explore/agencies/${agency.slug}`} className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-lg font-bold text-white">{agency.name[0]}</span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 font-semibold">{agency.name}{agency.verified && <BadgeCheck className="h-4 w-4 text-emerald-600" />}</span>
                <span className="block text-xs text-muted">{agent?.name} · {agency.city}</span>
              </span>
            </Link>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <a href={`tel:${agency.phone.replace(/\s/g, '')}`} className="btn-secondary"><Phone className="h-4 w-4" />Call</a>
              <a href={`https://wa.me/${agency.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi, I saw "${l.title}" on Stateown Explore.`)}`} target="_blank" rel="noopener noreferrer" className="btn-primary !bg-emerald-600 hover:!bg-emerald-700"><MessageCircle className="h-4 w-4" />WhatsApp</a>
            </div>
          </div>
          <InquiryForm listingId={l.id} title={`Ask ${agency.name} about this property`} />
          <VisitForm listingId={l.id} />
        </aside>
      </div>
    </Shell>
  );
}

function InquiryForm({ listingId, projectSlug, title }: { listingId?: string; projectSlug?: string; title: string }) {
  const me = useClient();
  const [f, setF] = useState({ name: me.signedIn ? me.name : '', phone: me.signedIn ? '0300 1234567' : '', message: 'I am interested. Please share more details.' });
  const [sent, setSent] = useState(false);
  if (sent) {
    return (
      <div className="card p-4 text-center">
        <p className="font-semibold text-emerald-700 dark:text-emerald-400">Thank you — the agency will contact you shortly.</p>
        <p className="mt-1 text-xs text-muted">{me.signedIn ? 'You can follow it under My account → Inquiries.' : 'Sign in to keep track of your inquiries.'}</p>
      </div>
    );
  }
  return (
    <form className="card space-y-2.5 p-4" onSubmit={(e) => (e.preventDefault(), client.inquire({ ...f, listingId, projectSlug }), setSent(true))}>
      <p className="font-semibold">{title}</p>
      <Input label="Your name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <Input label="Mobile number" required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <Textarea label="Message" rows={3} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
      <Button type="submit" className="w-full"><Send className="h-4 w-4" />Send inquiry</Button>
    </form>
  );
}

function VisitForm({ listingId }: { listingId: string }) {
  const me = useClient();
  const navigate = useNavigate();
  const [when, setWhen] = useState('');
  const [done, setDone] = useState(false);
  if (done) return <div className="card p-4 text-center text-sm font-medium text-emerald-700 dark:text-emerald-400">Visit requested — the agent will confirm the time.</div>;
  return (
    <form
      className="card space-y-2.5 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!me.signedIn) return navigate(`/explore/signin?next=/explore/property/${listingId}`);
        client.visit({ listingId, when, note: '' });
        setDone(true);
      }}
    >
      <p className="flex items-center gap-2 font-semibold"><CalendarClock className="h-4 w-4 text-brand-600" />Book a site visit</p>
      <Input type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Preferred time" />
      <Button type="submit" variant="secondary" className="w-full">{me.signedIn ? 'Request visit' : 'Sign in to book a visit'}</Button>
    </form>
  );
}

// ── Projects ───────────────────────────────────────────────────────────────────

export function ExploreProjectsPage() {
  const m = useData();
  const [params] = useSearchParams();
  const [city, setCity] = useState(params.get('city') ?? '');
  if (!m) return <Loading />;
  const list = m.projects.filter((p) => !city || p.city === city);
  return (
    <Shell wide>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="me-auto">
          <h1 className="text-2xl font-bold">New projects</h1>
          <p className="text-sm text-muted">Apartments, housing societies and commercial projects straight from the builders, with live construction progress and payment plans.</p>
        </div>
        <Select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className="!w-48"><option value="">All cities</option>{[...new Set(m.projects.map((p) => p.city))].map((c) => <option key={c}>{c}</option>)}</Select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((p) => <ProjectCard key={p.slug} p={p} m={m} />)}</div>
      <Section title="Builders and developers">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {m.builders.map((b) => (
            <div key={b.slug} className="card p-4">
              <p className="flex items-center gap-1 font-semibold">{b.name}{b.verified && <BadgeCheck className="h-4 w-4 text-emerald-600" />}</p>
              <p className="text-xs text-muted">{b.city} · since {b.since}</p>
              <p className="mt-2 line-clamp-2 text-xs text-ink-2">{b.about}</p>
              <p className="mt-2 text-xs font-medium text-brand-600">{m.projects.filter((p) => p.builderSlug === b.slug).length} projects</p>
            </div>
          ))}
        </div>
      </Section>
    </Shell>
  );
}

export function ExploreProjectPage() {
  const { slug } = useParams();
  const m = useData();
  if (!m) return <Loading />;
  const p = m.projects.find((x) => x.slug === slug);
  if (!p) return <Shell><EmptyState title="Project not found" /></Shell>;
  const b = m.builders.find((x) => x.slug === p.builderSlug);
  const down = Math.round((p.priceFrom * p.plan.downPct) / 100);
  const monthly = Math.round((p.priceFrom * (100 - p.plan.downPct - p.plan.possessionPct)) / 100 / p.plan.months);
  return (
    <Shell wide>
      <Link to="/explore/projects" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-600"><ChevronLeft className="h-4 w-4" />All projects</Link>
      <div className="card overflow-hidden">
        <div className="relative aspect-[21/8] bg-surface-2"><Photo src={p.cover} type="FLAT" /></div>
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap gap-1.5"><Badge color="blue">{human(p.status)}</Badge><Badge color="green">{p.standing === 'APPROVED' ? 'Approved project' : human(p.standing)}</Badge></div>
            <h1 className="mt-2 text-2xl font-bold">{p.name}</h1>
            <p className="text-sm text-muted">by {b?.name} · {p.area}, {p.city}</p>
          </div>
          <div className="card grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4">
            {[['Price from', formatPkr(p.priceFrom)], ['Units available', `${p.available} of ${p.total}`], ['Construction', `${p.progressPct}%`], ['Possession', formatDate(p.possession)]].map(([k, v]) => (
              <div key={k} className="bg-surface p-3"><p className="text-2xs uppercase tracking-wide text-muted">{k}</p><p className="ltr-nums mt-0.5 text-sm font-semibold">{v}</p></div>
            ))}
          </div>
          <div className="card p-4">
            <p className="font-semibold">Construction progress</p>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand-500" style={{ width: `${p.progressPct}%` }} /></div>
            <p className="mt-3 text-sm leading-relaxed text-ink-2">{p.about}</p>
          </div>
          <div className="card overflow-hidden">
            <p className="p-4 pb-2 font-semibold">Unit types and prices</p>
            <table className="w-full text-sm">
              <tbody>{p.unitTypes.map((u) => <tr key={u.name} className="border-t border-line"><td className="px-4 py-2.5">{u.name}</td><td className="ltr-nums px-4 py-2.5 text-end font-semibold">{formatPkr(u.price)}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="card p-4">
            <p className="font-semibold">Payment plan (starting unit)</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Fact label={`Down payment (${p.plan.downPct}%)`} value={formatPkr(down)} />
              <Fact label={`${p.plan.months} monthly installments`} value={`${formatPkr(monthly)} / month`} />
              <Fact label={`On possession (${p.plan.possessionPct}%)`} value={formatPkr(Math.round((p.priceFrom * p.plan.possessionPct) / 100))} />
            </div>
          </div>
          {p.demoSite && <Link to={`/w/${links.site}/projects/${p.slug}`} className="text-sm font-medium text-brand-600 hover:underline">Open the builder’s own project page →</Link>}
        </div>
        <aside className="lg:sticky lg:top-24 lg:h-fit"><InquiryForm projectSlug={p.slug} title={`Ask ${b?.name ?? 'the builder'} about ${p.name}`} /></aside>
      </div>
    </Shell>
  );
}
function Fact({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-surface-2 p-3"><p className="text-xs text-muted">{label}</p><p className="ltr-nums mt-0.5 font-bold">{value}</p></div>;
}

// ── Agencies and dealers ───────────────────────────────────────────────────────

function AgencyCard({ slug, m }: { slug: string; m: Market }) {
  const a = m.agencies.find((x) => x.slug === slug)!;
  return (
    <Link to={`/explore/agencies/${a.slug}`} className="card flex gap-3 p-4 transition hover:border-brand-400 hover:shadow-md">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-lg font-bold text-white">{a.name[0]}</span>
      <span className="min-w-0">
        <span className="flex items-center gap-1 font-semibold">{a.name}{a.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" />}</span>
        <span className="block text-xs text-muted">{a.city} · since {a.since}</span>
        <span className="mt-1 block text-xs font-medium text-brand-600">{m.listings.filter((l) => l.agencySlug === a.slug).length} listings · {a.agents.length} agents</span>
      </span>
    </Link>
  );
}

export function ExploreAgenciesPage() {
  const m = useData();
  const [q, setQ] = useState('');
  if (!m) return <Loading />;
  const list = m.agencies.filter((a) => `${a.name} ${a.city}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Shell wide>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="me-auto"><h1 className="text-2xl font-bold">Real estate agencies</h1><p className="text-sm text-muted">Agencies that list on Stateown, with their agents and live listings.</p></div>
        <Input aria-label="Search agencies" placeholder="Search by name or city" value={q} onChange={(e) => setQ(e.target.value)} className="!w-64" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((a) => <AgencyCard key={a.slug} slug={a.slug} m={m} />)}</div>
    </Shell>
  );
}

export function ExploreAgencyPage() {
  const { slug } = useParams();
  const m = useData();
  if (!m) return <Loading />;
  const a = m.agencies.find((x) => x.slug === slug);
  if (!a) return <Shell><EmptyState title="Agency not found" /></Shell>;
  const list = m.listings.filter((l) => l.agencySlug === a.slug);
  return (
    <Shell wide>
      <div className="card flex flex-wrap items-center gap-4 p-5">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-600 text-2xl font-bold text-white">{a.name[0]}</span>
        <div className="me-auto min-w-0">
          <h1 className="flex items-center gap-1.5 text-2xl font-bold">{a.name}{a.verified && <BadgeCheck className="h-5 w-5 text-emerald-600" />}</h1>
          <p className="text-sm text-muted">{a.tagline}</p>
          <p className="mt-1 text-xs text-muted">{a.city} · since {a.since} · {list.length} listings</p>
        </div>
        <a href={`tel:${a.phone.replace(/\s/g, '')}`} className="btn-secondary"><Phone className="h-4 w-4" /><span className="ltr-nums">{a.phone}</span></a>
        {a.demoSite && <Link to={`/w/${a.slug}`} className="btn-primary">Agency website</Link>}
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div>
          <p className="mb-3 text-lg font-bold">Listings</p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((l) => <ListingCard key={l.id} l={l} m={m} />)}</div>
        </div>
        <aside className="space-y-4">
          <div className="card p-4"><p className="mb-2 font-semibold">About</p><p className="text-sm text-ink-2">{a.about}</p></div>
          <div className="card p-4">
            <p className="mb-2 font-semibold">Agents</p>
            {a.agents.map((g) => <p key={g.id} className="flex items-center gap-2 py-1.5 text-sm"><UserRound className="h-4 w-4 text-muted" />{g.name}</p>)}
          </div>
        </aside>
      </div>
    </Shell>
  );
}

export function ExploreDealersPage() {
  const m = useData();
  const [q, setQ] = useState('');
  if (!m) return <Loading />;
  const list = m.dealers.filter((d) => `${d.firm} ${d.name} ${d.memberNo} ${d.city}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Shell>
      <h1 className="text-2xl font-bold">Verified dealers and builders</h1>
      <p className="text-sm text-muted">Members of the estate agents’ association. Check a dealer’s membership before you pay a token or sign anything.</p>
      <Input aria-label="Search members" placeholder="Search by firm, name, member number or city" value={q} onChange={(e) => setQ(e.target.value)} className="mt-4" />
      <div className="card mt-4 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-start text-2xs uppercase tracking-wide text-muted">
            <tr><th className="px-4 py-2 text-start">Firm</th><th className="px-4 py-2 text-start">Member no.</th><th className="hidden px-4 py-2 text-start sm:table-cell">Type</th><th className="hidden px-4 py-2 text-start sm:table-cell">City</th><th className="px-4 py-2 text-start">Status</th></tr>
          </thead>
          <tbody>
            {list.map((d) => (
              <tr key={d.memberNo} className="border-t border-line">
                <td className="px-4 py-2.5"><p className="font-medium">{d.firm}</p><p className="text-xs text-muted">{d.name}</p></td>
                <td className="ltr-nums px-4 py-2.5 font-mono text-xs">{d.memberNo}</td>
                <td className="hidden px-4 py-2.5 sm:table-cell">{human(d.category)}</td>
                <td className="hidden px-4 py-2.5 sm:table-cell">{d.city}</td>
                <td className="px-4 py-2.5">{d.standing === 'APPROVED' ? <Badge color="green">Verified member</Badge> : <Badge color="amber">Application pending</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}

// ── Client account ─────────────────────────────────────────────────────────────

export function ExploreSignInPage() {
  const me = useClient();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const m = useData();
  const [f, setF] = useState({ email: CLIENT_EMAIL, password: PREVIEW_PASSWORD });
  if (me.signedIn) return <Navigate to={params.get('next') ?? '/explore/account'} replace />;
  return (
    <Shell>
      <form className="card mx-auto mt-6 max-w-md space-y-3 p-6" onSubmit={(e) => (e.preventDefault(), client.signIn(m), navigate(params.get('next') ?? '/explore/account'))}>
        <h1 className="text-xl font-bold">Sign in to your account</h1>
        <p className="text-sm text-muted">Save properties, get alerts for new listings, follow your inquiries and visits, and see your bookings and installments.</p>
        <p className="rounded-[10px] bg-brand-50 px-3 py-2 text-xs text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">Preview: the sample client account is filled in. Press Sign in.</p>
        <Input label="Email or mobile number" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <Input label="Password" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <Button type="submit" size="lg" className="w-full">Sign in</Button>
        <p className="text-center text-xs text-muted">New here? Signing up takes a mobile number and a one-time code (from release 3).</p>
      </form>
    </Shell>
  );
}

export function ExploreAccountPage() {
  const me = useClient();
  const m = useData();
  const [params, setParams] = useSearchParams();
  if (!me.signedIn) return <Navigate to="/explore/signin?next=/explore/account" replace />;
  if (!m) return <Loading />;
  const tab = params.get('tab') ?? 'saved';
  const saved = m.listings.filter((l) => me.saved.includes(l.id));
  const tabs = [['saved', `Saved (${saved.length})`], ['searches', `Alerts (${me.searches.length})`], ['inquiries', `Inquiries (${me.inquiries.length})`], ['visits', `Visits (${me.visits.length})`], ['bookings', 'My bookings'], ['profile', 'Profile']];
  const listing = (id?: string) => m.listings.find((l) => l.id === id);
  return (
    <Shell wide>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-600 text-lg font-bold text-white">{me.name[0]}</span>
        <div className="me-auto"><h1 className="text-xl font-bold">Assalam o Alaikum, {me.name.split(' ')[0]}</h1><p className="text-sm text-muted">{CLIENT_EMAIL}</p></div>
        <Button variant="secondary" onClick={() => client.signOut()}><LogOut className="h-4 w-4" />Sign out</Button>
      </div>
      <div className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setParams({ tab: k })} className={clsx('whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium', tab === k ? 'border-brand-600 text-brand-700 dark:text-brand-300' : 'border-transparent text-muted hover:text-ink')}>{label}</button>
        ))}
      </div>
      {tab === 'saved' && (saved.length ? <Grid>{saved.map((l) => <ListingCard key={l.id} l={l} m={m} />)}</Grid> : <EmptyState title="No saved properties yet" hint="Tap the heart on any listing to keep it here." icon={<Heart className="h-6 w-6" />} action={<Link to="/explore/search" className="btn-primary">Browse properties</Link>} />)}
      {tab === 'searches' && (me.searches.length ? (
        <div className="space-y-2">
          {me.searches.map((s) => {
            const p = new URLSearchParams(s.query);
            const count = m.listings.filter((l) => (!p.get('purpose') || l.purpose === p.get('purpose')) && (!p.get('city') || l.city === p.get('city')) && (!p.get('type') || l.type === p.get('type'))).length;
            return (
              <div key={s.id} className="card flex flex-wrap items-center gap-3 p-4">
                <Bell className="h-5 w-5 text-brand-600" />
                <div className="me-auto"><p className="font-medium">{s.label}</p><p className="text-xs text-muted">{count} matching now · alert by WhatsApp and e-mail when a new one is listed</p></div>
                <Link to={`/explore/search?${s.query}`} className="btn-secondary">View</Link>
                <Button variant="ghost" onClick={() => client.removeSearch(s.id)}>Remove</Button>
              </div>
            );
          })}
        </div>
      ) : <EmptyState title="No alerts yet" hint="Search for what you want, then press “Save search & get alerts”." icon={<Bell className="h-6 w-6" />} action={<Link to="/explore/search" className="btn-primary">Start a search</Link>} />)}
      {tab === 'inquiries' && (me.inquiries.length ? (
        <div className="space-y-2">
          {me.inquiries.map((i) => {
            const l = listing(i.listingId);
            const p = m.projects.find((x) => x.slug === i.projectSlug);
            return (
              <div key={i.id} className="card p-4">
                <p className="font-medium">{l?.title ?? p?.name ?? 'Inquiry'}</p>
                <p className="text-sm text-ink-2">“{i.message}”</p>
                <p className="mt-1 text-xs text-muted">Sent {formatDate(i.at)} · <span className="font-medium text-amber-700 dark:text-amber-400">Waiting for the agency’s reply</span></p>
              </div>
            );
          })}
        </div>
      ) : <EmptyState title="No inquiries yet" hint="Inquiries you send from a listing or project show here with their status." icon={<MessageCircle className="h-6 w-6" />} />)}
      {tab === 'visits' && (me.visits.length ? (
        <div className="space-y-2">
          {me.visits.map((v) => <div key={v.id} className="card p-4"><p className="font-medium">{listing(v.listingId)?.title}</p><p className="text-xs text-muted">Requested for {formatDate(v.when)} · <span className="font-medium text-amber-700 dark:text-amber-400">Awaiting confirmation</span></p></div>)}
        </div>
      ) : <EmptyState title="No visits booked" hint="Book a site visit from any listing." icon={<CalendarClock className="h-6 w-6" />} />)}
      {tab === 'bookings' && (
        <div className="card flex flex-wrap items-center gap-4 p-5">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10"><Home className="h-6 w-6" /></span>
          <div className="me-auto">
            <p className="font-semibold">Your booking with Yousuf Estate &amp; Builders</p>
            <p className="text-sm text-muted">Installment plan, payments and receipts, documents, property matches and maintenance requests.</p>
          </div>
          <Link to={`/portal/${links.clientPortal}`} className="btn-primary">Open my portal</Link>
        </div>
      )}
      {tab === 'profile' && (
        <div className="card max-w-lg space-y-3 p-5">
          <Input label="Full name" defaultValue={me.name} />
          <Input label="Mobile number" defaultValue="0300 1234567" />
          <Input label="Email" defaultValue={CLIENT_EMAIL} />
          <Select label="Alerts by"><option>WhatsApp and e-mail</option><option>WhatsApp only</option><option>E-mail only</option></Select>
          <Button>Save profile</Button>
        </div>
      )}
    </Shell>
  );
}
