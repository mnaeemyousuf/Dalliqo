/** Sample data for the builder ↔ agent network (no React: the mobile generator reads it too). */
export type AgentKind = 'STAFF' | 'INDEPENDENT';
export interface NetAgent {
  id: string; name: string; mobile: string; email: string; firm: string | null; city: string; kind: AgentKind;
  status: 'ACTIVE' | 'INVITED' | 'PAUSED'; commissionPct: number; stateownId: string; joinedAt: string;
  /** Other builders this agent also sells for (shows the account is not locked to us). */
  otherBuilders: number;
}
export type UnitStatus = 'AVAILABLE' | 'ALLOCATED' | 'BOOKED' | 'SOLD';
export interface NetUnit { code: string; projectSlug: string; block: string; type: string; size: string; price: number; status: UnitStatus; agentId: string | null; until: string | null; commissionPct: number | null }
export interface NetProject { slug: string; name: string; builder: string; city: string; kind: 'PLOTS' | 'APARTMENTS' | 'COMMERCIAL'; cover: string }
export interface SellRequest { id: string; agentId: string; projectSlug: string; units: number; note: string; at: string; status: 'PENDING' | 'APPROVED' | 'DECLINED' }

/** Builder we are signed in as (owner / manager personas). */
export const MY_BUILDER = 'Yousuf Estate & Builders';
/** The agent persona (agent@demo.stateown.com). */
export const ME_AGENT = 'ag-bilal';

export const PROJECTS: NetProject[] = [
  { slug: 'yousuf-residencia', name: 'Yousuf Residencia', builder: MY_BUILDER, city: 'Karachi', kind: 'PLOTS', cover: '/preview-media/stock/plot-4.jpg' },
  { slug: 'yousuf-heights', name: 'Yousuf Heights', builder: MY_BUILDER, city: 'Karachi', kind: 'APARTMENTS', cover: '/preview-media/stock/build-1.jpg' },
  { slug: 'yousuf-trade-centre', name: 'Yousuf Trade Centre', builder: MY_BUILDER, city: 'Karachi', kind: 'COMMERCIAL', cover: '/preview-media/stock/office-2.jpg' },
];

export const AGENTS: NetAgent[] = [
  { id: 'ag-bilal', name: 'Bilal Ahmed', mobile: '0300 1112233', email: 'agent@demo.stateown.com', firm: 'Yousuf Estate & Builders', city: 'Karachi', kind: 'STAFF', status: 'ACTIVE', commissionPct: 1.5, stateownId: 'SO-AG-10421', joinedAt: '2026-03-02', otherBuilders: 2 },
  { id: 'ag-kamran', name: 'Kamran Sheikh', mobile: '0321 4455667', email: 'kamran@crescentrealty.pk', firm: 'Crescent Realty', city: 'Karachi', kind: 'INDEPENDENT', status: 'ACTIVE', commissionPct: 2, stateownId: 'SO-AG-11873', joinedAt: '2026-05-18', otherBuilders: 4 },
  { id: 'ag-ayesha', name: 'Ayesha Siddiqui', mobile: '0333 9876543', email: 'ayesha@skylinemarketing.pk', firm: 'Skyline Real Estate Marketing', city: 'Karachi', kind: 'INDEPENDENT', status: 'ACTIVE', commissionPct: 2.5, stateownId: 'SO-AG-12090', joinedAt: '2026-07-09', otherBuilders: 3 },
  { id: 'ag-zeeshan', name: 'Zeeshan Qureshi', mobile: '0345 2223344', email: 'zeeshan.q@gmail.com', firm: null, city: 'Karachi', kind: 'INDEPENDENT', status: 'ACTIVE', commissionPct: 2, stateownId: 'SO-AG-12611', joinedAt: '2026-09-21', otherBuilders: 1 },
  { id: 'ag-sana', name: 'Sana Tariq', mobile: '0312 7788990', email: 'sana@yousufestate.pk', firm: 'Yousuf Estate & Builders', city: 'Karachi', kind: 'STAFF', status: 'ACTIVE', commissionPct: 1.5, stateownId: 'SO-AG-12745', joinedAt: '2026-10-04', otherBuilders: 0 },
  { id: 'ag-fahad', name: 'Fahad Malik', mobile: '0300 5556677', email: 'fahad@capitalpp.pk', firm: 'Capital Property Point', city: 'Islamabad', kind: 'INDEPENDENT', status: 'INVITED', commissionPct: 2, stateownId: 'SO-AG-13002', joinedAt: '2026-12-28', otherBuilders: 5 },
];

export function buildUnits(): NetUnit[] {
  const units: NetUnit[] = [];
  const who = ['ag-bilal', 'ag-kamran', 'ag-ayesha', 'ag-zeeshan', 'ag-sana'];
  let n = 0;
  const push = (u: Omit<NetUnit, 'status' | 'agentId' | 'until' | 'commissionPct'>) => {
    const r = (n * 37 + 11) % 100;
    n++;
    const status: UnitStatus = r < 18 ? 'SOLD' : r < 30 ? 'BOOKED' : r < 62 ? 'ALLOCATED' : 'AVAILABLE';
    const agentId = status === 'AVAILABLE' ? null : who[n % who.length]!;
    units.push({ ...u, status, agentId, until: status === 'ALLOCATED' ? `2027-0${1 + (n % 3)}-${10 + (n % 18)}` : null, commissionPct: agentId ? (agentId === 'ag-bilal' || agentId === 'ag-sana' ? 1.5 : 2) : null });
  };
  for (const block of ['A', 'B', 'C', 'D']) for (let i = 1; i <= 12; i++) {
    const big = i % 4 === 0;
    push({ code: `${block}-${String(i).padStart(2, '0')}`, projectSlug: 'yousuf-residencia', block: `Block ${block}`, type: big ? '240 sq yd plot' : '120 sq yd plot', size: big ? '240 sq yd' : '120 sq yd', price: big ? 21_500_000 : 11_800_000 });
  }
  for (let floor = 1; floor <= 8; floor++) for (const u of [1, 2, 3, 4, 5, 6]) {
    const type = u <= 2 ? '3 bed apartment' : u <= 5 ? '2 bed apartment' : 'Penthouse studio';
    push({ code: `${floor}${String(u).padStart(2, '0')}`, projectSlug: 'yousuf-heights', block: `Floor ${floor}`, type, size: u <= 2 ? '1,650 sq ft' : u <= 5 ? '1,150 sq ft' : '780 sq ft', price: (u <= 2 ? 32_000_000 : u <= 5 ? 22_500_000 : 16_000_000) + floor * 250_000 });
  }
  for (const f of ['G', 'M', '1', '2']) for (let i = 1; i <= 8; i++) {
    const shop = f === 'G' || f === 'M';
    push({ code: `${f}-${i}`, projectSlug: 'yousuf-trade-centre', block: f === 'G' ? 'Ground floor' : f === 'M' ? 'Mezzanine' : `Floor ${f}`, type: shop ? 'Shop' : 'Office', size: shop ? '320 sq ft' : '850 sq ft', price: shop ? (f === 'G' ? 18_000_000 : 12_500_000) : 24_000_000 });
  }
  return units;
}

export const REQUESTS: SellRequest[] = [
  { id: 'rq-1', agentId: 'ag-fahad', projectSlug: 'yousuf-heights', units: 6, note: 'I have Islamabad buyers for 2 bed apartments in Karachi (overseas families).', at: '2026-12-29', status: 'PENDING' },
  { id: 'rq-2', agentId: 'ag-zeeshan', projectSlug: 'yousuf-trade-centre', units: 4, note: 'Two shop buyers from Saddar ready for token.', at: '2026-12-30', status: 'PENDING' },
];

/** What the agent persona sees from other builders (they are not in this business). */
export interface OtherBuilderLink { builder: string; logo: string; project: string; city: string; allocated: number; booked: number; commissionPct: number; until: string; status: 'ACTIVE' | 'PENDING'; cover: string }
export const AGENT_OTHER_BUILDERS: OtherBuilderLink[] = [
  { builder: 'Heights Builders & Developers', logo: 'H', project: 'Ocean View Residency', city: 'Karachi', allocated: 6, booked: 2, commissionPct: 2, until: '2027-02-28', status: 'ACTIVE', cover: '/preview-media/stock/flat-3.jpg' },
  { builder: 'Indus Developers', logo: 'I', project: 'Indus Business Square', city: 'Karachi', allocated: 4, booked: 1, commissionPct: 2.5, until: '2027-03-15', status: 'ACTIVE', cover: '/preview-media/stock/office-1.jpg' },
  { builder: 'Margalla Builders', logo: 'M', project: 'Margalla Smart Villas', city: 'Islamabad', allocated: 0, booked: 0, commissionPct: 2, until: '—', status: 'PENDING', cover: '/preview-media/stock/house-4.jpg' },
];

