import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/** Marketplace sample data (release preview). Real listings come from the API in release 3/4. */
export interface Agent { id: string; name: string }
export interface Agency { slug: string; name: string; city: string; since: number; tagline: string; about: string; phone: string; whatsapp: string | null; verified: boolean; agents: Agent[]; demoSite?: boolean; logo?: string }
export interface Builder { slug: string; name: string; city: string; since: number; about: string; verified: boolean; logo?: string }
export interface Project {
  slug: string; name: string; builderSlug: string; city: string; area: string; type: string; status: string; progressPct: number; possession: string;
  priceFrom: number; available: number; total: number; cover: string | null; standing: string; about: string; unitTypes: { name: string; price: number }[];
  plan: { downPct: number; months: number; possessionPct: number }; demoSite?: boolean;
}
export interface Listing {
  id: string; agencySlug: string; agentId?: string; purpose: 'SALE' | 'RENT'; type: string; title: string; city: string; area: string; block: string | null;
  size: number; sizeUnit: string; price: number; beds: number | null; baths: number | null; verified: boolean; featured: boolean; images: string[];
  description: string; amenities: string[]; publishedAt: string; lat?: number; lng?: number;
}
export interface Dealer { memberNo: string; name: string; firm: string; category: 'DEALER' | 'BUILDER'; city: string; standing: 'APPROVED' | 'PENDING' }
export interface Market { agencies: Agency[]; builders: Builder[]; projects: Project[]; listings: Listing[]; dealers: Dealer[] }

export function useMarket() {
  return useQuery({
    queryKey: ['marketplace'],
    staleTime: Infinity,
    queryFn: async () => JSON.parse((await import('./data.json?raw')).default) as Market,
  });
}

// ── The signed-in client's own things, kept in this browser (the preview has no server). ──
export interface Inquiry { id: string; listingId?: string; projectSlug?: string; name: string; phone: string; message: string; at: string }
export interface Visit { id: string; listingId: string; when: string; note: string; at: string }
export interface SavedSearch { id: string; label: string; query: string; at: string }
interface ClientState { signedIn: boolean; name: string; saved: string[]; inquiries: Inquiry[]; visits: Visit[]; searches: SavedSearch[] }

const KEY = 'stateown.explore.client';
const empty: ClientState = { signedIn: false, name: 'Hamza Raza', saved: [], inquiries: [], visits: [], searches: [] };
let state: ClientState = (() => {
  try {
    return { ...empty, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return empty;
  }
})();
const listeners = new Set<() => void>();
function update(fn: (s: ClientState) => ClientState) {
  state = fn(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode: kept for this visit only */
  }
  listeners.forEach((l) => l());
}
export function useClient() {
  return useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => state);
}
const uid = () => Math.random().toString(36).slice(2, 10);
export const client = {
  /** The sample client starts with a few saved homes, an alert, an inquiry and a visit. */
  signIn: (m?: Market | null) =>
    update((s) => {
      if (s.saved.length || s.inquiries.length || s.visits.length || s.searches.length || !m) return { ...s, signedIn: true };
      const homes = m.listings.filter((l) => l.purpose === 'SALE' && (l.type === 'HOUSE' || l.type === 'FLAT'));
      const day = 86_400_000;
      const at = (d: number) => new Date(Date.now() + d * day).toISOString();
      return {
        ...s,
        signedIn: true,
        saved: homes.slice(0, 4).map((l) => l.id),
        searches: [{ id: uid(), label: 'For sale · House · in Karachi', query: 'purpose=SALE&type=HOUSE&city=Karachi', at: at(-6) }],
        inquiries: homes[0] ? [{ id: uid(), listingId: homes[0].id, name: s.name, phone: '0300 1234567', message: 'Is the price negotiable? I would like to visit this weekend.', at: at(-2) }] : [],
        visits: homes[1] ? [{ id: uid(), listingId: homes[1].id, when: at(2), note: '', at: at(-1) }] : [],
      };
    }),
  signOut: () => update((s) => ({ ...s, signedIn: false })),
  toggleSaved: (id: string) => update((s) => ({ ...s, saved: s.saved.includes(id) ? s.saved.filter((x) => x !== id) : [id, ...s.saved] })),
  inquire: (i: Omit<Inquiry, 'id' | 'at'>) => update((s) => ({ ...s, inquiries: [{ ...i, id: uid(), at: new Date().toISOString() }, ...s.inquiries] })),
  visit: (v: Omit<Visit, 'id' | 'at'>) => update((s) => ({ ...s, visits: [{ ...v, id: uid(), at: new Date().toISOString() }, ...s.visits] })),
  saveSearch: (label: string, query: string) => update((s) => ({ ...s, searches: [{ id: uid(), label, query, at: new Date().toISOString() }, ...s.searches.filter((x) => x.query !== query)] })),
  removeSearch: (id: string) => update((s) => ({ ...s, searches: s.searches.filter((x) => x.id !== id) })),
};
