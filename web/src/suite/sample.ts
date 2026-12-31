/**
 * Sample data for the enterprise-suite screens shown in the release-2 preview. Names match the
 * recorded demo agency (Yousuf Estate & Builders, Yousuf Residencia) so screens read as one business.
 * The real data comes from the API in releases 3 and 4.
 */
const DAY = 86_400_000;
export const daysFrom = (d: number) => new Date(Date.now() + d * DAY).toISOString();

export const STAFF = ['Muhammad Yousuf', 'Ahmed Yousuf', 'Sara Khan', 'Bilal Ahmed', 'Nadia Shah', 'Junaid Iqbal'];
export const AGENTS = ['Bilal Ahmed', 'Sara Khan', 'Junaid Iqbal', 'Hira Javed', 'Usman Ghani'];
export const PARTNERS = ['Imran Qureshi (Qureshi Estate)', 'Madina Estate', 'Royal Associates', 'Zam Zam Estate'];
export const CLIENTS = ['Fatima Raza', 'Usman Siddiqui', 'Kamran Hussain', 'Faraz Siddiqui', 'Ayesha Baig', 'Saad Ansari', 'Fatima Baig', 'Imran Memon', 'Imran Siddiqui', 'Imran Abbasi', 'Rabia Raza', 'Hamza Raza'];
export const PROJECTS = ['Yousuf Residencia', 'Yousuf Heights (pre-launch)'];

// ── Sales desk ───────────────────────────────────────────────────────────────
export type UnitStatus = 'AVAILABLE' | 'HELD' | 'BOOKED' | 'ALLOTTED' | 'BLOCKED';
export interface Unit { _id: string; no: string; block: string; type: string; size: string; price: number; status: UnitStatus; holder?: string; agent?: string; holdUntil?: string }
const TYPES: [string, string, number][] = [['120 sq yd plot', '120 sq yd', 7_150_000], ['240 sq yd plot', '240 sq yd', 13_900_000], ['200 sq yd villa', '200 sq yd', 24_500_000]];
export const UNITS: Unit[] = Array.from({ length: 64 }, (_, i) => {
  const block = i < 32 ? 'A' : 'B';
  const [type, size, price] = TYPES[i % 3]!;
  const r = (i * 37) % 100;
  const status: UnitStatus = r < 38 ? 'AVAILABLE' : r < 48 ? 'HELD' : r < 70 ? 'BOOKED' : r < 96 ? 'ALLOTTED' : 'BLOCKED';
  return {
    _id: `u${i}`, no: `${block}-${String((i % 32) + 1).padStart(2, '0')}`, block, type, size, price: price + (i % 4) * 250_000, status,
    holder: status === 'AVAILABLE' || status === 'BLOCKED' ? undefined : CLIENTS[i % CLIENTS.length],
    agent: status === 'AVAILABLE' ? undefined : AGENTS[i % AGENTS.length],
    holdUntil: status === 'HELD' ? daysFrom((i % 3) + 1) : undefined,
  };
});

export const EOI = [
  { _id: 'e1', no: 'EOI-0001', client: 'Rabia Raza', project: PROJECTS[1], preference: '2-bed apartment, floor 5–9', amount: 500_000, agent: 'Bilal Ahmed', at: daysFrom(-12), status: 'CONFIRMED' },
  { _id: 'e2', no: 'EOI-0002', client: 'Imran Abbasi', project: PROJECTS[1], preference: '3-bed, sea-facing', amount: 500_000, agent: 'Sara Khan', at: daysFrom(-10), status: 'CONFIRMED' },
  { _id: 'e3', no: 'EOI-0003', client: 'Saad Ansari', project: PROJECTS[1], preference: 'Penthouse', amount: 1_000_000, agent: 'Imran Qureshi (Qureshi Estate)', at: daysFrom(-7), status: 'PENDING_PAYMENT' },
  { _id: 'e4', no: 'EOI-0004', client: 'Fatima Baig', project: PROJECTS[1], preference: 'Shop, ground floor', amount: 750_000, agent: 'Madina Estate', at: daysFrom(-3), status: 'CONFIRMED' },
  { _id: 'e5', no: 'EOI-0005', client: 'Hamza Raza', project: PROJECTS[1], preference: '2-bed apartment', amount: 500_000, agent: 'Junaid Iqbal', at: daysFrom(-1), status: 'NEW' },
];

export const ALLOCATIONS = [
  { _id: 'a1', to: 'Bilal Ahmed', kind: 'Agent', units: 10, sold: 7, held: 1, target: 8, commission: '1.5%' },
  { _id: 'a2', to: 'Sara Khan', kind: 'Agent', units: 8, sold: 4, held: 2, target: 6, commission: '1.5%' },
  { _id: 'a3', to: 'Junaid Iqbal', kind: 'Agent', units: 6, sold: 2, held: 0, target: 5, commission: '1.25%' },
  { _id: 'a4', to: 'Imran Qureshi (Qureshi Estate)', kind: 'Channel partner', units: 12, sold: 9, held: 1, target: 10, commission: '2% (slab 2.5% above 10)' },
  { _id: 'a5', to: 'Madina Estate', kind: 'Channel partner', units: 8, sold: 3, held: 2, target: 6, commission: '2%' },
  { _id: 'a6', to: 'Royal Associates', kind: 'Channel partner', units: 6, sold: 1, held: 0, target: 4, commission: '2%' },
];

export const CANCELLATIONS = [
  { _id: 'c1', unit: 'A-07', client: 'Kamran Hussain', reason: 'Financing fell through', paid: 2_150_000, deduction: 215_000, refund: 1_935_000, status: 'APPROVAL', at: daysFrom(-4) },
  { _id: 'c2', unit: 'B-14', client: 'Imran Memon', reason: 'Relocating abroad', paid: 3_400_000, deduction: 340_000, refund: 3_060_000, status: 'REFUND_SCHEDULED', at: daysFrom(-11) },
  { _id: 'c3', unit: 'A-22', client: 'Faraz Siddiqui', reason: '3 installments overdue (auto-cancel notice)', paid: 1_430_000, deduction: 1_430_000, refund: 0, status: 'NOTICE_SENT', at: daysFrom(-2) },
];

export const SWAPS = [
  { _id: 's1', kind: 'Unit swap', from: 'A-03 (120 sq yd)', to: 'A-19 (240 sq yd)', client: 'Ayesha Baig', difference: 6_750_000, status: 'APPROVED', at: daysFrom(-6) },
  { _id: 's2', kind: 'Ownership transfer', from: 'Usman Siddiqui', to: 'Hamza Raza', client: 'B-05', difference: 0, status: 'NOC_ISSUED', at: daysFrom(-9) },
  { _id: 's3', kind: 'Ownership transfer', from: 'Fatima Raza', to: 'Rabia Raza (gift)', client: 'A-11', difference: 0, status: 'DOCS_PENDING', at: daysFrom(-1) },
];

export const LETTERS = [
  { _id: 'l1', kind: 'Booking confirmation', unit: 'B-21', client: 'Saad Ansari', at: daysFrom(-1), channel: 'WhatsApp + e-mail', status: 'SENT' },
  { _id: 'l2', kind: 'Allotment letter', unit: 'A-15', client: 'Fatima Raza', at: daysFrom(-3), channel: 'Printed + portal', status: 'SIGNED' },
  { _id: 'l3', kind: 'Demand letter (installment 7)', unit: 'A-02', client: 'Usman Siddiqui', at: daysFrom(-5), channel: 'WhatsApp', status: 'SENT' },
  { _id: 'l4', kind: 'Demand letter (possession dues)', unit: 'B-09', client: 'Imran Siddiqui', at: daysFrom(-8), channel: 'Courier', status: 'DELIVERED' },
  { _id: 'l5', kind: 'Possession letter', unit: 'A-01', client: 'Kamran Hussain', at: daysFrom(-14), channel: 'Printed', status: 'SIGNED' },
  { _id: 'l6', kind: 'Bank loan NOC', unit: 'B-02', client: 'Ayesha Baig', at: daysFrom(-20), channel: 'Printed', status: 'ISSUED' },
];

export const KYC = CLIENTS.slice(0, 8).map((c, i) => ({
  _id: `k${i}`, client: c, cnic: `42101-${1234560 + i * 7}-${i % 9}`, cnicCopy: i % 5 !== 3, photo: i % 4 !== 2, nominee: i % 3 !== 1, filer: i % 2 === 0, status: i % 5 === 3 ? 'MISSING' : i % 4 === 2 ? 'REVIEW' : 'VERIFIED',
}));

// ── Possession & handover ────────────────────────────────────────────────────
export const HANDOVER = UNITS.filter((u) => u.status === 'ALLOTTED').slice(0, 10).map((u, i) => ({
  _id: `h${i}`, unit: u.no, client: u.holder!, dues: i % 3 === 0 ? 0 : (i + 1) * 185_000, docs: i % 4 !== 1, inspection: ['Done', 'Scheduled', 'Pending'][i % 3]!, snags: i % 3, date: daysFrom(i * 3 - 6), status: i < 3 ? 'HANDED_OVER' : i < 6 ? 'READY' : 'NOT_READY',
}));
export const SNAGS = [
  { _id: 'n1', unit: 'A-05', item: 'Seepage in master bath ceiling', area: 'Plumbing', severity: 'HIGH', contractor: 'Usman Plumbing Works', due: daysFrom(2), status: 'OPEN' },
  { _id: 'n2', unit: 'A-05', item: 'Kitchen socket not working', area: 'Electrical', severity: 'MEDIUM', contractor: 'Bright Electric', due: daysFrom(1), status: 'IN_PROGRESS' },
  { _id: 'n3', unit: 'B-12', item: 'Main gate alignment', area: 'Civil', severity: 'LOW', contractor: 'Ali Builders', due: daysFrom(5), status: 'OPEN' },
  { _id: 'n4', unit: 'B-03', item: 'Paint touch-up, lounge wall', area: 'Finishing', severity: 'LOW', contractor: 'Ali Builders', due: daysFrom(-1), status: 'FIXED' },
  { _id: 'n5', unit: 'A-18', item: 'Water tank overflow valve', area: 'Plumbing', severity: 'MEDIUM', contractor: 'Usman Plumbing Works', due: daysFrom(3), status: 'OPEN' },
];

// ── Procurement ──────────────────────────────────────────────────────────────
export const SUPPLIERS = [
  { _id: 'v1', name: 'Lucky Cement Distributor', category: 'Cement', rating: 4.6, open: 2, spend: 8_450_000, terms: '30 days' },
  { _id: 'v2', name: 'Amreli Steels Dealer', category: 'Steel', rating: 4.4, open: 1, spend: 12_300_000, terms: 'Advance 50%' },
  { _id: 'v3', name: 'Karachi Bricks Co.', category: 'Bricks & blocks', rating: 4.1, open: 1, spend: 2_150_000, terms: '15 days' },
  { _id: 'v4', name: 'Bright Electric', category: 'Electrical', rating: 4.3, open: 0, spend: 1_480_000, terms: '30 days' },
  { _id: 'v5', name: 'Usman Plumbing Works', category: 'Plumbing', rating: 3.9, open: 1, spend: 960_000, terms: 'On delivery' },
];
export const PURCHASE_REQUESTS = [
  { _id: 'pr1', no: 'PR-0142', item: 'Cement (OPC) — 1,200 bags', site: 'Block B, phase 2', by: 'Site engineer Asif', needed: daysFrom(4), status: 'APPROVAL' },
  { _id: 'pr2', no: 'PR-0141', item: 'Steel bars 12mm — 18 tons', site: 'Block B, phase 2', by: 'Site engineer Asif', needed: daysFrom(7), status: 'APPROVED' },
  { _id: 'pr3', no: 'PR-0140', item: 'Electrical conduits & DBs', site: 'Block A villas', by: 'Ali Builders', needed: daysFrom(10), status: 'RFQ_SENT' },
  { _id: 'pr4', no: 'PR-0139', item: 'Tiles 24x24 — 3,400 sq ft', site: 'Block A villas', by: 'Sara Khan', needed: daysFrom(14), status: 'DRAFT' },
];
export const PURCHASE_ORDERS = [
  { _id: 'po1', no: 'PO-0088', supplier: 'Amreli Steels Dealer', items: 'Steel bars 12mm — 18 tons', amount: 4_860_000, delivery: daysFrom(5), received: 0, status: 'ISSUED' },
  { _id: 'po2', no: 'PO-0087', supplier: 'Lucky Cement Distributor', items: 'Cement (OPC) — 2,000 bags', amount: 2_840_000, delivery: daysFrom(-2), received: 75, status: 'PARTLY_RECEIVED' },
  { _id: 'po3', no: 'PO-0086', supplier: 'Karachi Bricks Co.', items: 'Blocks 6" — 40,000', amount: 1_120_000, delivery: daysFrom(-9), received: 100, status: 'RECEIVED' },
  { _id: 'po4', no: 'PO-0085', supplier: 'Usman Plumbing Works', items: 'PPR pipes & fittings', amount: 385_000, delivery: daysFrom(-15), received: 100, status: 'BILLED' },
];
export const BOQ = [
  { _id: 'b1', head: 'Excavation & foundation', budget: 18_000_000, committed: 17_400_000, spent: 17_100_000 },
  { _id: 'b2', head: 'Grey structure', budget: 64_000_000, committed: 51_200_000, spent: 43_900_000 },
  { _id: 'b3', head: 'Electrical', budget: 14_500_000, committed: 6_100_000, spent: 3_800_000 },
  { _id: 'b4', head: 'Plumbing & sanitary', budget: 11_000_000, committed: 5_200_000, spent: 3_100_000 },
  { _id: 'b5', head: 'Finishing (tiles, paint, woodwork)', budget: 38_000_000, committed: 4_300_000, spent: 1_200_000 },
  { _id: 'b6', head: 'Roads, parks & infrastructure', budget: 26_000_000, committed: 9_800_000, spent: 7_400_000 },
];
export const STOCK = [
  { _id: 'm1', material: 'Cement (OPC)', unit: 'bags', inHand: 640, reorder: 800, issuedWeek: 910, site: 'Main store' },
  { _id: 'm2', material: 'Steel bars 12mm', unit: 'tons', inHand: 6.5, reorder: 5, issuedWeek: 4.2, site: 'Main store' },
  { _id: 'm3', material: 'Concrete blocks 6"', unit: 'pcs', inHand: 18_400, reorder: 10_000, issuedWeek: 9_600, site: 'Block B yard' },
  { _id: 'm4', material: 'Sand (Ravi)', unit: 'cu ft', inHand: 2_100, reorder: 3_000, issuedWeek: 2_800, site: 'Block B yard' },
  { _id: 'm5', material: 'PPR pipes 1"', unit: 'lengths', inHand: 140, reorder: 60, issuedWeek: 35, site: 'Main store' },
];

// ── Land bank ────────────────────────────────────────────────────────────────
export const LAND = [
  { _id: 'p1', ref: 'LB-001', location: 'Deh Thano, Scheme 33', khasra: '214, 215', area: 48, owner: 'Haji Abdul Ghani & 3 others', price: 312_000_000, paid: 312_000_000, stage: 'MUTATED', docs: 9, next: '—' },
  { _id: 'p2', ref: 'LB-002', location: 'Deh Thano, Scheme 33', khasra: '219', area: 16, owner: 'Sher Muhammad', price: 108_800_000, paid: 54_400_000, stage: 'REGISTRY', docs: 7, next: 'Registry at Sub-Registrar, ' },
  { _id: 'p3', ref: 'LB-003', location: 'Gadap Town, Super Highway', khasra: '88/1', area: 32, owner: 'Bashir Ahmed Brohi', price: 176_000_000, paid: 10_000_000, stage: 'TOKEN', docs: 4, next: 'Title search report due' },
  { _id: 'p4', ref: 'LB-004', location: 'Malir, Memon Goth', khasra: '41–43', area: 64, owner: 'Memon family (joint)', price: 256_000_000, paid: 0, stage: 'NEGOTIATION', docs: 2, next: 'Site visit with surveyor' },
];

// ── Accounts & books ─────────────────────────────────────────────────────────
export const ACCOUNTS = [
  { code: '1000', name: 'Assets', type: 'ASSET', balance: 0, level: 0 },
  { code: '1100', name: 'Cash in hand', type: 'ASSET', balance: 1_240_000, level: 1 },
  { code: '1110', name: 'Meezan Bank — current', type: 'ASSET', balance: 38_650_000, level: 1 },
  { code: '1120', name: 'HBL — collections', type: 'ASSET', balance: 21_300_000, level: 1 },
  { code: '1200', name: 'Installments receivable', type: 'ASSET', balance: 84_900_000, level: 1 },
  { code: '1300', name: 'Land & work in progress', type: 'ASSET', balance: 612_400_000, level: 1 },
  { code: '2000', name: 'Liabilities', type: 'LIABILITY', balance: 0, level: 0 },
  { code: '2100', name: 'Suppliers payable', type: 'LIABILITY', balance: 14_820_000, level: 1 },
  { code: '2200', name: 'Customer advances (bookings)', type: 'LIABILITY', balance: 196_300_000, level: 1 },
  { code: '2300', name: 'Commission payable', type: 'LIABILITY', balance: 3_460_000, level: 1 },
  { code: '2400', name: 'Withholding tax payable', type: 'LIABILITY', balance: 1_185_000, level: 1 },
  { code: '3000', name: 'Equity', type: 'EQUITY', balance: 450_000_000, level: 0 },
  { code: '4000', name: 'Income', type: 'INCOME', balance: 0, level: 0 },
  { code: '4100', name: 'Sale of units', type: 'INCOME', balance: 128_600_000, level: 1 },
  { code: '4200', name: 'Brokerage income', type: 'INCOME', balance: 9_840_000, level: 1 },
  { code: '4300', name: 'Rent & management fees', type: 'INCOME', balance: 2_380_000, level: 1 },
  { code: '5000', name: 'Expenses', type: 'EXPENSE', balance: 0, level: 0 },
  { code: '5100', name: 'Construction cost', type: 'EXPENSE', balance: 76_500_000, level: 1 },
  { code: '5200', name: 'Commissions', type: 'EXPENSE', balance: 6_920_000, level: 1 },
  { code: '5300', name: 'Marketing', type: 'EXPENSE', balance: 4_150_000, level: 1 },
  { code: '5400', name: 'Salaries & office', type: 'EXPENSE', balance: 7_860_000, level: 1 },
];
export const JOURNAL = [
  { _id: 'j1', no: 'JV-1204', date: daysFrom(-1), memo: 'Installment 7 — A-02 Usman Siddiqui', lines: [['1120 HBL — collections', 325_000, 0], ['1200 Installments receivable', 0, 325_000]] as [string, number, number][], by: 'Nadia Shah', source: 'Receipt RC-3391' },
  { _id: 'j2', no: 'JV-1203', date: daysFrom(-1), memo: 'Booking B-21 — Saad Ansari (down payment)', lines: [['1110 Meezan Bank — current', 2_780_000, 0], ['2200 Customer advances (bookings)', 0, 2_780_000]] as [string, number, number][], by: 'Nadia Shah', source: 'Booking BK-0219' },
  { _id: 'j3', no: 'JV-1202', date: daysFrom(-2), memo: 'Cement PO-0087 bill, WHT 4.5%', lines: [['5100 Construction cost', 2_840_000, 0], ['2400 Withholding tax payable', 0, 127_800], ['2100 Suppliers payable', 0, 2_712_200]] as [string, number, number][], by: 'Nadia Shah', source: 'Bill BL-0451' },
  { _id: 'j4', no: 'JV-1201', date: daysFrom(-3), memo: 'Commission — Bilal Ahmed (Dec)', lines: [['5200 Commissions', 412_000, 0], ['2300 Commission payable', 0, 412_000]] as [string, number, number][], by: 'System', source: 'Payout run PR-12' },
  { _id: 'j5', no: 'JV-1200', date: daysFrom(-4), memo: 'Facebook lead ads — December', lines: [['5300 Marketing', 180_000, 0], ['1110 Meezan Bank — current', 0, 180_000]] as [string, number, number][], by: 'Ahmed Yousuf', source: 'Expense EX-0612' },
];
export const BANK = [
  { _id: 'bk1', date: daysFrom(-1), desc: 'IBFT USMAN SIDDIQUI', amount: 325_000, matched: 'RC-3391', status: 'MATCHED' },
  { _id: 'bk2', date: daysFrom(-1), desc: 'CHQ DEP 004512 SAAD ANSARI', amount: 2_780_000, matched: 'BK-0219', status: 'MATCHED' },
  { _id: 'bk3', date: daysFrom(-2), desc: 'RAAST P2P 0300XXXX112', amount: 150_000, matched: '', status: 'SUGGESTED' },
  { _id: 'bk4', date: daysFrom(-2), desc: 'BANK CHARGES DEC', amount: -2_450, matched: '', status: 'UNMATCHED' },
  { _id: 'bk5', date: daysFrom(-3), desc: 'IBFT FATIMA RAZA', amount: 410_000, matched: 'RC-3388', status: 'MATCHED' },
  { _id: 'bk6', date: daysFrom(-4), desc: 'CHQ 778201 LUCKY CEMENT', amount: -1_500_000, matched: 'PV-0920', status: 'MATCHED' },
];
export const CHEQUES = [
  { _id: 'q1', no: '004601', bank: 'MCB', from: 'Imran Siddiqui', unit: 'B-09', amount: 485_000, due: daysFrom(2), status: 'IN_HAND' },
  { _id: 'q2', no: '118844', bank: 'UBL', from: 'Ayesha Baig', unit: 'B-02', amount: 325_000, due: daysFrom(5), status: 'IN_HAND' },
  { _id: 'q3', no: '552013', bank: 'Meezan', from: 'Rabia Raza', unit: 'A-11', amount: 325_000, due: daysFrom(-1), status: 'DEPOSITED' },
  { _id: 'q4', no: '330187', bank: 'HBL', from: 'Faraz Siddiqui', unit: 'A-22', amount: 285_000, due: daysFrom(-6), status: 'BOUNCED' },
  { _id: 'q5', no: '004602', bank: 'MCB', from: 'Imran Siddiqui', unit: 'B-09', amount: 485_000, due: daysFrom(32), status: 'IN_HAND' },
];
export const BILLS = [
  { _id: 'bl1', no: 'BL-0451', supplier: 'Lucky Cement Distributor', amount: 2_840_000, wht: 127_800, due: daysFrom(28), status: 'APPROVED' },
  { _id: 'bl2', no: 'BL-0449', supplier: 'Karachi Bricks Co.', amount: 1_120_000, wht: 50_400, due: daysFrom(6), status: 'APPROVED' },
  { _id: 'bl3', no: 'BL-0446', supplier: 'Usman Plumbing Works', amount: 385_000, wht: 17_325, due: daysFrom(-3), status: 'OVERDUE' },
  { _id: 'bl4', no: 'BL-0443', supplier: 'Bright Electric', amount: 640_000, wht: 28_800, due: daysFrom(-12), status: 'PAID' },
];
export const TAX = [
  { _id: 't1', section: '153(1)(a) — supply of goods', base: 4_345_000, rate: '4.5%', amount: 195_525, period: 'Dec 2026', status: 'TO_DEPOSIT' },
  { _id: 't2', section: '153(1)(b) — services', base: 1_025_000, rate: '8%', amount: 82_000, period: 'Dec 2026', status: 'TO_DEPOSIT' },
  { _id: 't3', section: '236K — purchase of property (collected)', base: 52_000_000, rate: '3% / 6% non-filer', amount: 1_740_000, period: 'Dec 2026', status: 'COLLECTED' },
  { _id: 't4', section: '236C — sale/transfer (collected)', base: 31_400_000, rate: '3% / 10% non-filer', amount: 942_000, period: 'Dec 2026', status: 'COLLECTED' },
  { _id: 't5', section: '149 — salaries', base: 2_180_000, rate: 'slab', amount: 96_400, period: 'Nov 2026', status: 'DEPOSITED' },
];
export const OWNER_STATEMENTS = [
  { _id: 'os1', owner: 'Tariq Mehmood', properties: 3, rent: 465_000, fees: 37_200, expenses: 18_500, net: 409_300, status: 'SENT' },
  { _id: 'os2', owner: 'Naseem Akhtar', properties: 1, rent: 120_000, fees: 9_600, expenses: 0, net: 110_400, status: 'SENT' },
  { _id: 'os3', owner: 'Dr. Shahid Latif', properties: 2, rent: 310_000, fees: 24_800, expenses: 42_000, net: 243_200, status: 'DRAFT' },
];

// ── Commissions ──────────────────────────────────────────────────────────────
export const COMMISSION_PLANS = [
  { _id: 'cp1', name: 'In-house agents — project sales', basis: 'On 25% payment received', slabs: 'Up to 5 units 1.25% · 6–10 1.5% · 11+ 1.75%', split: 'Agent 80% / team lead 20%', members: 5 },
  { _id: 'cp2', name: 'Channel partners', basis: 'On allotment', slabs: 'Up to 10 units 2% · 11+ 2.5%', split: 'Partner 100%', members: 4 },
  { _id: 'cp3', name: 'Secondary market (resale & rent)', basis: 'On deal close', slabs: 'Flat 1% each side · rent: 1 month', split: 'Agent 60% / company 40%', members: 5 },
];
export const PAYOUTS = [
  { _id: 'po1', run: 'PR-12 · December 2026', people: 8, gross: 3_460_000, wht: 346_000, net: 3_114_000, status: 'APPROVAL' },
  { _id: 'po2', run: 'PR-11 · November 2026', people: 7, gross: 2_980_000, wht: 298_000, net: 2_682_000, status: 'PAID' },
  { _id: 'po3', run: 'PR-10 · October 2026', people: 7, gross: 2_410_000, wht: 241_000, net: 2_169_000, status: 'PAID' },
];
export const EARNERS = [
  { _id: 'er1', name: 'Imran Qureshi (Qureshi Estate)', kind: 'Partner', deals: 9, earned: 1_284_000, paid: 840_000, pending: 444_000 },
  { _id: 'er2', name: 'Bilal Ahmed', kind: 'Agent', deals: 7, earned: 846_000, paid: 434_000, pending: 412_000 },
  { _id: 'er3', name: 'Sara Khan', kind: 'Agent', deals: 4, earned: 512_000, paid: 312_000, pending: 200_000 },
  { _id: 'er4', name: 'Madina Estate', kind: 'Partner', deals: 3, earned: 418_000, paid: 0, pending: 418_000 },
  { _id: 'er5', name: 'Junaid Iqbal', kind: 'Agent', deals: 2, earned: 236_000, paid: 236_000, pending: 0 },
];

// ── Calendar & inbox ─────────────────────────────────────────────────────────
export const EVENTS = [
  { d: 0, h: 10, title: 'Site visit — A-19 with Ayesha Baig', who: 'Bilal Ahmed', kind: 'visit' },
  { d: 0, h: 12, title: 'Bank NOC pick-up — B-02', who: 'Nadia Shah', kind: 'task' },
  { d: 0, h: 16, title: 'Follow-up call — Rabia Raza (EOI)', who: 'Sara Khan', kind: 'call' },
  { d: 1, h: 11, title: 'Handover — A-01 keys to Kamran Hussain', who: 'Ahmed Yousuf', kind: 'handover' },
  { d: 1, h: 15, title: 'Partner meeting — Madina Estate allocation', who: 'Muhammad Yousuf', kind: 'meeting' },
  { d: 2, h: 10, title: 'Site visit — Yousuf Heights show flat', who: 'Junaid Iqbal', kind: 'visit' },
  { d: 2, h: 14, title: 'Snag inspection — A-05', who: 'Sara Khan', kind: 'task' },
  { d: 3, h: 9, title: 'Weekly sales review', who: 'Team', kind: 'meeting' },
  { d: 3, h: 13, title: 'Registry — LB-002 at Sub-Registrar', who: 'Muhammad Yousuf', kind: 'task' },
  { d: 4, h: 11, title: 'Site visit — 240 sq yd plots (3 buyers)', who: 'Bilal Ahmed', kind: 'visit' },
  { d: 4, h: 17, title: 'Rent collection round — Clifton', who: 'Junaid Iqbal', kind: 'call' },
  { d: 5, h: 12, title: 'Launch event — Yousuf Heights', who: 'Team', kind: 'meeting' },
];
export const CONVERSATIONS = [
  { _id: 'cv1', name: 'Hamza Raza', channel: 'Explore', last: 'Is the price negotiable? I would like to visit this weekend.', at: daysFrom(-0.05), unread: 2, owner: 'Bilal Ahmed', about: '300 sq yd house, Clifton' },
  { _id: 'cv2', name: 'Rabia Raza', channel: 'WhatsApp', last: 'Please share the payment plan for 2-bed.', at: daysFrom(-0.2), unread: 1, owner: 'Sara Khan', about: 'Yousuf Heights EOI' },
  { _id: 'cv3', name: 'Imran Qureshi (Qureshi Estate)', channel: 'Partner portal', last: 'Booked B-21 for my client, uploading CNIC now.', at: daysFrom(-0.4), unread: 0, owner: 'Ahmed Yousuf', about: 'Booking B-21' },
  { _id: 'cv4', name: 'Tariq Mehmood', channel: 'Owner portal', last: 'Received the December statement, thanks.', at: daysFrom(-1), unread: 0, owner: 'Junaid Iqbal', about: 'Owner statement' },
  { _id: 'cv5', name: 'Imran Abbasi', channel: 'E-mail', last: 'Can I pay the next two installments together?', at: daysFrom(-1.5), unread: 0, owner: 'Nadia Shah', about: 'Installments B-14' },
  { _id: 'cv6', name: 'Saad Ansari', channel: 'Facebook lead', last: 'Interested in penthouse, call after 6pm.', at: daysFrom(-2), unread: 0, owner: 'Bilal Ahmed', about: 'Lead form — launch campaign' },
];

// ── Marketplace desk ─────────────────────────────────────────────────────────
export const MARKET_LISTINGS = [
  { _id: 'ml1', title: '300 sq yd house for sale in Clifton', views: 1_284, leads: 23, saves: 61, boost: 'Featured · 4 days left', checked: daysFrom(-2), quality: 92 },
  { _id: 'ml2', title: '1100 sq ft apartment for sale in Clifton', views: 864, leads: 14, saves: 38, boost: 'Top of search · 9 days left', checked: daysFrom(-6), quality: 88 },
  { _id: 'ml3', title: '240 sq yd residential plot, Gulshan-e-Iqbal', views: 655, leads: 9, saves: 22, boost: '—', checked: daysFrom(-15), quality: 74 },
  { _id: 'ml4', title: '800 sq ft office for sale in PECHS', views: 402, leads: 5, saves: 11, boost: '—', checked: daysFrom(-31), quality: 61 },
  { _id: 'ml5', title: 'Yousuf Residencia — 120 sq yd plots (project)', views: 2_310, leads: 41, saves: 140, boost: 'Project spotlight · 12 days left', checked: daysFrom(-1), quality: 95 },
];
export const REVIEWS = [
  { _id: 'r1', by: 'Kamran Hussain', stars: 5, text: 'Possession on time and every document was ready. Bilal handled everything.', agent: 'Bilal Ahmed', at: daysFrom(-3) },
  { _id: 'r2', by: 'Ayesha Baig', stars: 4, text: 'Smooth unit swap, took a week longer than promised.', agent: 'Sara Khan', at: daysFrom(-9) },
  { _id: 'r3', by: 'Tariq Mehmood', stars: 5, text: 'Monthly rent statements are clear; tenants are well managed.', agent: 'Junaid Iqbal', at: daysFrom(-20) },
];

// ── Team hub ─────────────────────────────────────────────────────────────────
export const ONBOARDING = [
  { _id: 'ob1', name: 'Hira Javed', role: 'Estate agent', cnic: true, licence: true, agreement: true, training: 80, start: daysFrom(-10) },
  { _id: 'ob2', name: 'Usman Ghani', role: 'Estate agent', cnic: true, licence: false, agreement: true, training: 40, start: daysFrom(-4) },
  { _id: 'ob3', name: 'Zainab Iqbal', role: 'Accounts assistant', cnic: true, licence: false, agreement: false, training: 10, start: daysFrom(3) },
];
export const TARGETS = [
  { _id: 'tg1', name: 'Bilal Ahmed', leads: 64, visits: 21, deals: 7, target: 8, revenue: 98_400_000 },
  { _id: 'tg2', name: 'Sara Khan', leads: 48, visits: 15, deals: 4, target: 6, revenue: 61_200_000 },
  { _id: 'tg3', name: 'Junaid Iqbal', leads: 39, visits: 11, deals: 2, target: 5, revenue: 24_800_000 },
  { _id: 'tg4', name: 'Hira Javed', leads: 22, visits: 6, deals: 1, target: 3, revenue: 7_150_000 },
];
export const ATTENDANCE = [
  { _id: 'at1', name: 'Bilal Ahmed', in: '09:12', out: '—', place: 'Yousuf Residencia site office', visits: 3, status: 'IN_FIELD' },
  { _id: 'at2', name: 'Sara Khan', in: '09:45', out: '—', place: 'Head office, Gulshan', visits: 1, status: 'IN_OFFICE' },
  { _id: 'at3', name: 'Junaid Iqbal', in: '10:20', out: '—', place: 'Clifton (rent round)', visits: 2, status: 'IN_FIELD' },
  { _id: 'at4', name: 'Nadia Shah', in: '09:05', out: '—', place: 'Head office, Gulshan', visits: 0, status: 'IN_OFFICE' },
  { _id: 'at5', name: 'Hira Javed', in: '—', out: '—', place: '—', visits: 0, status: 'LEAVE' },
];
