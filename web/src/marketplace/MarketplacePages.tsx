import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type SelectHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import {
  ArrowRight, BadgeCheck, Bath, BedDouble, Bell, Building, Building2, CalendarClock, ChevronLeft, ChevronRight, Heart, Home, LogOut, MapPin, MessageCircle,
  Phone, Ruler, Search, Send, ShieldCheck, Sparkles, Store, Trees, TrendingUp, UserRound, Users,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { useSizeLabel } from '@/components/domain';
import { Badge, Button, EmptyState, Field, Input, PageLoader, Textarea } from '@/components/ui';
import { formatDate, formatPkr } from '@/lib/format';
import { useCountUp } from '@/lib/hooks';
import { useUi } from '@/store/ui';
import { Calculators } from '@/pages/StakeholderPublic';
import { CLIENT_EMAIL, PREVIEW_PASSWORD } from '@/preview/config';
import links from '@/preview/fixtures/links.json';
import { client, useClient, useMarket, type Agency, type Listing, type Market, type Project } from './data';
import { monogram, siteAdmin, useSite, type SiteConfig } from '@/sites/site';

const human = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const TYPE_ICON: Record<string, ReactNode> = { HOUSE: <Home />, FLAT: <Building />, RESIDENTIAL_PLOT: <MapPin />, COMMERCIAL_PLOT: <MapPin />, SHOP: <Store />, OFFICE: <Building2 />, FARMHOUSE: <Trees /> };
const TYPES = ['HOUSE', 'FLAT', 'RESIDENTIAL_PLOT', 'COMMERCIAL_PLOT', 'SHOP', 'OFFICE', 'FARMHOUSE'];
/** One spectrum gradient per property type, so the browse row reads as colour. */
const TYPE_GRAD: Record<string, string> = {
  HOUSE: 'from-blue-600 to-sky-400', FLAT: 'from-emerald-600 to-teal-400', RESIDENTIAL_PLOT: 'from-amber-500 to-yellow-300', COMMERCIAL_PLOT: 'from-lime-600 to-emerald-400',
  SHOP: 'from-sky-600 to-cyan-400', OFFICE: 'from-slate-900 to-blue-700', FARMHOUSE: 'from-green-700 to-lime-400',
};

/** Native select with the app's field styling; options are written as children. */
function Select({ label, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return <Field label={label} className={className}>{(id) => <select id={id} className="input" {...rest}>{children}</select>}</Field>;
}

function useData(): Market | null {
  const data = useMarket().data ?? null;
  const site = useSite();
  return useMemo(() => (data && site ? scope(data, site) : data), [data, site]);
}

const UNIT_TYPE: Record<string, string> = { APARTMENTS: 'FLAT', COMMERCIAL: 'OFFICE', HOUSING_SOCIETY: 'RESIDENTIAL_PLOT', FARMHOUSES: 'FARMHOUSE' };
const UNIT_PHOTOS: Record<string, string[]> = {
  FLAT: ['interior-1', 'interior-2', 'interior-3'], OFFICE: ['office-4', 'office-5'], RESIDENTIAL_PLOT: ['plot-1', 'plot-3'], FARMHOUSE: ['farm-2', 'farm-3'], SHOP: ['shop-1', 'shop-2'],
};
/**
 * A white-label site shows only its owner's things: an agency's listings and agents, a builder's
 * projects — and a builder's unsold unit types appear as listings, so its site is never empty.
 */
function scope(m: Market, site: SiteConfig): Market {
  const projects = site.showProjects ? m.projects.filter((p) => p.builderSlug === site.builderSlug) : [];
  const builders = m.builders.filter((b) => b.slug === site.builderSlug);
  let agencies = m.agencies.filter((a) => a.slug === site.agencySlug);
  let listings = site.showListings ? m.listings.filter((l) => l.agencySlug === site.agencySlug) : [];
  if (site.kind === 'BUILDER' && site.showListings) {
    const self: Agency = { slug: site.slug, name: site.displayName, city: builders[0]?.city ?? '', since: builders[0]?.since ?? 2000, tagline: site.tagline, about: builders[0]?.about ?? '', phone: site.phone, whatsapp: site.whatsapp, verified: true, agents: [], logo: site.logoUrl ?? undefined };
    agencies = [self];
    listings = projects.flatMap((p, i) => p.unitTypes.map((u, j) => {
      const type = /shop/i.test(u.name) ? 'SHOP' : /office/i.test(u.name) ? 'OFFICE' : UNIT_TYPE[p.type] ?? 'FLAT';
      const extra = UNIT_PHOTOS[type] ?? [];
      return {
        id: `${p.slug}~${j}`, agencySlug: site.slug, purpose: 'SALE' as const, type, title: `${u.name} in ${p.name}`, city: p.city, area: p.area, block: null,
        size: 0, sizeUnit: 'SQFT', price: u.price, beds: /(\d)\s*-?\s*bed/i.exec(u.name) ? Number(/(\d)/.exec(u.name)![1]) : null, baths: null, verified: true, featured: j === 0,
        images: [p.cover, ...extra.map((x) => `/preview-media/stock/${x}.jpg`)].filter(Boolean) as string[],
        description: `${u.name} in ${p.name}, ${p.area}, ${p.city}. ${p.plan.downPct}% down payment and ${p.plan.months} monthly installments. ${p.about}`,
        amenities: ['Gated community', 'Backup power', 'Parking', 'Installment plan'], publishedAt: new Date(Date.now() - (i * 3 + j) * 86_400_000).toISOString(),
      } satisfies Listing;
    }));
  }
  return { ...m, projects, builders, agencies, listings, dealers: [] };
}

/** Logo block for a white-label site (or the Stateown logo). */
function SiteLogo({ site, onDark, className }: { site: SiteConfig | null; onDark?: boolean; className?: string }) {
  if (!site) return <BrandLogo variant={onDark ? 'white' : 'horizontal'} className={className ?? 'h-7'} />;
  const url = onDark ? site.logoWhiteUrl ?? site.logoUrl : site.logoUrl;
  if (url) return <img src={url} alt={site.displayName} className={clsx('h-9 w-auto', className)} />;
  return (
    <span className="flex items-center gap-2">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-extrabold text-white shadow" style={{ background: `linear-gradient(135deg, ${site.primary}, ${site.accent})` }}>{monogram(site.displayName)}</span>
      <span className={clsx('text-base font-extrabold leading-tight', onDark ? 'text-white' : 'text-ink')}>{site.displayName}</span>
    </span>
  );
}

/** Fades and lifts children into view as they scroll in; `d` staggers siblings. */
function Reveal({ children, className, d = 0, as: Tag = 'div' }: { children: ReactNode; className?: string; d?: number; as?: 'div' | 'section' }) {
  const ref = useRef<HTMLDivElement & HTMLElement>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) return setInView(true);
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (setInView(true), io.disconnect()), { rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref} className={clsx('reveal', inView && 'in', className)} style={{ ['--d' as string]: d } as CSSProperties}>{children}</Tag>;
}

function Count({ n }: { n: number }) {
  return <>{useCountUp(n, 1400).toLocaleString('en-PK')}</>;
}

// ── Shell ──────────────────────────────────────────────────────────────────────

function Shell({ children, wide, bleed }: { children: ReactNode; wide?: boolean; bleed?: boolean }) {
  const me = useClient();
  const site = useSite();
  const navigate = useNavigate();
  const { lang, setLang } = useUi();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const onDark = !!bleed && !scrolled;
  const nav = ({ isActive }: { isActive: boolean }) =>
    clsx('group relative whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition', onDark ? (isActive ? 'text-white' : 'text-white/75 hover:text-white') : isActive ? 'text-ink' : 'text-muted hover:text-ink');
  const bar = <span className="grad-ocean absolute inset-x-3 -bottom-0.5 h-0.5 origin-left scale-x-0 rounded-full transition-transform duration-300 group-hover:scale-x-100" />;
  return (
    <div className={clsx('min-h-screen', site && 'site-themed')} style={site ? ({ '--site-a': site.primary, '--site-b': site.accent } as CSSProperties) : undefined}>
      {site ? (
        <div className="flex flex-wrap items-center justify-center gap-2 bg-slate-950 px-4 py-1.5 text-center text-xs font-semibold text-white">
          <span>White-label website preview · <b>{site.domain}</b> · set up in the Stateown Control Center</span>
          <button type="button" className="rounded-full bg-white/15 px-2.5 py-0.5 font-bold hover:bg-white/25" onClick={() => (siteAdmin.exit(), navigate('/explore?site='))}>Back to Stateown marketplace</button>
        </div>
      ) : (
        <div className="grad-spectrum animate-grad px-4 py-1.5 text-center text-xs font-bold text-slate-950">Preview release 2 · marketplace with sample listings · inquiries are not sent</div>
      )}
      <header className={clsx('sticky top-0 z-30 transition-all duration-300', scrolled ? 'border-b border-line/70 bg-surface/80 shadow-lift backdrop-blur-2xl' : 'bg-transparent', onDark && 'text-white [&_.icon-btn]:text-white/85')}>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3">
          <Link to="/explore" className="flex items-center gap-2">
            <SiteLogo site={site} onDark={onDark} />
            {!site && <span className="grad-ocean rounded-full px-2.5 py-0.5 text-2xs font-extrabold uppercase tracking-wider text-white shadow-sm">Explore</span>}
          </Link>
          <nav className="order-3 flex w-full gap-0.5 overflow-x-auto lg:order-none lg:ms-6 lg:w-auto">
            <NavLink to="/explore/search?purpose=SALE" className={nav}>Buy{bar}</NavLink>
            {site?.kind !== 'BUILDER' && <NavLink to="/explore/search?purpose=RENT" className={nav}>Rent{bar}</NavLink>}
            {(!site || site.showProjects) && <NavLink to="/explore/projects" className={nav}>{site ? 'Projects' : 'New projects'}{bar}</NavLink>}
            {!site && <NavLink to="/explore/agencies" className={nav}>Agencies{bar}</NavLink>}
            {!site && <NavLink to="/explore/dealers" className={nav}>Verified dealers{bar}</NavLink>}
            {site?.kind === 'AGENCY' && site.showAgents && <NavLink to={`/explore/agencies/${site.agencySlug}`} className={nav}>Our team{bar}</NavLink>}
          </nav>
          <div className="ms-auto flex items-center gap-1.5">
            <button type="button" className={clsx('rounded-full px-2.5 py-1 text-xs font-semibold hover:bg-ink/[0.05]', onDark ? 'text-white/80' : 'text-muted')} onClick={() => setLang(lang === 'en' ? 'ur' : 'en')}>{lang === 'en' ? 'اردو' : 'English'}</button>
            <Link to="/explore/account?tab=saved" className="icon-btn relative !rounded-full" aria-label="Saved properties">
              <Heart className="h-[18px] w-[18px]" />
              {me.saved.length > 0 && <span key={me.saved.length} className="absolute end-0 top-0 flex h-4 min-w-[1rem] animate-pop-in items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{me.saved.length}</span>}
            </Link>
            {me.signedIn ? (
              <Link to="/explore/account" className="btn-secondary !h-9 !rounded-full !px-3"><UserRound className="h-4 w-4" /><span className="hidden xl:inline">My account</span></Link>
            ) : (
              <Link to="/explore/signin" className="btn-primary !h-9 !rounded-full !px-4">Sign in</Link>
            )}
            {site ? <a href={`https://wa.me/${site.whatsapp}`} target="_blank" rel="noopener noreferrer" className="btn-accent hidden !h-9 !rounded-full !px-4 xl:inline-flex"><MessageCircle className="h-4 w-4" />WhatsApp us</a> : <Link to="/login" className="btn-accent hidden !h-9 !rounded-full !px-4 xl:inline-flex">For agencies</Link>}
          </div>
        </div>
      </header>
      <main className={clsx('mx-auto px-4', bleed ? 'max-w-none !px-0' : wide ? 'max-w-7xl py-6' : 'max-w-6xl py-6')}>{children}</main>
      <Footer site={site} />
    </div>
  );
}

function Footer({ site }: { site: SiteConfig | null }) {
  if (site) return (
    <footer className="relative mt-20 overflow-hidden text-white" style={{ background: `linear-gradient(135deg, #0a0b0f, ${site.primary})` }}>
      <div className="h-1" style={{ background: `linear-gradient(90deg, ${site.primary}, ${site.accent})` }} />
      <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-12 text-sm sm:grid-cols-3">
        <div className="sm:col-span-2">
          <SiteLogo site={site} onDark />
          <p className="mt-3 max-w-md text-white/75">{site.tagline}</p>
        </div>
        <div className="space-y-2">
          <p className="font-bold">Contact</p>
          <p className="ltr-nums text-white/75">{site.phone}</p>
          <p className="text-white/75">{site.domain}</p>
          <a href={`https://wa.me/${site.whatsapp}`} target="_blank" rel="noopener noreferrer" className="btn-accent mt-2 !h-9 !rounded-full"><MessageCircle className="h-4 w-4" />WhatsApp</a>
        </div>
      </div>
      <p className="border-t border-white/10 py-4 text-center text-xs text-white/60">© 2027 {site.displayName}{!site.hidePoweredBy && <> · Powered by <span className="font-bold text-white">Stateown</span></>}</p>
    </footer>
  );
  return (
    <footer className="sidebar-night relative mt-20 overflow-hidden">
      <div className="grad-spectrum h-1" />
      <div className="pointer-events-none absolute -top-24 start-1/3 h-72 w-72 rounded-full bg-emerald-500/20 blur-3xl" />
      <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-12 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <BrandLogo variant="white" className="h-7" />
          <p className="mt-3 max-w-sm text-muted">Every Property. Every Lead. One Platform. Listings come straight from agencies, builders and dealers who run their business on Stateown.</p>
          <div className="mt-4 flex gap-2">
            {['Verified agencies', 'Live project progress', 'Secure bookings'].map((x) => <span key={x} className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-ink-2">{x}</span>)}
          </div>
        </div>
        <div className="space-y-2">
          <p className="font-bold text-ink">Explore</p>
          <Link className="block text-muted transition hover:text-ink" to="/explore/search?purpose=SALE">Properties for sale</Link>
          <Link className="block text-muted transition hover:text-ink" to="/explore/search?purpose=RENT">Properties for rent</Link>
          <Link className="block text-muted transition hover:text-ink" to="/explore/projects">New projects</Link>
          <Link className="block text-muted transition hover:text-ink" to="/explore/dealers">Verified dealers</Link>
        </div>
        <div className="space-y-2">
          <p className="font-bold text-ink">Support</p>
          <p className="text-muted">NaiqLabs · connect@naiqlabs.com</p>
          <p className="text-muted">+92 303 0361644</p>
          <Link to="/login" className="btn-accent mt-2 !h-9 !rounded-full">List your properties</Link>
        </div>
      </div>
      <p className="relative border-t border-white/5 py-4 text-center text-xs text-subtle">© 2027 Stateown · Made in Pakistan</p>
    </footer>
  );
}

function Loading() {
  return <Shell><PageLoader /></Shell>;
}

// ── Cards ──────────────────────────────────────────────────────────────────────

function Photo({ src, type, className }: { src?: string | null; type: string; className?: string }) {
  if (src) return <img src={src} alt="" loading="lazy" className={clsx('h-full w-full object-cover', className)} />;
  return (
    <div className={clsx('flex h-full w-full items-center justify-center bg-gradient-to-br text-white/90 [&_svg]:h-10 [&_svg]:w-10', TYPE_GRAD[type] ?? 'from-blue-600 to-emerald-400', className)}>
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
      className={clsx('flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-lg backdrop-blur transition hover:scale-110 active:scale-90', className)}
    >
      <Heart key={String(on)} className={clsx('h-4 w-4', on ? 'animate-pop-in fill-rose-500 text-rose-500' : 'text-slate-700')} />
    </button>
  );
}

function PriceText({ l, className }: { l: Pick<Listing, 'price' | 'purpose'>; className?: string }) {
  return (
    <span className={clsx('ltr-nums font-extrabold', className)}>
      {formatPkr(l.price)}
      {l.purpose === 'RENT' && <span className="text-xs font-medium opacity-75"> / month</span>}
    </span>
  );
}

function ListingCard({ l, m, d = 0 }: { l: Listing; m: Market; d?: number }) {
  const { t } = useTranslation();
  const size = useSizeLabel();
  const agency = m.agencies.find((a) => a.slug === l.agencySlug);
  return (
    <Reveal d={d % 8}>
      <Link to={`/explore/property/${l.id}`} className="group relative block overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition duration-300 hover:-translate-y-1.5 hover:shadow-pop">
        <div className="relative aspect-[4/3] overflow-hidden bg-surface-2">
          <Photo src={l.images[0]} type={l.type} className="transition duration-700 ease-out group-hover:scale-110" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
          <span className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0 group-hover:opacity-100 group-hover:[animation:shine_0.9s_ease-out]" />
          <span className="absolute start-3 top-3 flex gap-1.5">
            <span className={clsx('rounded-full px-2.5 py-1 text-2xs font-bold text-white shadow', l.purpose === 'RENT' ? 'bg-emerald-600' : 'bg-blue-600')}>{l.purpose === 'RENT' ? 'For rent' : 'For sale'}</span>
            {l.featured && <span className="grad-sun rounded-full px-2.5 py-1 text-2xs font-bold text-slate-950 shadow"><Sparkles className="-mt-0.5 me-0.5 inline h-3 w-3" />Featured</span>}
          </span>
          <SaveButton id={l.id} className="absolute end-3 top-3" />
          <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2 text-white">
            <PriceText l={l} className="text-xl drop-shadow" />
            {l.images.length > 1 && <span className="rounded-full bg-black/40 px-2 py-0.5 text-2xs backdrop-blur">{l.images.length} photos</span>}
          </div>
        </div>
        <div className="space-y-1.5 p-4">
          <p className="line-clamp-1 font-bold text-ink transition group-hover:text-brand-600">{l.title}</p>
          <p className="line-clamp-1 flex items-center gap-1 text-xs text-muted"><MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-500" />{[l.block, l.area, l.city].filter(Boolean).join(', ')}</p>
          <p className="flex flex-wrap gap-2 pt-1 text-xs">
            <span className="flex items-center gap-1 rounded-full bg-blue-500/10 px-2 py-0.5 font-semibold text-blue-700 dark:text-blue-300"><Ruler className="h-3.5 w-3.5" />{size(l.size, l.sizeUnit as never)}</span>
            {!!l.beds && <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300"><BedDouble className="h-3.5 w-3.5" />{l.beds}</span>}
            {!!l.baths && <span className="flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300"><Bath className="h-3.5 w-3.5" />{l.baths}</span>}
            <span className="ms-auto self-center text-muted">{t(`enums.propertyType.${l.type}`)}</span>
          </p>
          <p className="flex items-center gap-1.5 border-t border-line pt-2.5 text-2xs text-muted">
            {agency?.logo ? <img src={agency.logo} alt="" className="h-5 w-5 rounded-md" /> : <span className="grad-ocean flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-bold text-white">{agency?.name[0]}</span>}
            <span className="truncate font-medium">{agency?.name}</span>
            {agency?.verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
            {l.verified && <span className="ms-auto rounded-full bg-emerald-500/10 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-400">Verified</span>}
          </p>
        </div>
      </Link>
    </Reveal>
  );
}

function ProjectCard({ p, m, d = 0 }: { p: Project; m: Market; d?: number }) {
  const builder = m.builders.find((b) => b.slug === p.builderSlug);
  return (
    <Reveal d={d}>
      <Link to={`/explore/projects/${p.slug}`} className="group relative block overflow-hidden rounded-3xl border border-line bg-surface shadow-card transition duration-300 hover:-translate-y-1.5 hover:shadow-pop">
        <div className="relative aspect-[16/10] overflow-hidden bg-surface-2">
          <Photo src={p.cover} type={p.type === 'COMMERCIAL' ? 'OFFICE' : 'FLAT'} className="transition duration-700 group-hover:scale-110" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
          <span className="absolute start-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-2xs font-bold text-slate-900 shadow backdrop-blur">{human(p.status)}</span>
          <span className="grad-sun absolute end-3 top-3 rounded-full px-2.5 py-1 text-2xs font-bold text-slate-950 shadow">{p.available} units left</span>
          <div className="absolute inset-x-4 bottom-4 text-white">
            <p className="text-lg font-extrabold leading-tight">{p.name}</p>
            <p className="text-xs text-white/80">{builder?.name} · {p.area}, {p.city}</p>
          </div>
        </div>
        <div className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted">From <span className="ltr-nums text-base font-extrabold text-ink">{formatPkr(p.priceFrom)}</span></p>
            <span className="flex items-center gap-1 text-xs font-semibold text-brand-600 transition group-hover:gap-2">View <ArrowRight className="h-3.5 w-3.5" /></span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ink/[0.06] dark:bg-white/[0.08]"><div className="grad-spectrum h-full rounded-full transition-all duration-1000" style={{ width: `${p.progressPct}%` }} /></div>
          <p className="flex justify-between text-2xs font-medium text-muted"><span>{p.progressPct}% built</span><span>{p.available} of {p.total} available</span></p>
        </div>
      </Link>
    </Reveal>
  );
}

// ── Home ───────────────────────────────────────────────────────────────────────

const ROTATING = ['dream home', 'next investment', 'perfect plot', 'new office'];

function RotatingWord() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setI((x) => (x + 1) % ROTATING.length), 2600);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="relative inline-block">
      <span key={i} className="text-grad inline-block animate-rise pb-1">{ROTATING[i]}</span>
    </span>
  );
}

export function ExploreHomePage() {
  const m = useData();
  const site = useSite();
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
  const cityPhoto = (c: string) => m.listings.find((l) => l.city === c && l.images[0])?.images[0];
  const modes = ['SALE', 'RENT', 'PROJECTS'] as const;
  return (
    <Shell bleed>
      {/* Hero */}
      <section className="relative -mt-[60px] overflow-hidden pb-28 pt-28 text-white md:pb-36 md:pt-32">
        <div className="absolute inset-0 bg-[linear-gradient(135deg,#05070d_0%,#0b1a3d_40%,#063b36_75%,#1a2e05_100%)]" style={site ? { background: `linear-gradient(135deg, #05070d 0%, ${site.primary} 55%, ${site.accent} 130%)` } : undefined} />
        <div className="pointer-events-none absolute -start-24 top-0 h-[28rem] w-[28rem] rounded-full bg-blue-600/45 blur-3xl [animation:blob_16s_ease-in-out_infinite]" />
        <div className="pointer-events-none absolute end-0 top-10 h-96 w-96 rounded-full bg-emerald-500/35 blur-3xl [animation:blob_20s_ease-in-out_infinite_reverse]" />
        <div className="pointer-events-none absolute bottom-0 start-1/3 h-80 w-80 rounded-full bg-yellow-400/25 blur-3xl [animation:blob_22s_ease-in-out_infinite]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.06] [background-image:linear-gradient(rgba(255,255,255,.7)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.7)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 lg:grid-cols-[1.15fr_1fr]">
          <div className="text-center lg:text-start">
            <span className="inline-flex animate-rise items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-semibold backdrop-blur">
              <span className="h-2 w-2 animate-soft-pulse rounded-full bg-emerald-400" /> {site ? `${site.displayName} · ` : ''}{m.listings.length} live listings{m.projects.length ? ` · ${m.projects.length} projects` : ''} · updated today
            </span>
            <h1 className="mt-6 animate-rise text-4xl font-extrabold leading-[1.06] tracking-tight [animation-delay:80ms] md:text-6xl">
              {site ? site.headline : <>Find your <RotatingWord />
              <br /> anywhere in Pakistan</>}
            </h1>
            <p className="mx-auto mt-5 max-w-xl animate-rise text-base text-white/75 [animation-delay:160ms] md:text-lg lg:mx-0">{site ? `${site.tagline}. Browse, save and book a visit — no sign-in needed.` : `Homes, plots, shops and new projects from ${m.agencies.length} verified agencies and ${m.builders.length} builders. No sign-in needed.`}</p>
            <form onSubmit={search} className="mt-9 animate-rise rounded-3xl border border-white/15 bg-white/10 p-2.5 text-start shadow-2xl backdrop-blur-2xl [animation-delay:240ms]">
              <div className="relative mb-2.5 flex w-fit gap-1 rounded-full bg-black/30 p-1">
                <span className="grad-ocean absolute inset-y-1 w-28 rounded-full shadow-lg transition-all duration-500 ease-out" style={{ insetInlineStart: `calc(0.25rem + ${modes.indexOf(mode)} * 7.25rem)` }} />
                {modes.map((x) => (
                  <button key={x} type="button" onClick={() => setMode(x)} className={clsx('relative z-10 w-28 rounded-full py-1.5 text-sm font-bold transition', mode === x ? 'text-white' : 'text-white/70 hover:text-white')}>
                    {x === 'SALE' ? 'Buy' : x === 'RENT' ? 'Rent' : 'Projects'}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 rounded-2xl bg-surface p-2 text-ink md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.3fr_auto]">
                <Select aria-label="City" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} className="[&_select]:!h-12 [&_select]:!border-0 [&_select]:!bg-surface-2">
                  <option value="">All cities</option>
                  {cities.map((c) => <option key={c}>{c}</option>)}
                </Select>
                <Select aria-label="Property type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} disabled={mode === 'PROJECTS'} className="[&_select]:!h-12 [&_select]:!border-0 [&_select]:!bg-surface-2">
                  <option value="">All types</option>
                  {TYPES.map((x) => <option key={x} value={x}>{human(x)}</option>)}
                </Select>
                <Input aria-label="Area or keyword" placeholder="DHA, Bahria, Clifton…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} disabled={mode === 'PROJECTS'} className="!h-12 !border-0 !bg-surface-2" />
                <button type="submit" className="btn-primary !h-12 !rounded-xl !px-7 !text-base"><Search className="h-5 w-5" />Search</button>
              </div>
            </form>
            <div className="mt-5 flex animate-rise flex-wrap justify-center gap-2 text-xs [animation-delay:320ms] lg:justify-start">
              <span className="self-center text-white/60">Popular:</span>
              {[['DHA', 'DHA'], ['Bahria Town', 'Bahria'], ['Clifton', 'Clifton'], ['Gulberg', 'Gulberg'], ['Plots in Islamabad', '']].map(([label, q]) => (
                <Link key={label} to={q ? `/explore/search?q=${q}` : '/explore/search?city=Islamabad&type=RESIDENTIAL_PLOT'} className="rounded-full border border-white/15 bg-white/10 px-3 py-1 font-medium text-white/90 backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/20">{label}</Link>
              ))}
            </div>
          </div>
          {/* Floating collage of live listings */}
          <div className="relative hidden h-[30rem] lg:block">
            {featured.slice(0, 3).map((l, i) => (
              <Link
                key={l.id}
                to={`/explore/property/${l.id}`}
                className={clsx('absolute w-64 overflow-hidden rounded-3xl border border-white/15 bg-white/10 shadow-2xl backdrop-blur-xl transition hover:z-20 hover:scale-105', ['end-6 top-0 rotate-3', 'start-0 top-28 -rotate-6', 'end-16 top-64 rotate-2'][i])}
                style={{ animation: `float-y ${7 + i * 2}s ease-in-out ${i * 0.8}s infinite` }}
              >
                <div className="relative aspect-[4/3]"><Photo src={l.images[0]} type={l.type} /><span className={clsx('absolute start-3 top-3 rounded-full px-2.5 py-1 text-2xs font-bold text-white', l.purpose === 'RENT' ? 'bg-emerald-600' : 'bg-blue-600')}>{l.purpose === 'RENT' ? 'For rent' : 'For sale'}</span></div>
                <div className="p-3">
                  <PriceText l={l} className="text-lg text-white" />
                  <p className="line-clamp-1 text-xs text-white/75">{l.title}</p>
                </div>
              </Link>
            ))}
            <div className="grad-sun absolute start-10 top-4 flex items-center gap-2 rounded-2xl px-4 py-2.5 text-slate-950 shadow-2xl [animation:float-y_6s_ease-in-out_infinite]">
              <ShieldCheck className="h-5 w-5" /><span className="text-sm font-extrabold">{site ? (site.kind === 'BUILDER' ? 'Direct from the builder' : 'Verified listings') : 'Verified agencies'}</span>
            </div>
            <div className="absolute bottom-2 start-6 flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 shadow-2xl backdrop-blur-xl [animation:float-y_8s_ease-in-out_1s_infinite]">
              <span className="grad-ocean flex h-10 w-10 items-center justify-center rounded-xl"><TrendingUp className="h-5 w-5" /></span>
              <span><span className="block text-lg font-extrabold">+{m.listings.filter((l) => l.purpose === 'SALE').length}</span><span className="text-2xs text-white/70">homes & plots for sale</span></span>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4">
        {/* Stats */}
        <section className="relative z-10 -mt-14 grid grid-cols-2 gap-3 md:grid-cols-4">
          {([
            [m.listings.length, 'Live listings', <Home key="h" className="h-5 w-5" />, 'from-blue-600 to-sky-400'],
            ...(site
              ? ([
                  [site.kind === 'BUILDER' ? m.projects.reduce((a, p) => a + p.available, 0) : m.agencies[0]?.agents.length ?? 0, site.kind === 'BUILDER' ? 'Units available' : 'Our agents', <Users key="u" className="h-5 w-5" />, 'from-emerald-600 to-teal-400'],
                  [m.projects.length, 'Projects', <Building key="b" className="h-5 w-5" />, 'from-amber-500 to-yellow-300'],
                  [new Date().getFullYear() - (m.agencies[0]?.since ?? m.builders[0]?.since ?? 2010), 'Years of trust', <ShieldCheck key="s" className="h-5 w-5" />, 'from-slate-900 to-blue-700'],
                ] as [number, string, ReactNode, string][])
              : ([
                  [m.agencies.length, 'Verified agencies', <Users key="u" className="h-5 w-5" />, 'from-emerald-600 to-teal-400'],
                  [m.projects.length, 'New projects', <Building key="b" className="h-5 w-5" />, 'from-amber-500 to-yellow-300'],
                  [m.dealers.filter((d) => d.standing === 'APPROVED').length, 'Verified dealers', <ShieldCheck key="s" className="h-5 w-5" />, 'from-slate-900 to-blue-700'],
                ] as [number, string, ReactNode, string][])),
          ] as [number, string, ReactNode, string][]).map(([n, label, icon, g], i) => (
            <Reveal key={label} d={i}>
              <div className="group flex items-center gap-3 rounded-2xl border border-line bg-surface/90 p-4 shadow-lift backdrop-blur-xl transition hover:-translate-y-1">
                <span className={clsx('flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg transition group-hover:rotate-6 group-hover:scale-110', g)}>{icon}</span>
                <span><span className="block text-2xl font-extrabold tracking-tight"><Count n={n} /></span><span className="text-xs font-medium text-muted">{label}</span></span>
              </div>
            </Reveal>
          ))}
        </section>

        <Section title="Browse by type" kicker="What are you looking for?">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {TYPES.filter((x) => !site || m.listings.some((l) => l.type === x)).map((x, i) => (
              <Reveal key={x} d={i}>
                <Link to={`/explore/search?type=${x}`} className={clsx('group relative flex flex-col items-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-center text-white shadow-card transition duration-300 hover:-translate-y-1.5 hover:shadow-pop [&_svg]:h-7 [&_svg]:w-7', TYPE_GRAD[x])}>
                  <span className="absolute -end-6 -top-6 h-20 w-20 rounded-full bg-white/15 transition-transform duration-500 group-hover:scale-150" />
                  <span className="relative rounded-xl bg-white/15 p-2.5 backdrop-blur transition group-hover:-rotate-6 group-hover:scale-110">{TYPE_ICON[x]}</span>
                  <span className="relative text-sm font-bold">{human(x)}</span>
                  <span className="relative text-2xs font-medium text-white/80">{m.listings.filter((l) => l.type === x).length} listings</span>
                </Link>
              </Reveal>
            ))}
          </div>
        </Section>

        {featured.length > 0 && <Section title={site?.kind === 'BUILDER' ? 'Units you can book today' : 'Featured properties'} kicker="Hand-picked this week" more={{ to: '/explore/search', label: 'See all' }}>
          <Grid>{featured.map((l, i) => <ListingCard key={l.id} l={l} m={m} d={i} />)}</Grid>
        </Section>}
      </div>

      {/* Projects band */}
      {m.projects.length > 0 && <section className="relative mt-20 overflow-hidden bg-gradient-to-b from-transparent via-blue-500/[0.06] to-transparent py-4">
        <div className="mx-auto max-w-7xl px-4">
          <Section title={site ? 'Our projects' : 'New projects by builders'} kicker="Book early, pay in installments" more={{ to: '/explore/projects', label: 'All projects' }}>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{m.projects.slice(0, 6).map((p, i) => <ProjectCard key={p.slug} p={p} m={m} d={i} />)}</div>
          </Section>
        </div>
      </section>}

      <div className="mx-auto max-w-7xl px-4">
        {!site && <Section title="Just listed" kicker="Fresh on the market" more={{ to: '/explore/search?sort=newest', label: 'See all' }}>
          <Grid>{fresh.map((l, i) => <ListingCard key={l.id} l={l} m={m} d={i} />)}</Grid>
        </Section>}

        {cities.length > 1 && <Section title="Popular cities" kicker="Where people are buying">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {cities.map((c, i) => (
              <Reveal key={c} d={i}>
                <Link to={`/explore/search?city=${encodeURIComponent(c)}`} className="group relative block aspect-[4/5] overflow-hidden rounded-3xl shadow-card transition duration-300 hover:-translate-y-1.5 hover:shadow-pop">
                  <Photo src={cityPhoto(c)} type="HOUSE" className="transition duration-700 group-hover:scale-110" />
                  <div className={clsx('absolute inset-0 bg-gradient-to-t opacity-80 mix-blend-multiply', ['from-blue-900', 'from-emerald-900', 'from-amber-800', 'from-sky-900', 'from-lime-900'][i % 5])} />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                  <div className="absolute inset-x-4 bottom-4 text-white">
                    <p className="text-lg font-extrabold">{c}</p>
                    <p className="flex items-center gap-1 text-xs text-white/80"><TrendingUp className="h-3.5 w-3.5 text-emerald-300" />{m.listings.filter((l) => l.city === c).length} properties</p>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </Section>}

        {!site && <Section title="How Explore works" kicker="Simple and safe">
          <div className="grid gap-4 md:grid-cols-3">
            {([
              [<Search key="s" className="h-6 w-6" />, 'Search everything', 'Homes, plots, shops and projects from every agency and builder on Stateown, in one place.', 'from-blue-600 to-sky-400'],
              [<ShieldCheck key="v" className="h-6 w-6" />, 'Check who you deal with', 'Verified listings, verified agencies and association members, so you pay the right people.', 'from-emerald-600 to-lime-400'],
              [<CalendarClock key="c" className="h-6 w-6" />, 'Visit, book and track', 'Book visits, follow inquiries, and see your installments and documents in your own portal.', 'from-amber-500 to-yellow-300'],
            ] as [ReactNode, string, string, string][]).map(([icon, title, text, g], i) => (
              <Reveal key={title} d={i}>
                <div className="group relative h-full overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-card transition hover:-translate-y-1 hover:shadow-lift">
                  <span className="absolute end-5 top-4 text-5xl font-black text-ink/[0.05]">0{i + 1}</span>
                  <span className={clsx('flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg transition group-hover:scale-110', g)}>{icon}</span>
                  <p className="mt-4 text-lg font-bold">{title}</p>
                  <p className="mt-1 text-sm text-muted">{text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </Section>}

        {!site && <Section title="Trusted agencies" kicker="On Stateown" more={{ to: '/explore/agencies', label: 'All agencies' }}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{m.agencies.slice(0, 4).map((a, i) => <Reveal key={a.slug} d={i}><AgencyCard slug={a.slug} m={m} /></Reveal>)}</div>
        </Section>}
      </div>

      {/* Marquee of agencies and builders */}
      {!site && <div className="mt-14 overflow-hidden border-y border-line bg-surface/60 py-4 backdrop-blur">
        <div className="flex w-max gap-10 [animation:marquee_40s_linear_infinite] hover:[animation-play-state:paused]">
          {[...m.agencies, ...m.builders, ...m.agencies, ...m.builders].map((a, i) => (
            <span key={i} className="flex items-center gap-2 whitespace-nowrap text-sm font-semibold text-muted">
              {'logo' in a && a.logo ? <img src={a.logo} alt="" className="h-7 w-7 rounded-lg" /> : <span className={clsx('flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br text-xs font-bold text-white', Object.values(TYPE_GRAD)[i % 7])}>{a.name[0]}</span>}
              {a.name}
              {a.verified && <BadgeCheck className="h-4 w-4 text-emerald-500" />}
            </span>
          ))}
        </div>
      </div>}

      <div className="mx-auto max-w-7xl px-4">
        {site ? (
          <Reveal as="section" className="relative mt-16 overflow-hidden rounded-[2rem] p-8 text-white shadow-pop md:p-12">
            <div className="absolute inset-0" style={{ background: `linear-gradient(120deg, ${site.primary}, ${site.accent})` }} />
            <div className="relative grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/80">{site.displayName}</p>
                <p className="mt-2 text-2xl font-extrabold md:text-3xl">Talk to us about your next property</p>
                <p className="mt-2 max-w-xl text-sm text-white/85">Call, WhatsApp or leave an inquiry on any {site.kind === 'BUILDER' ? 'unit' : 'listing'} — we reply the same day.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={`https://wa.me/${site.whatsapp}`} target="_blank" rel="noopener noreferrer" className="btn !h-11 !rounded-full bg-white !px-6 font-bold text-slate-900 hover:bg-white/90"><MessageCircle className="h-4 w-4" />WhatsApp</a>
                <a href={`tel:${site.phone.replace(/\s/g, '')}`} className="btn !h-11 !rounded-full border border-white/40 bg-white/10 !px-6 text-white backdrop-blur hover:bg-white/20"><Phone className="h-4 w-4" /><span className="ltr-nums">{site.phone}</span></a>
              </div>
            </div>
          </Reveal>
        ) : (
        <Reveal as="section" className="hero-spectrum relative mt-16 overflow-hidden rounded-[2rem] p-8 text-white shadow-pop md:p-12">
          <div className="pointer-events-none absolute -end-10 -top-10 h-64 w-64 rounded-full bg-yellow-300/30 blur-3xl [animation:blob_14s_ease-in-out_infinite]" />
          <div className="relative grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-yellow-200">For agencies, builders and dealers</p>
              <p className="mt-2 text-2xl font-extrabold md:text-3xl">Run your whole business on Stateown</p>
              <p className="mt-2 max-w-xl text-sm text-white/85">Listings, leads, deals, projects, commissions and accounts in one place. Every listing you publish appears on Explore automatically.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/login" className="btn-accent !h-11 !rounded-full !px-6">Sign in to Stateown</Link>
              <Link to="/explore/agencies" className="btn !h-11 !rounded-full border border-white/30 bg-white/10 !px-6 text-white backdrop-blur hover:bg-white/20">See agencies</Link>
            </div>
          </div>
        </Reveal>
        )}
      </div>
    </Shell>
  );
}

function Section({ title, kicker, more, children }: { title: string; kicker?: string; more?: { to: string; label: string }; children: ReactNode }) {
  return (
    <section className="mt-16">
      <Reveal className="mb-5 flex items-end justify-between gap-2">
        <div>
          {kicker && <p className="text-xs font-bold uppercase tracking-[0.14em] text-grad">{kicker}</p>}
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight md:text-3xl">{title}</h2>
        </div>
        {more && <Link to={more.to} className="group flex items-center gap-1 rounded-full border border-line bg-surface px-4 py-1.5 text-sm font-semibold text-ink shadow-xs transition hover:border-brand-500 hover:text-brand-600">{more.label}<ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" /></Link>}
      </Reveal>
      {children}
    </section>
  );
}
function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>;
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
        <aside className="card h-fit space-y-3 overflow-hidden !rounded-3xl p-5 lg:sticky lg:top-24">
          <div className="-mx-5 -mt-5 mb-4 grad-ocean px-5 py-4 text-white"><p className="text-lg font-extrabold">Filters</p><p className="text-xs text-white/80">Narrow down {m.listings.length} listings</p></div>
          <div className="flex gap-1 rounded-full bg-surface-2 p-1">
            {[['', 'All'], ['SALE', 'Buy'], ['RENT', 'Rent']].map(([v, l]) => (
              <button key={v} type="button" onClick={() => set('purpose', v)} className={clsx('flex-1 rounded-full py-1 text-sm font-medium', get('purpose') === v ? 'grad-ocean text-white shadow' : 'text-muted hover:text-ink')}>{l}</button>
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
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-grad">Search results</p>
              <h1 className="text-2xl font-extrabold tracking-tight">{label}</h1>
              <p className="text-sm text-muted"><span className="font-bold text-ink">{results.length}</span> properties found</p>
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
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{results.slice(0, shown).map((l, i) => <ListingCard key={l.id} l={l} m={m} d={i} />)}</div>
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
          <div className="card overflow-hidden !rounded-3xl">
            <div className="relative aspect-[16/10] overflow-hidden bg-surface-2">
              <Photo key={img} src={l.images[img]} type={l.type} className="animate-fade-in" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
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
                  <button key={src} type="button" onClick={() => setImg(i)} className={clsx('h-16 w-24 shrink-0 overflow-hidden rounded-lg ring-2', i === img ? 'ring-emerald-500 scale-105' : 'ring-transparent opacity-70 hover:opacity-100')}><img src={src} alt="" className="h-full w-full object-cover" /></button>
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
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight">{l.title}</h1>
            <p className="mt-1 flex items-center gap-1 text-sm text-muted"><MapPin className="h-4 w-4" />{[l.block, l.area, l.city].filter(Boolean).join(', ')}</p>
            <PriceText l={l} className="text-grad mt-3 block text-4xl" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {facts.map(([k, v], i) => <div key={k} className="metric card relative overflow-hidden p-3" style={{ ['--i' as string]: i }}><p className="text-2xs font-bold uppercase tracking-wide text-muted">{k}</p><p className="mt-0.5 text-sm font-bold">{v}</p></div>)}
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
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">{similar.map((x, i) => <ListingCard key={x.id} l={x} m={m} d={i} />)}</div>
            </div>
          )}
        </div>
        <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
          <div className="card overflow-hidden !rounded-3xl p-4">
            <div className="hero-spectrum -mx-4 -mt-4 mb-4 h-16" />
            <Link to={`/explore/agencies/${agency.slug}`} className="-mt-12 flex items-end gap-3">
              {agency.logo ? <img src={agency.logo} alt="" className="h-14 w-14 shrink-0 rounded-2xl bg-white shadow-lift ring-4 ring-surface" /> : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-surface text-xl font-extrabold text-brand-600 shadow-lift ring-4 ring-surface">{agency.name[0]}</span>}
              <span className="min-w-0">
                <span className="flex items-center gap-1 font-semibold">{agency.name}{agency.verified && <BadgeCheck className="h-4 w-4 text-emerald-600" />}</span>
                <span className="block text-xs text-muted">{agent?.name} · {agency.city}</span>
              </span>
            </Link>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <a href={`tel:${agency.phone.replace(/\s/g, '')}`} className="btn-secondary"><Phone className="h-4 w-4" />Call</a>
              <a href={`https://wa.me/${agency.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi, I saw "${l.title}" on Stateown Explore.`)}`} target="_blank" rel="noopener noreferrer" className="btn text-white shadow-lg [background:linear-gradient(120deg,#059669,#22c55e)] hover:brightness-110"><MessageCircle className="h-4 w-4" />WhatsApp</a>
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
    <form className="card space-y-2.5 !rounded-3xl p-5" onSubmit={(e) => (e.preventDefault(), client.inquire({ ...f, listingId, projectSlug }), setSent(true))}>
      <p className="flex items-center gap-2 font-bold"><span className="grad-ocean flex h-7 w-7 items-center justify-center rounded-lg text-white"><Send className="h-3.5 w-3.5" /></span>{title}</p>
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
      className="card space-y-2.5 !rounded-3xl p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!me.signedIn) return navigate(`/explore/signin?next=/explore/property/${listingId}`);
        client.visit({ listingId, when, note: '' });
        setDone(true);
      }}
    >
      <p className="flex items-center gap-2 font-bold"><span className="grad-sun flex h-7 w-7 items-center justify-center rounded-lg text-slate-950"><CalendarClock className="h-3.5 w-3.5" /></span>Book a site visit</p>
      <Input type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Preferred time" />
      <Button type="submit" className="btn-accent w-full" variant="secondary">{me.signedIn ? 'Request visit' : 'Sign in to book a visit'}</Button>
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
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-grad">Straight from the builders</p>
          <h1 className="text-3xl font-extrabold tracking-tight">New projects</h1>
          <p className="text-sm text-muted">Apartments, housing societies and commercial projects straight from the builders, with live construction progress and payment plans.</p>
        </div>
        <Select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className="!w-48"><option value="">All cities</option>{[...new Set(m.projects.map((p) => p.city))].map((c) => <option key={c}>{c}</option>)}</Select>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.map((p, i) => <ProjectCard key={p.slug} p={p} m={m} d={i} />)}</div>
      <Section title="Builders and developers">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {m.builders.map((b) => (
            <div key={b.slug} className="metric card card-interactive relative overflow-hidden p-5">
              <p className="flex items-center gap-1 font-bold">{b.name}{b.verified && <BadgeCheck className="h-4 w-4 text-emerald-600" />}</p>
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
      <div className="relative overflow-hidden rounded-[2rem] shadow-pop">
        <div className="relative aspect-[21/8] bg-surface-2"><Photo src={p.cover} type="FLAT" className="[animation:float-y_16s_ease-in-out_infinite]" /></div>
        <div className="absolute inset-0 bg-gradient-to-tr from-slate-950/85 via-blue-950/40 to-emerald-700/20" />
        <div className="absolute inset-x-6 bottom-6 text-white"><p className="text-xs font-bold uppercase tracking-[0.14em] text-yellow-200">{b?.name}</p><p className="text-3xl font-extrabold md:text-4xl">{p.name}</p><p className="text-sm text-white/80">{p.area}, {p.city}</p></div>
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap gap-1.5"><Badge color="blue">{human(p.status)}</Badge><Badge color="green">{p.standing === 'APPROVED' ? 'Approved project' : human(p.standing)}</Badge></div>
            <h1 className="mt-2 text-2xl font-bold">{p.name}</h1>
            <p className="text-sm text-muted">by {b?.name} · {p.area}, {p.city}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Price from', formatPkr(p.priceFrom)], ['Units available', `${p.available} of ${p.total}`], ['Construction', `${p.progressPct}%`], ['Possession', formatDate(p.possession)]].map(([k, v]) => (
              <div key={k} className="metric card relative overflow-hidden p-3"><p className="text-2xs uppercase tracking-wide text-muted">{k}</p><p className="ltr-nums mt-0.5 text-sm font-semibold">{v}</p></div>
            ))}
          </div>
          <div className="card p-4">
            <p className="font-semibold">Construction progress</p>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-ink/[0.06] dark:bg-white/[0.08]"><div className="grad-spectrum animate-grad h-full rounded-full" style={{ width: `${p.progressPct}%` }} /></div>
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
  return <div className="metric card relative overflow-hidden p-3"><p className="text-xs text-muted">{label}</p><p className="ltr-nums mt-0.5 font-bold">{value}</p></div>;
}

// ── Agencies and dealers ───────────────────────────────────────────────────────

function AgencyCard({ slug, m }: { slug: string; m: Market }) {
  const a = m.agencies.find((x) => x.slug === slug)!;
  return (
    <Link to={`/explore/agencies/${a.slug}`} className="group card flex h-full gap-3 !rounded-2xl p-4 transition duration-300 hover:-translate-y-1 hover:shadow-lift">
      {a.logo ? <img src={a.logo} alt="" className="h-12 w-12 shrink-0 rounded-2xl shadow-lg transition group-hover:rotate-6" /> : <span className={clsx('flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-lg font-extrabold text-white shadow-lg transition group-hover:rotate-6', Object.values(TYPE_GRAD)[a.name.length % 7])}>{a.name[0]}</span>}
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
        <div className="me-auto"><p className="text-xs font-bold uppercase tracking-[0.14em] text-grad">Verified on Stateown</p><h1 className="text-3xl font-extrabold tracking-tight">Real estate agencies</h1><p className="text-sm text-muted">Agencies that list on Stateown, with their agents and live listings.</p></div>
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
      <div className="hero-spectrum relative flex flex-wrap items-center gap-4 overflow-hidden rounded-[2rem] p-6 text-white shadow-pop md:p-8 [&_.text-muted]:!text-white/80">
        <span className="pointer-events-none absolute -end-10 -top-16 h-56 w-56 rounded-full bg-yellow-300/30 blur-3xl" />
        {a.logo ? <img src={a.logo} alt="" className="relative h-20 w-20 rounded-3xl bg-white p-1 shadow-pop" /> : <span className="relative flex h-20 w-20 items-center justify-center rounded-3xl bg-white text-3xl font-extrabold text-blue-700 shadow-pop">{a.name[0]}</span>}
        <div className="me-auto min-w-0">
          <h1 className="flex items-center gap-1.5 text-3xl font-extrabold">{a.name}{a.verified && <BadgeCheck className="h-6 w-6 text-emerald-300" />}</h1>
          <p className="text-sm text-muted">{a.tagline}</p>
          <p className="mt-1 text-xs text-muted">{a.city} · since {a.since} · {list.length} listings</p>
        </div>
        <a href={`tel:${a.phone.replace(/\s/g, '')}`} className="btn relative border border-white/30 bg-white/10 text-white backdrop-blur hover:bg-white/20"><Phone className="h-4 w-4" /><span className="ltr-nums">{a.phone}</span></a>
        {a.demoSite && <Link to={`/explore?site=${a.slug}`} className="btn-accent relative">Agency website</Link>}
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div>
          <p className="mb-3 text-lg font-bold">Listings</p>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{list.map((l, i) => <ListingCard key={l.id} l={l} m={m} d={i} />)}</div>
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
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-grad">Association register</p>
      <h1 className="text-3xl font-extrabold tracking-tight">Verified dealers and builders</h1>
      <p className="text-sm text-muted">Members of the estate agents’ association. Check a dealer’s membership before you pay a token or sign anything.</p>
      <Input aria-label="Search members" placeholder="Search by firm, name, member number or city" value={q} onChange={(e) => setQ(e.target.value)} className="mt-4" />
      <div className="card mt-4 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="grad-ocean text-start text-2xs uppercase tracking-wide text-white">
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
      <form className="card relative mx-auto mt-10 max-w-md space-y-3 overflow-hidden !rounded-[2rem] p-7 shadow-pop" onSubmit={(e) => (e.preventDefault(), client.signIn(m), navigate(params.get('next') ?? '/explore/account'))}>
        <span className="hero-spectrum absolute inset-x-0 top-0 h-2" />
        <span className="grad-ocean flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-lg"><UserRound className="h-6 w-6" /></span>
        <h1 className="text-2xl font-extrabold">Sign in to your account</h1>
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
      <div className="hero-spectrum relative mb-6 flex flex-wrap items-center gap-4 overflow-hidden rounded-[2rem] p-6 text-white shadow-pop [&_.text-muted]:!text-white/80">
        <span className="pointer-events-none absolute -end-10 -top-16 h-56 w-56 rounded-full bg-yellow-300/30 blur-3xl" />
        <span className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-2xl font-extrabold text-blue-700 shadow-pop">{me.name[0]}</span>
        <div className="relative me-auto"><h1 className="text-2xl font-extrabold">Assalam o Alaikum, {me.name.split(' ')[0]}</h1><p className="text-sm text-muted">{CLIENT_EMAIL}</p></div>
        <button type="button" className="btn relative border border-white/30 bg-white/10 text-white backdrop-blur hover:bg-white/20" onClick={() => client.signOut()}><LogOut className="h-4 w-4" />Sign out</button>
      </div>
      <div className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setParams({ tab: k })} className={clsx('whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium', tab === k ? 'border-emerald-500 text-ink' : 'border-transparent text-muted hover:text-ink')}>{label}</button>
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
