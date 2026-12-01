import type { PlatformPermission, PlatformRole } from '@recrm/shared';
import type { Announcement, PlatformSupport, PublicBranding } from './platform';
import type {
  ClientPurpose,
  ClientStatus,
  DocumentCategory,
  FollowUpStatus,
  FollowUpType,
  ListingPurpose,
  MatchBand,
  MatchReasonCode,
  MatchStatus,
  NotificationCategory,
  Permission,
  Priority,
  PropertyStatus,
  PropertyType,
  Role,
  SizeUnit,
  BranchAccess,
  CommissionMode,
  CommissionSummary,
  DealSide,
  DealStage,
  PaymentMethod,
  TransactionType,
  AgreementKind,
  AgreementLanguage,
  AgreementStatus,
  AutomationSettings,
  Entitlements,
  BuyingTimeline,
  ConstructionStatus,
  DevelopmentStatus,
  FacingDirection,
  FurnishingStatus,
  LeadScoreReason,
  LeadScoringSettings,
  LeadTemperature,
  LostReason,
  OfferParty,
  OfferStatus,
  PlanDefinition,
  PlanKey,
  PossessionStatus,
  VerificationStatus,
  RentItemStatus,
  LeaseSummary,
} from '@recrm/shared';

export interface ApiSuccess<T> {
  success: true;
  data: T;
  message?: string;
  meta?: PageMeta & Record<string, unknown>;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paged<T> {
  items: T[];
  meta: PageMeta & Record<string, unknown>;
}

export interface UserLite {
  _id: string;
  fullName: string;
  email?: string;
}

export interface User {
  _id: string;
  email: string;
  fullName: string;
  mobileNumber?: string;
  status: string;
  mustChangePassword: boolean;
  preferences: { language: 'en' | 'ur'; theme: 'light' | 'dark' | 'system'; emailNotifications?: boolean };
  lastLoginAt?: string;
}

export interface Business {
  _id: string;
  name: string;
  /** SaaS address: <subdomain>.<base domain>. */
  subdomain?: string | null;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  currency: string;
  timezone: string;
  defaultSizeUnit: SizeUnit;
}

export interface Membership {
  _id: string;
  role: Role;
  permissions: Permission[];
  branchAccess?: BranchAccess;
  branchIds?: string[];
}

export interface Branch {
  _id: string;
  uuid: string;
  name: string;
  nameUr?: string;
  code?: string;
  address?: string;
  phone?: string;
  isDefault: boolean;
  archivedAt?: string | null;
  memberCount?: number;
  version: number;
}

export interface Session {
  user: User;
  business: Business;
  membership: Membership;
  /** Present on /auth/me (plan, modules, limits); sign-in responses fetch it right after. */
  entitlements?: Entitlements;
  platformAdmin?: boolean;
  /** Platform staff role (Control Center); null for tenant users. Present on /auth/me. */
  platform?: { role: PlatformRole; permissions: PlatformPermission[] } | null;
  branding?: PublicBranding | null;
  announcements?: Announcement[];
  support?: PlatformSupport;
}

export interface Member {
  _id: string;
  role: Role;
  status: 'ACTIVE' | 'SUSPENDED' | 'REMOVED';
  permissions: Permission[];
  branchAccess: BranchAccess;
  branchIds: string[];
  joinedAt: string;
  user: { _id: string; email: string; fullName: string; mobileNumber?: string; lastLoginAt?: string; mustChangePassword: boolean };
}

export interface Category {
  _id: string;
  key?: string | null;
  name: string;
  nameUr?: string;
  isSystem: boolean;
  sortOrder: number;
  clientCount?: number;
  archivedAt?: string | null;
}

export interface Requirement {
  _id?: string;
  isPrimary?: boolean;
  active?: boolean;
  purpose: ClientPurpose;
  propertyTypes: PropertyType[];
  areas: string[];
  societies: string[];
  blocks: string[];
  minSize?: number;
  maxSize?: number;
  sizeUnit?: SizeUnit;
  minBudget?: number;
  maxBudget?: number;
  bedroomsMin?: number;
  bathroomsMin?: number;
  possessionStatuses?: string[];
  constructionStatuses?: string[];
  amenities?: string[];
  notes?: string;
}

interface Versioned {
  _id: string;
  uuid: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string | UserLite;
}

export interface Client extends Versioned {
  branchId?: string;
  fullName: string;
  mobileNumber: string;
  alternateNumber?: string;
  whatsappNumber?: string;
  email?: string;
  address?: string;
  categoryId?: string;
  status: ClientStatus;
  priority: Priority;
  source?: string;
  assignedTo?: string;
  notes?: string;
  requirements: Requirement[];
  preferredArea?: string;
  preferredSociety?: string;
  preferredBlock?: string;
  propertyTypeRequired: PropertyType[];
  minSize?: number;
  maxSize?: number;
  sizeUnit?: SizeUnit;
  minBudget?: number;
  maxBudget?: number;
  purchaseOrRental?: ClientPurpose;
  matchCount: number;
  lastContactedAt?: string;
  campaign?: string;
  buyingTimeline?: BuyingTimeline;
  temperatureOverride?: LeadTemperature | null;
  temperature?: LeadTemperature;
  leadScore?: number;
  leadScoreReasons?: LeadScoreReason[];
  leadScoredAt?: string;
  firstContactedAt?: string;
  responseMinutes?: number;
  lostReason?: LostReason;
  lostNote?: string;
  convertedAt?: string;
  statusHistory?: { status: ClientStatus; at: string; by?: string; note?: string }[];
  assignmentHistory?: { from?: string | null; to?: string | null; at: string; by?: string; note?: string }[];
}

export interface LeadReport {
  totals: { leads: number; converted: number; conversionRate: number; unassigned: number; neverContacted: number; avgResponseMinutes: number | null };
  bySource: { source: string; leads: number; converted: number; lost: number; conversionRate: number; avgScore: number }[];
  byTemperature: Record<LeadTemperature, number>;
  aging: { key: string; count: number }[];
  lostReasons: { reason: string; count: number }[];
}

export interface InventoryReport {
  onMarket: number;
  avgDaysOnMarket: number;
  aging: { key: string; count: number; value: number }[];
  byStatus: Record<string, { count: number; value: number }>;
  byType: Record<string, number>;
  byCategory: Record<string, number>;
  oldest: { _id: string; propertyId: string; days: number; askingPrice: number; society?: string; block?: string; propertyType: PropertyType; status: PropertyStatus }[];
}

export interface ImportResult {
  created: number;
  duplicates: { row: number; name: string; existing: string }[];
  errors: { row: number; message: string }[];
}

export interface SubscriptionInfo extends Entitlements {
  cycle: 'MONTHLY' | 'ANNUAL' | null;
  usage: { users: number; branches: number; storageMb: number };
  history: { _id: string; type: string; plan: PlanKey; cycle?: string | null; amount?: number | null; reference?: string | null; note?: string | null; periodEnd?: string | null; at: string }[];
  plans: Record<PlanKey, PlanDefinition>;
  /** Public, active plans from the Control Center, in display order. */
  planList?: (PlanDefinition & { key: string; name: string; description: string | null; currency: string; trialDays: number; whiteLabel: boolean })[];
  planName?: string;
}

export interface PlatformBusiness extends Entitlements {
  _id: string;
  name: string;
  subdomain: string | null;
  url: string;
  city?: string;
  createdAt: string;
  cycle: 'MONTHLY' | 'ANNUAL' | null;
}

export interface Owner extends Versioned {
  branchId?: string;
  fullName: string;
  mobileNumber: string;
  alternateNumber?: string;
  whatsappNumber?: string;
  email?: string;
  address?: string;
  notes?: string;
  cnic?: string;
  cnicMasked?: string;
  propertyCount: number;
  properties?: Property[];
}

export interface Property extends Versioned {
  branchId?: string;
  propertyId: string;
  propertyType: PropertyType;
  listingPurpose: ListingPurpose;
  status: PropertyStatus;
  title?: string;
  area?: string;
  society?: string;
  block?: string;
  street?: string;
  plotNumber?: string;
  city?: string;
  size: number;
  sizeUnit: SizeUnit;
  sizeSqft: number;
  askingPrice: number;
  expectedFinalPrice?: number;
  minimumPrice?: number;
  negotiable: boolean;
  ownerId?: string | { _id: string; fullName: string; mobileNumber: string; whatsappNumber?: string };
  description?: string;
  latitude?: number;
  longitude?: number;
  googleMapsUrl?: string;
  bedrooms?: number;
  bathrooms?: number;
  floors?: number;
  coverImageUrl?: string;
  coverThumbnailUrl?: string;
  lastVerifiedAt?: string;
  publicListing?: { published: boolean; publishedAt?: string | null; headline?: string | null; views?: number; inquiries?: number };
  lastVerifiedBy?: string;
  matchCount: number;
  phase?: string;
  sector?: string;
  unitNumber?: string;
  possessionStatus?: PossessionStatus;
  developmentStatus?: DevelopmentStatus;
  constructionStatus?: ConstructionStatus;
  furnishing?: FurnishingStatus;
  facing?: FacingDirection;
  corner?: boolean;
  mainRoad?: boolean;
  parkFacing?: boolean;
  amenities?: string[];
  availabilityExpiresAt?: string | null;
  coOwnerIds?: string[];
  agentIds?: string[];
  priceHistory?: { price: number; at: string; by?: string; note?: string }[];
  verification?: { status: VerificationStatus; assignedTo?: string | null; submittedAt?: string | null; nextVerificationAt?: string | null };
}

export interface Verification {
  status: VerificationStatus;
  assignedTo?: string | null;
  submittedBy?: string | null;
  submittedAt?: string | null;
  checklist: { key: string; done: boolean; note?: string | null; doneBy?: string | null; doneAt?: string | null }[];
  decision?: string | null;
  remarks?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  nextVerificationAt?: string | null;
  history: { status: VerificationStatus; action: string; remarks?: string | null; by?: string | null; at: string }[];
  missingDocuments: string[];
  expiringDocuments: { fileName: string; category?: string; expiresAt: string }[];
}

export interface RentItem {
  _id: string;
  period: string;
  dueDate: string;
  amount: number;
  lateFee: number;
  paid: number;
  status: RentItemStatus;
  waivedReason?: string | null;
}

export interface Lease {
  _id: string;
  uuid: string;
  version: number;
  leaseNo: string;
  propertyId: string | { _id: string; propertyId: string; society?: string; block?: string };
  tenantId: string | { _id: string; fullName: string; mobileNumber?: string };
  landlordId?: string | { _id: string; fullName: string; mobileNumber?: string } | null;
  status: 'DRAFT' | 'ACTIVE' | 'ENDED' | 'TERMINATED';
  startDate: string;
  endDate: string;
  monthlyRent: number;
  dueDay: number;
  escalationPct: number;
  graceDays: number;
  lateFeeType: 'NONE' | 'FIXED' | 'PERCENT';
  lateFeeValue: number;
  securityDeposit: number;
  depositStatus: string;
  depositRefunded: number;
  managementFeePct: number;
  credit: number;
  schedule: RentItem[];
  payments: { _id: string; date: string; amount: number; method: PaymentMethod; reference?: string | null; allocations: { itemId: string; amount: number }[] }[];
  inspections: { _id: string; date: string; type: string; condition: string; notes?: string | null }[];
  notices?: { _id: string; type: string; date: string; subject: string; message: string; deliveredVia: string }[];
  outstanding: number;
  overdueAmount: number;
  nextDueDate?: string | null;
  endReason?: string | null;
  summary: LeaseSummary;
}

export interface WebsiteSettings {
  enabled: boolean;
  slug: string | null;
  suggestedSlug: string;
  tagline: string | null;
  about: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  showAgents: boolean;
  publishedListings: number;
  newInquiries: number;
}

export interface Inquiry {
  _id: string;
  channel: 'WEBSITE' | 'WHATSAPP';
  propertyId?: string | { _id: string; propertyId: string; society?: string; block?: string } | null;
  campaignId?: string | { _id: string; name: string } | null;
  clientId?: string | null;
  createdLead: boolean;
  name: string;
  phone: string;
  email?: string | null;
  message?: string | null;
  status: 'NEW' | 'CONTACTED' | 'SPAM';
  assignedTo?: string | { _id: string; fullName: string } | null;
  createdAt: string;
}

export interface CampaignMetrics {
  spend: number;
  leads: number;
  won: number;
  revenue: number;
  inquiries: number;
  costPerLead: number | null;
  conversionPct: number | null;
  costPerWin: number | null;
  roiPct: number | null;
  otherSpend?: number;
  bookedSpend?: number;
}

export interface Campaign {
  _id: string;
  name: string;
  channel: string;
  status: string;
  code: string;
  startDate?: string | null;
  endDate?: string | null;
  budget: number;
  spend: number;
  notes?: string | null;
  metrics: CampaignMetrics;
}

export interface CampaignReport {
  rows: (Omit<CampaignMetrics, 'inquiries'> & { _id: string; name: string; channel: string; status: string; code: string; inquiries: number })[];
  totals: Omit<CampaignMetrics, 'inquiries'>;
  bySource: { source: string; leads: number }[];
}

export interface PortalLinkInfo {
  _id: string;
  kind: 'CLIENT' | 'OWNER';
  expiresAt: string;
  revokedAt?: string | null;
  lastUsedAt?: string | null;
  useCount: number;
  createdAt: string;
}

export interface WhatsAppStatus {
  platformConfigured: boolean;
  webhookConfigured: boolean;
  phoneNumberId: string | null;
  displayNumber: string | null;
  mode: 'cloud' | 'link';
  businessAccountId: string | null;
  templates: { name: string; language: string; category: string; body: string; params: number }[];
  templatesSyncedAt: string | null;
}

export interface InstallmentPlan {
  _id: string;
  uuid: string;
  version: number;
  planNo: string;
  dealId?: string | { _id: string; dealNo: string; title?: string } | null;
  clientId: string | { _id: string; fullName: string; mobileNumber?: string };
  propertyId?: string | { _id: string; propertyId: string; society?: string; block?: string } | null;
  title?: string;
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  totalAmount: number;
  frequency: string;
  graceDays: number;
  items: { _id: string; kind: string; label: string; dueDate: string; amount: number; paid: number; status: RentItemStatus }[];
  payments: { _id: string; date: string; amount: number; method: PaymentMethod; reference?: string | null; allocations: { itemId: string; amount: number }[] }[];
  credit: number;
  outstanding: number;
  overdueAmount: number;
  paidTotal: number;
  nextDueDate?: string | null;
  cancelReason?: string | null;
  notes?: string;
}

export interface CashFlowReport {
  from: string;
  to: string;
  months: { month: string; income: number; expense: number; net: number; cumulative: number }[];
  totals: { income: number; expense: number; net: number };
}

type Buckets = Record<string, number>;
export interface AgingReport {
  receivables: { commission: Buckets; installments: Buckets; rent: Buckets; total: number };
  payables: { agents: Buckets; external: Buckets; total: number };
  receivableRows: { kind: string; ref: string; id: string; party: string; amount: number; dueDate: string; bucket: string }[];
  payableRows: { kind: string; ref: string; id: string; party: string; amount: number; since: string; bucket: string }[];
}

export interface AgentStatement {
  agent: { _id: string; fullName: string; email: string };
  rows: { _id: string; dealNo: string; title?: string; stage: DealStage; sharePct: number; expected: number; earned: number; paidOut: number; owed: number }[];
  totals: { expected: number; earned: number; paidOut: number; owed: number };
}

export interface RentRoll {
  activeLeases: number;
  monthlyRentRoll: number;
  dueThisMonth: number;
  collectedThisMonth: number;
  overdue: number;
  depositsHeld: number;
  expiringSoon: number;
}

export interface SavedView {
  _id: string;
  page: string;
  name: string;
  params: Record<string, string>;
  shared: boolean;
  userId: string;
}

export interface Match {
  _id: string;
  clientId: Pick<Client, '_id' | 'fullName' | 'mobileNumber' | 'whatsappNumber' | 'email' | 'status'>;
  propertyId: Pick<Property, '_id' | 'propertyId' | 'propertyType' | 'listingPurpose' | 'status' | 'society' | 'area' | 'block' | 'size' | 'sizeUnit' | 'askingPrice' | 'coverThumbnailUrl' | 'coverImageUrl'>;
  matchScore: number;
  band: MatchBand;
  breakdown: Record<'type' | 'location' | 'budget' | 'size' | 'purpose', number>;
  matchReasons: { code: MatchReasonCode; params?: Record<string, string | number> }[];
  status: MatchStatus;
  createdAt: string;
}

export interface FollowUp extends Versioned {
  branchId?: string;
  clientId: string | { _id: string; fullName: string; mobileNumber: string; whatsappNumber?: string };
  propertyId?: string | { _id: string; propertyId: string; society?: string; area?: string; propertyType: PropertyType };
  type: FollowUpType;
  dueAt: string;
  priority: Priority;
  notes?: string;
  assignedTo: string | UserLite;
  status: FollowUpStatus;
  reminderAt?: string;
  completedAt?: string;
  outcome?: string;
}

export interface Note extends Versioned {
  entityType: string;
  entityId: string;
  content: string;
}

export interface Activity {
  _id: string;
  type: string;
  summary: string;
  refs: { entityType: string; entityId: string; label?: string }[];
  actorUserId: UserLite;
  createdAt: string;
}

export interface FileAsset {
  _id: string;
  sharedWithPortal?: boolean;
  entityType: string;
  entityId: string;
  kind: 'image' | 'video' | 'pdf' | 'other';
  category?: DocumentCategory;
  fileName: string;
  fileUrl?: string;
  thumbnailUrl?: string;
  mimeType: string;
  fileSize: number;
  sortOrder: number;
  uploadedBy: string | UserLite;
  createdAt: string;
}

export interface AppNotification {
  _id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  deepLink?: string;
  readAt?: string | null;
  createdAt: string;
}

export interface AuditEntry {
  _id: string;
  action: string;
  entityType: string;
  entityId?: string;
  entityLabel?: string;
  changes: { field: string; oldValue: unknown; newValue: unknown }[];
  actorUserId: UserLite;
  createdAt: string;
}

export interface Deal {
  _id: string;
  uuid: string;
  version: number;
  branchId?: string;
  dealNo: string;
  title?: string;
  clientId: string | { _id: string; fullName: string; mobileNumber?: string };
  propertyId?: string | { _id: string; propertyId: string; society?: string; block?: string } | null;
  agents: { userId: string | { _id: string; fullName: string }; sharePct: number }[];
  stage: DealStage;
  lostReason?: string;
  stageHistory: { stage: DealStage; at: string; by?: string | { _id: string; fullName: string }; note?: string }[];
  agreedPrice?: number;
  finalPrice?: number;
  initialAskingPrice?: number;
  tokenAmount?: number;
  offers?: { _id: string; party: OfferParty; amount: number; status: OfferStatus; note?: string; at: string; by?: string }[];
  checklist?: { key: string; label?: string; done: boolean; doneAt?: string | null; doneBy?: string | null }[];
  approval?: { status: 'PENDING' | 'APPROVED' | 'REJECTED'; action: 'CLOSE_WON'; requestedBy?: string; requestedAt?: string; decidedBy?: string | null; decidedAt?: string | null; note?: string | null } | null;
  expectedCloseDate?: string | null;
  closedAt?: string | null;
  notes?: string;
  commission: { buyer: { mode: CommissionMode; value: number }; seller: { mode: CommissionMode; value: number } };
  payments: { _id: string; side: DealSide; amount: number; date: string; method: PaymentMethod; reference?: string; notes?: string }[];
  payouts: { _id: string; userId: string; amount: number; date?: string | null; status: 'PENDING' | 'APPROVED' | 'PAID'; notes?: string; approvedBy?: string | null; approvedAt?: string | null }[];
  adjustments?: { _id: string; amount: number; reason: string; by: string; at: string }[];
  dispute?: { status: 'OPEN' | 'RESOLVED'; reason: string; openedAt: string; resolution?: string | null; resolvedAt?: string | null } | null;
  externalShares?: { _id: string; kind: 'EXTERNAL_DEALER' | 'REFERRAL' | 'BRANCH'; name: string; mode: CommissionMode; value: number; paid: number }[];
  commissionApprovedAt?: string | null;
  expectedTotal: number;
  receivedTotal: number;
  outstanding: number;
  commissionStatus: 'PENDING' | 'PARTIALLY_RECEIVED' | 'RECEIVED';
  createdAt: string;
  updatedAt: string;
  summary?: CommissionSummary;
}

export interface TransactionCategory {
  _id: string;
  uuid: string;
  key?: string;
  name: string;
  nameUr?: string;
  type: TransactionType;
  isSystem: boolean;
  sortOrder: number;
  archivedAt?: string | null;
}

export interface Transaction {
  _id: string;
  uuid: string;
  version: number;
  branchId?: string;
  type: TransactionType;
  categoryId: string | Pick<TransactionCategory, '_id' | 'name' | 'nameUr' | 'type' | 'key'>;
  refundedAmount?: number;
  refundOf?: string | null;
  leaseId?: string | null;
  amount: number;
  date: string;
  method: PaymentMethod;
  dealId?: string | { _id: string; dealNo: string; title?: string } | null;
  propertyId?: string | { _id: string; propertyId: string } | null;
  clientId?: string | { _id: string; fullName: string } | null;
  description?: string;
  reference?: string;
  source: 'MANUAL' | 'COMMISSION';
  createdAt: string;
  updatedAt: string;
}

export interface AgreementTemplate {
  _id: string;
  uuid: string;
  key?: string;
  name: string;
  kind: AgreementKind;
  language: AgreementLanguage;
  body: string;
  builtIn: boolean;
  archivedAt?: string | null;
}

export interface Agreement {
  _id: string;
  uuid: string;
  version: number;
  branchId?: string;
  agreementNo: string;
  templateId?: string | null;
  kind: AgreementKind;
  language: AgreementLanguage;
  title?: string;
  status: AgreementStatus;
  dealId?: string | { _id: string; dealNo: string; title?: string } | null;
  clientId: string | { _id: string; fullName: string; mobileNumber?: string };
  ownerId?: string | { _id: string; fullName: string; mobileNumber?: string } | null;
  propertyId?: string | { _id: string; propertyId: string; society?: string; block?: string } | null;
  amount?: number | null;
  tokenAmount?: number | null;
  monthlyRent?: number | null;
  securityDeposit?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  clientCnic?: string;
  ownerCnic?: string;
  witness1?: string;
  witness2?: string;
  notes?: string;
  versions: { no: number; body: string; source: 'RENDER' | 'EDIT'; createdAt: string; createdBy?: string | { _id: string; fullName: string } }[];
  signedDocumentId?: string | null;
  signedAt?: string | null;
  renewalFollowUpIds: string[];
  statusHistory: { status: AgreementStatus; at: string; by?: string | { _id: string; fullName: string }; note?: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface FinanceReport {
  groupBy: 'month' | 'category';
  rows: { key: string; label: string; labelUr?: string; income: number; expense: number; net: number; count: number }[];
  totals: { income: number; expense: number; net: number };
}

export interface CommissionReport {
  groupBy: 'month' | 'agent';
  rows: { key: string; label: string; received: number; payments: number }[];
  totals: { expected: number; received: number; outstanding: number };
  outstanding: { _id: string; dealNo: string; title?: string; stage: DealStage; expectedTotal: number; receivedTotal: number; outstanding: number }[];
}

export interface DashboardSummary {
  properties: { total: number; available: number; reserved: number; sold: number; rented: number; withdrawn: number; inactive: number; needsVerification: number };
  clients: { total: number; buyers: number; rental: number; owners: number; byCategory: { categoryId: string | null; name: string; count: number }[] };
  followUps: { today: number; overdue: number };
  today: { newClients: number; newProperties: number; newMatches: number };
  deals?: { open: number; wonThisMonth: number; receivedThisMonth: number; outstanding: number };
  finance?: { incomeThisMonth: number; expenseThisMonth: number; netThisMonth: number };
  agreements?: { drafts: number; awaitingSignature: number; expiringSoon: number };
  generatedAt: string;
}

export interface Analytics {
  propertyDistribution: { type: PropertyType; count: number }[];
  propertyStatus: { status: PropertyStatus; count: number }[];
  clientCategories: { name: string; count: number }[];
  followUpPerformance: { period: string; completed: number; overdue: number; pending: number; cancelled: number }[];
  newRecords: { period: string; clients: number; properties: number; matches: number }[];
  matchQuality: { band: MatchBand; count: number }[];
  leadSources: { source: string; total: number; won: number; lost: number; active: number }[];
  teamPerformance: { userId: string; name: string; followUpsCompleted: number; followUpsOverdue: number; activeClients: number }[];
}

export interface MyDay {
  todaysFollowUps: FollowUp[];
  overdueFollowUps: FollowUp[];
  todaysMeetings: FollowUp[];
  propertyVisits: FollowUp[];
  newClients: Client[];
  newProperties: Property[];
  newMatches: Match[];
}

export interface Settings {
  matching: { weights: Record<'type' | 'location' | 'budget' | 'size' | 'purpose' | 'features', number>; storeThreshold: number; notifyThreshold: number; crossBranch: boolean };
  commission: { defaultBuyerPct: number; defaultSellerPct: number; autoCreateIncome: boolean; closeApprovalRequired?: boolean; payoutApprovalRequired?: boolean; rules?: import('@recrm/shared').CommissionRule[] };
  sqftPerUnit: Record<SizeUnit, number>;
  reminders: { defaultMinutesBefore: number };
  leadScoring: LeadScoringSettings;
  automation: AutomationSettings;
  leadAssignment?: { mode: 'NONE' | 'ROUND_ROBIN' | 'BY_SOURCE'; preferListingAgent: boolean; agentIds: string[]; bySource: { source: string; userId: string }[] };
  dealPipeline?: import('@recrm/shared').DealPipelineSettings;
  retention?: { auditLogMonths: number; activityMonths: number };
}

export interface ApiKey {
  _id: string;
  name: string;
  prefix: string;
  permissions: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface DeviceSession {
  _id: string;
  clientType: 'web' | 'mobile';
  deviceName?: string;
  userAgent?: string;
  ip?: string;
  lastUsedAt: string;
  current: boolean;
}
