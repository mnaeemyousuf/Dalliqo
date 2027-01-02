// Release 2 manuals: what every screen is for and what its users can do there. The buttons and
// tabs each role actually gets are read from the captured screens (r2-capture.mjs) and printed
// under each screen, so role differences in the manual always match the product.

export const RELEASE = 'Release 2';
export const DEMO = 'https://demo.stateown.com';
export const APK = 'https://github.com/mnaeemyousuf/Dalliqo/releases/download/preview-r2-5/Stateown-Preview-R2-5.apk';

/** Sidebar sections, in menu order. */
export const SECTIONS = [
  ['Overview', ['/', '/my-day', '/tasks', '/approvals']],
  ['Clients & listings', ['/clients', '/clients/:id', '/properties', '/properties/:id', '/owners', '/matches', '/followups', '/verifications']],
  ['Sales, projects & money', ['/deals', '/deals/:id', '/agreements', '/projects', '/projects/:id', '/construction', '/partners', '/leases', '/leases/:id', '/maintenance', '/installments', '/finance', '/portfolio', '/association', '/marketing', '/documents', '/reports']],
  ['Builder ↔ agent network', ['/network', '#network-allocate', '#network-add', '#network-requests', '/my-builders', '#mybuilders-find']],
  ['Enterprise suite', ['/inbox', '/calendar', '/sales-desk', '/commissions', '/books', '/procurement', '/handover', '/land', '/marketplace-desk', '/team-hub', '/report-builder']],
  ['Team & administration', ['/users', '/audit', '/notifications', '/settings']],
  ['Control Center', ['/platform', '/platform/sites', '#sites-configure']],
];

/** Screen catalogue: purpose and the things a user does there. */
export const SCREENS = {
  '/': { title: 'Dashboard', purpose: 'Your start page. It shows the numbers that matter today for the part of the business you can see: new inquiries, follow-ups due, deals in progress, collections and recent activity.', can: ['See today’s key figures at a glance; click a card to open the list behind it', 'Jump to overdue follow-ups and new inquiries', 'Use the green “Create” button (top bar) to add a client, property, deal or follow-up from anywhere', 'Switch branch (when your business has several) with the branch selector in the top bar'] },
  '/my-day': { title: 'My Day', purpose: 'A personal to-do list for today: your visits, calls, follow-ups, tasks and approvals in time order.', can: ['Work through today’s items from top to bottom', 'Mark a follow-up or task done, or move it to another time', 'Open the client or property behind an item in one click'] },
  '/tasks': { title: 'Tasks', purpose: 'Team tasks with owners, due dates and status, so nothing is forgotten between colleagues.', can: ['Create a task and assign it to yourself or a colleague', 'Filter by status, person or due date', 'Move a task from To do to In progress to Done'] },
  '/approvals': { title: 'Approvals', purpose: 'Requests that need a manager’s or owner’s decision: discounts, refunds, expenses, unit holds and similar.', can: ['Review each request with its amount, reason and requester', 'Approve or reject with a comment (when you are an approver)', 'See the history of decided requests'] },
  '/clients': { title: 'Clients', purpose: 'Every buyer, tenant, seller and investor your business deals with, with their requirements and status.', can: ['Search and filter clients by status, category, budget, area or agent', 'Add a new client with requirements (purpose, type, budget, areas)', 'Open a client to see history, matches, follow-ups, notes and documents', 'Share matching properties on WhatsApp from the client page'] },
  '/clients/:id': { title: 'Client record page', purpose: 'Everything about one client in one place.', can: ['Edit contact details and requirements', 'See suggested matching properties and send them', 'Schedule a follow-up or visit, write a note, upload a document', 'See the full timeline of calls, visits and changes'] },
  '/properties': { title: 'Properties', purpose: 'Your listings — for sale and for rent — with price, size, location, photos, owner and availability.', can: ['Search and filter by purpose, type, city, area, price and status', 'Add a listing with photos, features and the owner', 'Open a property to update status, price or availability', 'Publish a listing to the Explore marketplace and your website'] },
  '/properties/:id': { title: 'Property record page', purpose: 'One listing with its photos, details, owner, matching clients and history.', can: ['Update price, status and availability', 'See clients whose requirements match this property', 'Share the listing on WhatsApp or as a link', 'Upload photos and documents'] },
  '/owners': { title: 'Owners', purpose: 'Landlords and sellers whose properties you list.', can: ['Add an owner and link their properties', 'See each owner’s listings, leases and payouts', 'Send an owner their private portal link'] },
  '/matches': { title: 'Matches', purpose: 'Stateown matches client requirements against listings automatically. This screen lists the best client–property pairs.', can: ['Review suggested matches and their score', 'Send a match to the client on WhatsApp', 'Mark a match as sent, interested or rejected'] },
  '/followups': { title: 'Follow-ups', purpose: 'Calls, visits and meetings that are due, overdue or done.', can: ['See overdue and today’s follow-ups first', 'Schedule, reschedule or complete a follow-up with an outcome', 'Filter by agent, type and date'] },
  '/verifications': { title: 'Verifications', purpose: 'Listings whose availability and price need confirming with the owner, so the marketplace only shows live listings.', can: ['See listings due for verification', 'Record that the owner confirmed (or that the property is gone)', 'Submit documents for listing verification'] },
  '/deals': { title: 'Deals', purpose: 'Sales and rentals in progress, from first offer to closing, on a pipeline board or a list.', can: ['Create a deal for a client and a property or project unit', 'Move a deal through the stages of your pipeline', 'Record the agreed price and commission', 'Open a deal to see parties, payments and documents'] },
  '/deals/:id': { title: 'Deal record page', purpose: 'One deal with its stage, parties, price, commission, payments and documents.', can: ['Move the deal to the next stage', 'Record commission and payments received', 'Generate the agreement from a template'] },
  '/agreements': { title: 'Agreements', purpose: 'Sale, rent and token agreements generated from templates and kept with the deal.', can: ['Create an agreement from a template', 'Download or print it as PDF', 'Track which agreements are signed'] },
  '/projects': { title: 'Projects', purpose: 'Your development projects with their inventory of plots, flats, shops and offices.', can: ['Open a project to see its unit inventory by block or floor', 'Hold, book or release a unit for a client or partner', 'See sold, available and held units and their value'] },
  '/projects/:id': { title: 'Project record page', purpose: 'One project: unit grid, prices, payment plan, bookings and documents.', can: ['Click a unit to hold or book it', 'See the payment plan and buyers', 'Share the project page with a client'] },
  '/construction': { title: 'Construction', purpose: 'Site progress for your projects: milestones, daily reports, materials and costs.', can: ['See progress of every project and milestone', 'Read daily site reports with photos', 'Compare actual cost against budget'] },
  '/partners': { title: 'Channel partners', purpose: 'Outside agencies and dealers that sell your project units. Each partner gets a private portal link.', can: ['Add a partner and choose the projects they may sell', 'See holds and bookings each partner made', 'Send the partner their portal link'] },
  '/leases': { title: 'Rentals', purpose: 'Leases for the properties you manage: tenant, rent, deposit, dates and rent collection.', can: ['Create a lease and its rent schedule', 'Record rent received and see what is overdue', 'Renew or end a lease'] },
  '/leases/:id': { title: 'Lease record page', purpose: 'One lease with tenant, owner, rent schedule and payments.', can: ['Record a rent payment', 'Send a reminder to the tenant', 'Renew or end the lease'] },
  '/maintenance': { title: 'Maintenance', purpose: 'Repair and service requests for managed properties.', can: ['Log a request and assign it', 'Track it from open to fixed', 'Record the cost against the property'] },
  '/installments': { title: 'Installments', purpose: 'Instalment plans of project buyers: what is due, received and overdue.', can: ['See dues by month and overdue buyers', 'Record an instalment received', 'Send a reminder or a notice'] },
  '/finance': { title: 'Income & expense', purpose: 'Money in and out of the office: commission received, payouts, rent, salaries, bills — with receipts.', can: ['Record income or an expense with a receipt', 'Filter by month, category and branch', 'See profit for the period'] },
  '/portfolio': { title: 'Portfolio', purpose: 'Properties the business or its investors own, with value, rent yield and documents.', can: ['See value and yield of each asset', 'Record a valuation', 'Open the documents of an asset'] },
  '/association': { title: 'Association', purpose: 'Society or building association management: members, dues and notices.', can: ['See members and their dues', 'Record dues received', 'Publish a notice'] },
  '/marketing': { title: 'Marketing', purpose: 'Campaigns and lead sources: which ads and portals bring inquiries and deals.', can: ['See leads and cost per source', 'Create a campaign and track its results'] },
  '/documents': { title: 'Documents', purpose: 'All files of the business — CNIC copies, title documents, agreements, photos — in one searchable place.', can: ['Upload a document and link it to a client, property or deal', 'Search and preview documents', 'Sensitive documents are visible only to people with that permission'] },
  '/reports': { title: 'Reports', purpose: 'Ready-made reports on sales, commissions, follow-ups, agents and finance.', can: ['Choose a report and a period', 'Download it as Excel or PDF (when you have export permission)'] },
  '/network': { title: 'Agents & unit allocation', purpose: 'For builders: add your own agents or independent estate agents, and allocate units of your projects to them. An agent keeps their own Stateown account and can sell for other builders too.', can: ['Add an agent: search an agent who already has a Stateown account, or invite a new one by mobile number', 'Choose the relationship (our staff or independent), commission and projects', 'Allocate units to an agent until a date, or take units back', 'Approve or decline agents’ requests to sell your projects', 'Compare agents on units allocated, booked and sold (Performance tab)'] },
  '#network-allocate': { title: 'Allocate units', purpose: 'The unit grid of the selected project. Colours show available, allocated, booked and sold units; allocated units show the agent’s name.', can: ['Pick one project, then tap the units to allocate', 'Choose the agent, the end date and the commission, then press “Allocate to agent”', 'Select allocated units and press “Take back selected” to return them to stock'] },
  '#network-add': { title: 'Add an agent', purpose: 'The form for connecting an agent to your business.', can: ['“Agent already on Stateown”: search by name, agency or Stateown ID and connect', '“New agent”: enter name and mobile; the agent gets an invite to create their own account', 'Set relationship, commission % and the projects they may sell'] },
  '#network-requests': { title: 'Requests from agents', purpose: 'Agents who want to sell your projects ask here for units.', can: ['Read the agent’s message and requested number of units', 'Approve (units are allocated automatically) or decline'] },
  '/my-builders': { title: 'Builders I sell for', purpose: 'For estate agents: every builder that has allocated units to you, in one list. Your agent account belongs to you, not to a builder.', can: ['See builders, projects and units allocated to you, with your commission and end date', 'Share a unit on WhatsApp with a client', 'Request a booking for a client', 'Ask another builder for units to sell (“Find more projects to sell”)'] },
  '#mybuilders-find': { title: 'Ask a builder for units', purpose: 'Send a request to a builder on Stateown to sell their project.', can: ['Choose builder and project, the number of units and a message', 'Follow the request under “My requests” until the builder answers'] },
  '/inbox': { title: 'Inbox', purpose: 'WhatsApp, marketplace, website and portal messages from clients in one shared inbox.', can: ['Read and reply to conversations', 'Assign a conversation to a colleague', 'Turn a message into a client or follow-up'] },
  '/calendar': { title: 'Team calendar', purpose: 'Visits, calls, meetings and handovers of the whole team by day and week.', can: ['Filter the calendar by person', 'Add an event', 'Open the client or property of an event'] },
  '/sales-desk': { title: 'Sales desk', purpose: 'Project inventory at the sales counter: holds, bookings, expressions of interest, allocations to partners, cancellations, transfers, letters and buyer KYC.', can: ['See available, held and sold units on the inventory grid', 'Record an expression of interest (EOI) or a booking', 'Handle cancellations, refunds, swaps and transfers', 'Issue allotment and other letters', 'Check buyer KYC documents'] },
  '/commissions': { title: 'Commissions & payouts', purpose: 'Commission plans with slabs and splits, monthly payout runs with tax deduction, and statements for every agent and partner.', can: ['See earned, paid and pending commission per person', 'Draft a payout run and send statements', 'Read the commission plans and slabs'] },
  '/books': { title: 'Accounts & books', purpose: 'Double-entry accounts: chart of accounts, vouchers, bank reconciliation, trial balance and statements.', can: ['Post a voucher', 'Reconcile bank entries', 'View trial balance, profit & loss and balance sheet'] },
  '/procurement': { title: 'Procurement', purpose: 'Buying materials for construction: requisitions, quotations, purchase orders and goods received.', can: ['Raise a requisition and collect quotations', 'Issue a purchase order', 'Record goods received and bills'] },
  '/handover': { title: 'Possession & handover', purpose: 'Handing units to buyers: readiness checks, dues clearance, snag lists and possession letters.', can: ['See which units are ready for handover', 'Record snags and their fixes', 'Issue the possession letter'] },
  '/land': { title: 'Land bank', purpose: 'Land you own or plan to buy: parcels, documents, mutation status and payments.', can: ['See each parcel with area, price and status', 'Track documents and mutation', 'Record payments to land owners'] },
  '/marketplace-desk': { title: 'Marketplace desk', purpose: 'How your listings perform on the Explore marketplace: views, saves and inquiries.', can: ['See the best and weakest listings', 'Boost or feature a listing', 'Reply to marketplace inquiries'] },
  '/team-hub': { title: 'Team hub', purpose: 'Targets and leaderboard, field attendance and onboarding of new agents.', can: ['See each agent’s target and progress', 'Check who is in the field now', 'Track onboarding of new joiners'] },
  '/report-builder': { title: 'Report builder', purpose: 'Build your own report from any data, save it and have it sent by e-mail or WhatsApp on a schedule.', can: ['Pick data, columns and filters', 'Save a report and schedule it'] },
  '/users': { title: 'Users', purpose: 'The people in your business and what each may do.', can: ['Invite a team member by e-mail', 'Give them an access template (Manager, Agent, Accountant, Read-only …) or custom permissions', 'Suspend or remove a member'] },
  '/audit': { title: 'Audit log', purpose: 'A permanent record of who changed what and when.', can: ['Filter by person, record type and date', 'Open an entry to see the before and after values'] },
  '/notifications': { title: 'Notifications', purpose: 'Everything Stateown told you about: new inquiries, due follow-ups, approvals and announcements.', can: ['Open a notification to go to its record', 'Mark notifications read'] },
  '/settings': { title: 'Settings', purpose: 'Your profile and, for owners, the business settings.', can: ['Change your name, password and language (English / Urdu)', 'Owners: business profile, logo and branding, branches, pipeline stages, client categories, matching rules, integrations and billing'] },
  '/platform': { title: 'Control Center', purpose: 'The system provider’s console for running Stateown as a service (SaaS).', can: ['See platform health and usage', 'Create businesses (tenants) and start their 30-day trial', 'Change a tenant’s plan, licence, modules and renewal date', 'Set white-label branding and custom domain per tenant', 'Publish announcements and set minimum app versions', 'Review the platform audit log'] },
  '/platform/sites': { title: 'Websites & marketplaces', purpose: 'Every builder or agency you sell Stateown to gets its own complete website — Home, Properties, Projects, About, Team and Contact pages — with its logo, colours and domain, showing only its own listings or projects.', can: ['Open each customer’s website', 'Configure a website: type (builder or agency), source of listings/projects, name, tagline, logo, colours, headline, domain, phone and WhatsApp', 'Write the website content: About us text, office address, e-mail and opening hours (used on the About and Contact pages)', 'Choose what the site shows (listings, projects, agents) and whether “Powered by Stateown” appears', 'Publish the site (Live) or keep it as a draft; create a new website'] },
  '#sites-configure': { title: 'Configure a website', purpose: 'The website editor, with a live preview on the right.', can: ['Change branding and see the preview update immediately', 'Save, then press “Open full website” to check the real site'] },
};

/** The manuals: one per end user. */
export const MANUALS = [
  {
    key: 'owner', file: 'R2_Business_Owner_Builder_Manual.pdf', title: 'Business Owner & Builder Manual', user: 'owner@demo.stateown.com',
    who: 'The owner of the business — a builder/developer with projects, a real-estate agency, or both. Owners have full access.',
    summary: 'You set up the business, add your team and your sales agents, allocate project units to agents, follow sales and money, and decide what everyone else may do.',
    duties: ['Set up the business profile, branding, branches and pipeline', 'Add team members and give each the right access template', 'Add agents (own staff or independent estate agents) and allocate units to them', 'Follow sales, collections, construction and finance', 'Approve discounts, refunds and expenses'],
    access: [['Everything in the business', 'Yes'], ['Add users and change access', 'Yes'], ['Business settings, branding, billing', 'Yes'], ['Agents & unit allocation', 'Yes'], ['Control Center (other businesses)', 'No — system provider only']],
  },
  {
    key: 'family', file: 'R2_Family_Partner_Manual.pdf', title: 'Family Member & Partner Manual', user: 'family@demo.stateown.com',
    who: 'A family member or business partner who helps run the business (Standard member template).',
    summary: 'You keep the office running with the owner: you enter and update clients, properties and deals, follow collections and reports. Deleting records, changing business settings and managing users stay with the owner.',
    duties: ['Keep clients, properties, owners and documents up to date', 'Follow deals, collections and reports', 'Schedule follow-ups for the team'],
    access: [['See all clients, properties, deals and money', 'Yes'], ['Add and edit records', 'Yes'], ['Delete records', 'No'], ['Manage users and business settings', 'No'], ['Agents & unit allocation', 'No — owner or manager']],
  },
  {
    key: 'manager', file: 'R2_Office_Manager_Manual.pdf', title: 'Office Manager Manual', user: 'manager@demo.stateown.com',
    who: 'The manager who runs the office day to day (Manager template).',
    summary: 'You can do everything an agent can, plus delete records, manage everyone’s notes, allocate units to agents, see reports and the audit log. Adding users and changing business settings stay with the owner.',
    duties: ['Supervise follow-ups, deals and the team’s performance', 'Add agents and allocate project units to them', 'Keep the database clean', 'Prepare reports for the owner', 'Check the audit log when something looks wrong'],
    access: [['All clients, properties, deals and money', 'Yes'], ['Delete records', 'Yes'], ['Agents & unit allocation', 'Yes'], ['Audit log', 'Yes'], ['Invite users / business settings', 'No — owner only']],
  },
  {
    key: 'agent', file: 'R2_Estate_Agent_Manual.pdf', title: 'Estate Agent Manual', user: 'agent@demo.stateown.com',
    who: 'An estate agent or salesperson (Agent template). Your Stateown agent account is your own: you can sell units of several builders and your own listings.',
    summary: 'You work with buyers, tenants and owners every day: record inquiries, find matches, schedule visits, sell units builders allocate to you, and close deals.',
    duties: ['Record every inquiry as a client with clear requirements', 'Share matching properties and allocated units on WhatsApp', 'Schedule and complete follow-ups and visits', 'Request bookings for units allocated to you', 'Ask more builders for units to sell'],
    access: [['Clients, properties, owners, matches, follow-ups', 'Yes — add and edit'], ['Deals', 'Only deals you are on'], ['Builders I sell for', 'Yes'], ['Finance, commissions of others, reports', 'No'], ['Delete records, users, settings', 'No']],
  },
  {
    key: 'accounts', file: 'R2_Accountant_Manual.pdf', title: 'Accountant Manual', user: 'accounts@demo.stateown.com',
    who: 'The accountant (Accountant template).',
    summary: 'You look after the money: commission received, payouts, income and expenses with receipts, instalments, books and reports. You can see clients, properties and deals but not change them.',
    duties: ['Record income, expenses and commission with receipts', 'Follow instalments and rent collection', 'Run payout runs and keep the books', 'Download reports for management'],
    access: [['Income & expense, books, commissions', 'Yes — add and edit'], ['Reports and exports', 'Yes'], ['Clients, properties, deals', 'View only'], ['Users and settings', 'No']],
  },
  {
    key: 'viewer', file: 'R2_Read_Only_User_Manual.pdf', title: 'Read-only User Manual', user: 'viewer@demo.stateown.com',
    who: 'A read-only user, for example a receptionist, an investor or an auditor (Read-only viewer template).',
    summary: 'You can look everything up — clients, properties, deals, money and reports — but you cannot add, change, delete or export anything. Buttons for those actions are hidden for you.',
    duties: ['Look up clients and properties when asked', 'Check availability and prices', 'Read reports', 'Tell a colleague with edit access when something must change'],
    access: [['View clients, properties, deals, money, reports', 'Yes'], ['Add, change, delete', 'No'], ['Export', 'No']],
  },
  {
    key: 'platform', file: 'R2_Control_Center_Admin_Manual.pdf', title: 'Control Center Administrator Manual', user: 'platform@demo.stateown.com',
    who: 'Staff of the system provider (super-admin). You sell and run Stateown for many businesses.',
    summary: 'You create businesses and their trials, manage plans, licences and modules, set white-label branding, and configure each customer’s marketplace website (builder or agency) with their logo, colours and domain.',
    duties: ['Create tenants and start 30-day trials', 'Change plans, licences, modules and renewal dates', 'Configure white-label branding and websites for each customer', 'Publish announcements and app versions', 'Review the platform audit log'],
    access: [['Control Center', 'Yes'], ['Websites & marketplaces', 'Yes'], ['A tenant’s own data', 'Only the demo business you are a member of']],
  },
  { key: 'buyer', file: 'R2_Buyer_and_Client_Portal_Manual.pdf', title: 'Buyer, Explore Marketplace & Client Portal Manual', public: true, who: 'Buyers and tenants who search properties on the Explore marketplace or a builder’s/agency’s own website, and clients who follow their purchase in the client portal.', summary: 'Search properties and projects, contact the agency, save favourites, and after buying follow your payments, documents and handover in your private portal.' },
  { key: 'partner', file: 'R2_Channel_Partner_Portal_Manual.pdf', title: 'Channel Partner Portal Manual', public: true, who: 'Outside agencies and dealers that sell a builder’s project units.', summary: 'Open the private link the builder sent you to see the projects you may sell, available units and prices, hold units for clients and follow your bookings and commission.' },
  { key: 'propertyOwner', file: 'R2_Property_Owner_Portal_Manual.pdf', title: 'Property Owner Portal Manual', public: true, who: 'Landlords and sellers whose properties the agency lists or manages.', summary: 'Open the private link the agency sent you to see your listings, leases, rent collected, payouts, maintenance and documents.' },
];

/** Public screens for the portal / marketplace manuals: [capture key, title, purpose, can[]]. */
export const PUBLIC = {
  buyer: [
    ['Explore marketplace', [
      ['explore', 'Explore home', 'The Stateown property marketplace (light theme, white / blue / black): listings of verified agencies and builders across Pakistan.', ['Search by city, area, type and budget from the hero search', 'Browse by property type, featured listings, new projects and popular cities', 'Switch language to Urdu with the button in the header']],
      ['explore-search', 'Search results — for sale', 'All matching listings with filters.', ['Filter by purpose, city, type, price, size and bedrooms', 'Sort by newest or price', 'Tap the heart to save a listing']],
      ['explore-rent', 'Search results — for rent', 'Rental listings in a city.', ['Change city and filters', 'Open a listing for details']],
      ['explore-property', 'Property page', 'One listing with photo gallery, price, details, features, location and the agency.', ['Call or WhatsApp the agent', 'Send an inquiry — it reaches the agency’s inbox', 'Share or save the listing']],
      ['explore-projects', 'New projects', 'Projects of builders with prices, payment plans and progress.', ['Filter by city and status', 'Open a project to see unit types and the payment plan']],
      ['explore-project', 'Project page', 'One project: unit types, prices, payment plan, amenities and the builder.', ['Register interest or book a visit', 'Contact the builder']],
      ['explore-agencies', 'Agencies', 'Verified agencies on Stateown.', ['Search agencies by city', 'Open an agency to see its agents and listings']],
      ['explore-agency', 'Seller profile (agency page)', 'The agency’s profile on the marketplace: logo, verified badge, key figures (listings for sale and rent, projects, agents), about and services, all listings and projects, reviews, the agents and an inquiry form.', ['Call or WhatsApp the agency', 'Send an inquiry from the form on the right', 'Browse all the agency’s listings and projects', 'Open the agency’s own website (“Visit website”)']],
      ['explore-dealers', 'Dealers', 'Individual dealers and their listings.', ['Find a dealer in your area']],
      ['explore-signin', 'Sign in', 'Buyers sign in with their mobile number to save favourites and follow inquiries.', ['Sign in or create a buyer account']],
      ['explore-phone', 'On your phone', 'The marketplace works on any phone browser.', ['Use it like an app: search, save, call and WhatsApp']],
    ]],
    ['Builder and agency websites (white-label)', [
      ['site-agency', 'An agency’s own website — Home', 'When an agency buys Stateown it gets its own complete website with its logo, colours and domain (for example yousufestate.pk). It shows only that agency’s listings and projects. The home page has a search, featured properties, projects, About us, services, why choose us, the team, client testimonials and the areas the agency covers.', ['Search the agency’s listings by city, type and area', 'Open featured properties and projects', 'Read about the agency and its services', 'WhatsApp or call the agency from any page']],
      ['site-about', 'About page', 'The agency’s story, key figures, services, values and projects.', ['Read the agency’s background and services', 'Open a project', 'Contact the agency from the band at the bottom']],
      ['site-team', 'Team page', 'Every consultant of the agency with role and direct contact buttons.', ['Call or WhatsApp a consultant directly']],
      ['site-contact', 'Contact page', 'Phone, WhatsApp, e-mail, office address, opening hours and a message form.', ['Send a message saying what you want to buy, rent or sell, with budget and area', 'Call, WhatsApp or e-mail the agency']],
      ['site-builder', 'A builder’s own website — Home', 'A builder’s website shows only its own projects and the units you can book today, with the same About, Leadership and Contact pages.', ['Browse the builder’s projects and available units', 'Book a visit or contact the builder']],
      ['site-builder-about', 'Builder — About page', 'The builder’s story, offer (apartments, shops, installments) and projects.', ['Read what the builder offers', 'Open a project']],
      ['agency-project', 'Project page on the agency website', 'A project as shown on the agency website.', ['See prices and the payment plan', 'Register interest']],
    ]],
    ['Client portal (after you buy)', [
      ['client-portal', 'Your client portal', 'Your private page from the builder or agency. Open it from the link sent to you — no password needed.', ['See your unit, price and payment plan', 'See instalments paid and due, and download receipts', 'Download your documents and letters', 'Follow construction progress and handover']],
    ]],
  ],
  partner: [['Partner portal', [
    ['partner-portal', 'Channel partner portal', 'Your private page from the builder. Open it from the link sent to you.', ['See the projects you may sell and their available units and prices', 'Hold a unit for your client (holds expire after the set time)', 'Follow your holds, bookings and commission', 'Download brochures and price lists']],
  ]]],
  propertyOwner: [['Owner portal', [
    ['owner-portal', 'Property owner portal', 'Your private page from the agency. Open it from the link sent to you.', ['See your properties and their status', 'See leases, rent collected and your payouts', 'Follow maintenance requests', 'Download statements and documents']],
  ]]],
};

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
