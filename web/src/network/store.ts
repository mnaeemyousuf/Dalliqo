import { useSyncExternalStore } from 'react';
import { AGENTS, PROJECTS, REQUESTS, buildUnits, type NetAgent, type NetUnit, type SellRequest } from './data';
export * from './data';

/**
 * Builder ↔ estate-agent network (release preview, kept in this browser).
 *
 * A builder adds agents (its own staff, or independent estate agents who already have a Stateown
 * account) and allocates units of its projects to them. An agent's account is their own: they can
 * be connected to several builders at once and also sell their own listings.
 */
interface State { agents: NetAgent[]; units: NetUnit[]; requests: SellRequest[]; myRequests: { id: string; builder: string; project: string; units: number; note: string; at: string }[] }
const KEY = 'stateown.network.v1';
const seed = (): State => ({ agents: AGENTS, units: buildUnits(), requests: REQUESTS, myRequests: [] });
let state: State = (() => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...seed(), ...JSON.parse(raw) } : seed();
  } catch {
    return seed();
  }
})();
const listeners = new Set<() => void>();
function set(fn: (s: State) => State) {
  state = fn(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode: kept for this visit only */
  }
  listeners.forEach((l) => l());
}
export function useNetwork() {
  return useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => state);
}
export const projects = PROJECTS;
const uid = () => Math.random().toString(36).slice(2, 9);
const today = () => new Date().toISOString().slice(0, 10);

export const network = {
  addAgent(a: Omit<NetAgent, 'id' | 'stateownId' | 'joinedAt' | 'status' | 'otherBuilders'> & { existing: boolean }) {
    const { existing, ...rest } = a;
    const agent: NetAgent = { ...rest, id: `ag-${uid()}`, stateownId: `SO-AG-${13100 + state.agents.length}`, joinedAt: today(), status: existing ? 'ACTIVE' : 'INVITED', otherBuilders: existing ? 1 : 0 };
    set((s) => ({ ...s, agents: [...s.agents, agent] }));
    return agent;
  },
  setAgent(id: string, patch: Partial<NetAgent>) {
    set((s) => ({ ...s, agents: s.agents.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  },
  allocate(codes: string[], projectSlug: string, agentId: string, until: string, commissionPct: number) {
    set((s) => ({ ...s, units: s.units.map((u) => (u.projectSlug === projectSlug && codes.includes(u.code) && u.status !== 'SOLD' && u.status !== 'BOOKED' ? { ...u, status: 'ALLOCATED', agentId, until, commissionPct } : u)) }));
  },
  release(codes: string[], projectSlug: string) {
    set((s) => ({ ...s, units: s.units.map((u) => (u.projectSlug === projectSlug && codes.includes(u.code) && u.status === 'ALLOCATED' ? { ...u, status: 'AVAILABLE', agentId: null, until: null, commissionPct: null } : u)) }));
  },
  book(code: string, projectSlug: string) {
    set((s) => ({ ...s, units: s.units.map((u) => (u.projectSlug === projectSlug && u.code === code ? { ...u, status: 'BOOKED' } : u)) }));
  },
  decide(id: string, status: 'APPROVED' | 'DECLINED') {
    const rq = state.requests.find((r) => r.id === id);
    set((s) => ({ ...s, requests: s.requests.map((r) => (r.id === id ? { ...r, status } : r)), agents: status === 'APPROVED' && rq ? s.agents.map((a) => (a.id === rq.agentId ? { ...a, status: 'ACTIVE' } : a)) : s.agents }));
    if (status === 'APPROVED' && rq) {
      const free = state.units.filter((u) => u.projectSlug === rq.projectSlug && u.status === 'AVAILABLE').slice(0, rq.units).map((u) => u.code);
      const agent = state.agents.find((a) => a.id === rq.agentId);
      network.allocate(free, rq.projectSlug, rq.agentId, '2027-03-31', agent?.commissionPct ?? 2);
    }
  },
  requestToSell(builder: string, project: string, units: number, note: string) {
    set((s) => ({ ...s, myRequests: [{ id: uid(), builder, project, units, note, at: today() }, ...s.myRequests] }));
  },
  reset() {
    set(() => seed());
  },
};
