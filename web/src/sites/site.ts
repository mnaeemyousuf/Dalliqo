import { useSyncExternalStore } from 'react';

/**
 * White-label websites (release preview, kept in this browser).
 *
 * When Stateown is sold to a builder or an agency, the Control Center gives them their own
 * marketplace-style website: their logo, colours and domain, showing only their own listings
 * and projects. In production the site is picked from the domain; the preview picks it with
 * `?site=<slug>` on any /explore page.
 */
export type SiteKind = 'BUILDER' | 'AGENCY';
export interface SiteConfig {
  slug: string;
  kind: SiteKind;
  /** Marketplace data the site shows: an agency's listings and/or a builder's projects. */
  agencySlug: string | null;
  builderSlug: string | null;
  displayName: string;
  tagline: string;
  /** Full logo for light backgrounds, and a white version for the dark hero / footer. */
  logoUrl: string | null;
  logoWhiteUrl: string | null;
  primary: string;
  accent: string;
  headline: string;
  domain: string;
  phone: string;
  whatsapp: string;
  showProjects: boolean;
  showListings: boolean;
  showAgents: boolean;
  hidePoweredBy: boolean;
  live: boolean;
  updatedAt: string;
  /** Website content (About and Contact pages). Missing fields fall back to sensible text. */
  about?: string;
  address?: string;
  email?: string;
  hours?: string;
}

const SEED: SiteConfig[] = [
  {
    slug: 'yousuf-estate-demo', kind: 'AGENCY', agencySlug: 'yousuf-estate-demo', builderSlug: 'yousuf-estate-demo', displayName: 'Yousuf Estate & Builders',
    tagline: 'Plots, homes and rentals across Karachi since 1998', logoUrl: '/brands/yousuf-estate-logo.svg', logoWhiteUrl: '/brands/yousuf-estate-logo-white.svg',
    primary: '#1D4ED8', accent: '#0F172A', headline: 'Find your home with Karachi’s trusted family agency', domain: 'yousufestate.pk',
    about: 'Yousuf Estate & Builders is a Karachi family business that has helped thousands of families buy, sell and rent homes since 1998. Today we also develop our own projects — Yousuf Residencia, Yousuf Heights and Yousuf Trade Centre — and sell them through our own agents and a network of trusted estate agents.',
    address: 'Office 12, Block 5, Clifton, Karachi', email: 'info@yousufestate.pk', hours: 'Mon–Sat 10:00–19:00 · Sun by appointment',
    phone: '+92 300 1234567', whatsapp: '923001234567', showProjects: true, showListings: true, showAgents: true, hidePoweredBy: false, live: true, updatedAt: '2026-12-30',
  },
  {
    slug: 'emaar-heights-builders', kind: 'BUILDER', agencySlug: null, builderSlug: 'emaar-heights-builders', displayName: 'Heights Builders & Developers',
    tagline: 'Apartments and towers in Karachi', logoUrl: null, logoWhiteUrl: null,
    primary: '#1E3A8A', accent: '#0EA5E9', headline: 'Book your apartment directly from the builder', domain: 'heightsbuilders.pk',
    phone: '+92 21 3456 7890', whatsapp: '922134567890', showProjects: true, showListings: true, showAgents: false, hidePoweredBy: true, live: true, updatedAt: '2026-12-28',
  },
  {
    slug: 'indus-developers', kind: 'BUILDER', agencySlug: null, builderSlug: 'indus-developers', displayName: 'Indus Developers',
    tagline: 'Commercial and residential projects', logoUrl: null, logoWhiteUrl: null,
    primary: '#334155', accent: '#2563EB', headline: 'Offices, shops and apartments on easy installments', domain: 'indusdevelopers.pk',
    phone: '+92 42 3577 1100', whatsapp: '924235771100', showProjects: true, showListings: true, showAgents: false, hidePoweredBy: false, live: false, updatedAt: '2026-12-20',
  },
  {
    slug: 'crescent-realty', kind: 'AGENCY', agencySlug: 'crescent-realty', builderSlug: null, displayName: 'Crescent Realty',
    tagline: 'Homes and investments in Karachi', logoUrl: null, logoWhiteUrl: null,
    primary: '#0F172A', accent: '#3B82F6', headline: 'Karachi homes, handpicked by Crescent Realty', domain: 'crescentrealty.pk',
    phone: '+92 321 4455667', whatsapp: '923214455667', showProjects: false, showListings: true, showAgents: true, hidePoweredBy: false, live: true, updatedAt: '2026-12-26',
  },
];

const KEY = 'stateown.sites.v2';
const ACTIVE = 'stateown.site.active';
let sites: SiteConfig[] = (() => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SiteConfig[]) : SEED;
  } catch {
    return SEED;
  }
})();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const persist = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(sites));
  } catch {
    /* private mode */
  }
};
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export function useSites() {
  return useSyncExternalStore(subscribe, () => sites);
}

function activeSlug(): string | null {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  if (q.has('site')) {
    const v = q.get('site') || null;
    try {
      if (v) sessionStorage.setItem(ACTIVE, v);
      else sessionStorage.removeItem(ACTIVE);
    } catch {
      /* ignore */
    }
    return v;
  }
  try {
    return sessionStorage.getItem(ACTIVE);
  } catch {
    return null;
  }
}

/** The white-label site being viewed, or null for the Stateown marketplace. */
export function useSite(): SiteConfig | null {
  const all = useSites();
  const slug = activeSlug();
  return (slug && all.find((s) => s.slug === slug)) || null;
}

export const siteAdmin = {
  save(s: SiteConfig) {
    const next = { ...s, updatedAt: new Date().toISOString().slice(0, 10) };
    sites = sites.some((x) => x.slug === s.slug) ? sites.map((x) => (x.slug === s.slug ? next : x)) : [...sites, next];
    persist();
    emit();
  },
  remove(slug: string) {
    sites = sites.filter((x) => x.slug !== slug);
    persist();
    emit();
  },
  reset() {
    sites = SEED;
    persist();
    emit();
  },
  exit() {
    try {
      sessionStorage.removeItem(ACTIVE);
    } catch {
      /* ignore */
    }
    emit();
  },
};

/** Initials for a site without a logo. */
export const monogram = (name: string) => name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
