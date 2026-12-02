/**
 * Permission catalogue. Permissions are the unit of authorization; roles are
 * just named presets of permissions. The API is the only place permissions are
 * enforced — clients use this list purely to hide controls the user can't use.
 */
export const PERMISSIONS = {
  CLIENTS_READ: 'clients:read',
  CLIENTS_CREATE: 'clients:create',
  CLIENTS_UPDATE: 'clients:update',
  CLIENTS_DELETE: 'clients:delete',

  PROPERTIES_READ: 'properties:read',
  PROPERTIES_CREATE: 'properties:create',
  PROPERTIES_UPDATE: 'properties:update',
  PROPERTIES_DELETE: 'properties:delete',
  /** See the owner's minimum acceptable price (hidden from everyone else). */
  PROPERTIES_VIEW_FLOOR: 'properties:view_floor_price',

  OWNERS_READ: 'owners:read',
  OWNERS_CREATE: 'owners:create',
  OWNERS_UPDATE: 'owners:update',
  OWNERS_DELETE: 'owners:delete',

  MATCHES_READ: 'matches:read',
  MATCHES_MANAGE: 'matches:manage',

  FOLLOWUPS_READ: 'followups:read',
  FOLLOWUPS_CREATE: 'followups:create',
  FOLLOWUPS_UPDATE: 'followups:update',
  FOLLOWUPS_DELETE: 'followups:delete',

  NOTES_CREATE: 'notes:create',
  NOTES_MANAGE_ALL: 'notes:manage_all',

  DOCUMENTS_READ: 'documents:read',
  DOCUMENTS_UPLOAD: 'documents:upload',
  DOCUMENTS_DELETE: 'documents:delete',
  /** CNIC copies, title documents and owners' CNIC numbers. */
  DOCUMENTS_SENSITIVE: 'documents:read_sensitive',

  /** Submit listings for verification and work the checklist. */
  VERIFICATION_SUBMIT: 'verification:submit',
  /** Approve, reject or send back verifications (verification officers). */
  VERIFICATION_DECIDE: 'verification:decide',

  /** Deals the user is an agent on. */
  DEALS_READ: 'deals:read',
  /** Every deal (not only the user's own) and all commission figures. */
  DEALS_READ_ALL: 'deals:read_all',
  DEALS_CREATE: 'deals:create',
  DEALS_UPDATE: 'deals:update',
  DEALS_DELETE: 'deals:delete',
  /** Record commission payments received and agent payouts. */
  COMMISSIONS_MANAGE: 'commissions:manage',
  /** Approve deals closing as won when approvals are switched on. */
  DEALS_APPROVE: 'deals:approve',

  /** Income & expense entries and the finance report. */
  FINANCE_READ: 'finance:read',
  FINANCE_CREATE: 'finance:create',
  /** Edit entries and manage the categories. */
  FINANCE_UPDATE: 'finance:update',
  FINANCE_DELETE: 'finance:delete',

  AGREEMENTS_READ: 'agreements:read',
  AGREEMENTS_CREATE: 'agreements:create',
  /** Edit drafts, render new versions, change status, attach the signed copy. */
  AGREEMENTS_UPDATE: 'agreements:update',
  AGREEMENTS_DELETE: 'agreements:delete',
  /** Add and edit agreement templates. */
  TEMPLATES_MANAGE: 'templates:manage',

  /** Leases, rent schedules and rent payments. */
  RENTALS_READ: 'rentals:read',
  RENTALS_MANAGE: 'rentals:manage',

  /** Maintenance tickets and vendors (property management). */
  MAINTENANCE_READ: 'maintenance:read',
  MAINTENANCE_MANAGE: 'maintenance:manage',

  /** Developer projects, their unit inventory, price lists and construction progress. */
  PROJECTS_READ: 'projects:read',
  /** Create and edit projects, units, price lists, approvals and progress updates. */
  PROJECTS_MANAGE: 'projects:manage',
  /** Hold, book, cancel, allot, hand over and transfer units. */
  UNITS_BOOK: 'units:book',
  /** Channel partners (outside brokers), their registered leads and payouts. */
  PARTNERS_MANAGE: 'partners:manage',

  /** Agency website, campaigns and WhatsApp Business settings. */
  MARKETING_MANAGE: 'marketing:manage',

  REPORTS_READ: 'reports:read',
  EXPORTS_CREATE: 'exports:create',

  MEMBERS_READ: 'members:read',
  MEMBERS_MANAGE: 'members:manage',

  /** Create, rename and archive branches. Which branches a member can SEE is set on the membership. */
  BRANCHES_MANAGE: 'branches:manage',

  BUSINESS_MANAGE: 'business:manage',
  SETTINGS_MANAGE: 'settings:manage',
  AUDIT_READ: 'audit:read',
  /** See and reassign everyone's tasks (everyone sees and works their own). */
  TASKS_READ_ALL: 'tasks:read_all',
  /** Decide approval requests routed to this member (discounts, refunds, payouts, change orders…). */
  APPROVALS_DECIDE: 'approvals:decide',
  /** Construction: daily site reports, contractors, change orders. */
  CONSTRUCTION_READ: 'construction:read',
  CONSTRUCTION_MANAGE: 'construction:manage',
  /** Investment portfolio: holdings, valuations, income and expenses. */
  PORTFOLIO_READ: 'portfolio:read',
  PORTFOLIO_MANAGE: 'portfolio:manage',
  /** Association: members, dues, events, committees, complaints. */
  ASSOCIATION_READ: 'association:read',
  ASSOCIATION_MANAGE: 'association:manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = Object.freeze(Object.values(PERMISSIONS));

export function isPermission(value: string): value is Permission {
  return (ALL_PERMISSIONS as readonly string[]).includes(value);
}

/** Grouping used by permission editors in the web and mobile UIs. */
export const PERMISSION_GROUPS: Record<string, readonly Permission[]> = {
  work: [PERMISSIONS.TASKS_READ_ALL, PERMISSIONS.APPROVALS_DECIDE],
  construction: [PERMISSIONS.CONSTRUCTION_READ, PERMISSIONS.CONSTRUCTION_MANAGE],
  portfolio: [PERMISSIONS.PORTFOLIO_READ, PERMISSIONS.PORTFOLIO_MANAGE],
  association: [PERMISSIONS.ASSOCIATION_READ, PERMISSIONS.ASSOCIATION_MANAGE],
  clients: [PERMISSIONS.CLIENTS_READ, PERMISSIONS.CLIENTS_CREATE, PERMISSIONS.CLIENTS_UPDATE, PERMISSIONS.CLIENTS_DELETE],
  properties: [
    PERMISSIONS.PROPERTIES_READ,
    PERMISSIONS.PROPERTIES_CREATE,
    PERMISSIONS.PROPERTIES_UPDATE,
    PERMISSIONS.PROPERTIES_DELETE,
    PERMISSIONS.PROPERTIES_VIEW_FLOOR,
  ],
  owners: [PERMISSIONS.OWNERS_READ, PERMISSIONS.OWNERS_CREATE, PERMISSIONS.OWNERS_UPDATE, PERMISSIONS.OWNERS_DELETE],
  matches: [PERMISSIONS.MATCHES_READ, PERMISSIONS.MATCHES_MANAGE],
  followups: [
    PERMISSIONS.FOLLOWUPS_READ,
    PERMISSIONS.FOLLOWUPS_CREATE,
    PERMISSIONS.FOLLOWUPS_UPDATE,
    PERMISSIONS.FOLLOWUPS_DELETE,
  ],
  notes: [PERMISSIONS.NOTES_CREATE, PERMISSIONS.NOTES_MANAGE_ALL],
  documents: [PERMISSIONS.DOCUMENTS_READ, PERMISSIONS.DOCUMENTS_UPLOAD, PERMISSIONS.DOCUMENTS_DELETE, PERMISSIONS.DOCUMENTS_SENSITIVE],
  verification: [PERMISSIONS.VERIFICATION_SUBMIT, PERMISSIONS.VERIFICATION_DECIDE],
  deals: [
    PERMISSIONS.DEALS_READ,
    PERMISSIONS.DEALS_READ_ALL,
    PERMISSIONS.DEALS_CREATE,
    PERMISSIONS.DEALS_UPDATE,
    PERMISSIONS.DEALS_DELETE,
    PERMISSIONS.COMMISSIONS_MANAGE,
    PERMISSIONS.DEALS_APPROVE,
  ],
  finance: [PERMISSIONS.FINANCE_READ, PERMISSIONS.FINANCE_CREATE, PERMISSIONS.FINANCE_UPDATE, PERMISSIONS.FINANCE_DELETE],
  agreements: [
    PERMISSIONS.AGREEMENTS_READ,
    PERMISSIONS.AGREEMENTS_CREATE,
    PERMISSIONS.AGREEMENTS_UPDATE,
    PERMISSIONS.AGREEMENTS_DELETE,
    PERMISSIONS.TEMPLATES_MANAGE,
  ],
  rentals: [PERMISSIONS.RENTALS_READ, PERMISSIONS.RENTALS_MANAGE],
  maintenance: [PERMISSIONS.MAINTENANCE_READ, PERMISSIONS.MAINTENANCE_MANAGE],
  projects: [PERMISSIONS.PROJECTS_READ, PERMISSIONS.PROJECTS_MANAGE, PERMISSIONS.UNITS_BOOK, PERMISSIONS.PARTNERS_MANAGE],
  marketing: [PERMISSIONS.MARKETING_MANAGE],
  reports: [PERMISSIONS.REPORTS_READ, PERMISSIONS.EXPORTS_CREATE],
  administration: [
    PERMISSIONS.MEMBERS_READ,
    PERMISSIONS.MEMBERS_MANAGE,
    PERMISSIONS.BRANCHES_MANAGE,
    PERMISSIONS.BUSINESS_MANAGE,
    PERMISSIONS.SETTINGS_MANAGE,
    PERMISSIONS.AUDIT_READ,
  ],
};
