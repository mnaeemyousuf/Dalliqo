// Chapters added in Rev. G (version 3.1): tasks, approvals, construction, portfolio, association, the
// workflow / branding / webhook / role settings, phone screenshots, and the Control Center manual for
// platform staff. A section is included only when the API lets that access level use it (role
// templates in shared/src/roles.ts); figures appear only when that role's screenshot was captured.
import { createRequire } from 'node:module';

const { ROLE_PRESETS, ALL_PERMISSIONS } = createRequire(import.meta.url)('../../shared/dist/index.js');
const PRESET = { owner: ALL_PERMISSIONS, manager: ROLE_PRESETS.MANAGER, agent: ROLE_PRESETS.AGENT, member: ROLE_PRESETS.MEMBER, accountant: ROLE_PRESETS.ACCOUNTANT, viewer: ROLE_PRESETS.VIEWER, platform: ALL_PERMISSIONS };

const p = (...xs) => xs.map((x) => `<p>${x}</p>`).join('');
const ul = (items) => `<ul>${items.filter(Boolean).map((i) => `<li>${i}</li>`).join('')}</ul>`;
const ol = (items) => `<ol class="steps">${items.filter(Boolean).map((i) => `<li>${i}</li>`).join('')}</ol>`;
const note = (t) => `<div class="callout note"><b>Note.</b> ${t}</div>`;
const tip = (t) => `<div class="callout tip"><b>Tip.</b> ${t}</div>`;
const warn = (t) => `<div class="callout warn"><b>Important.</b> ${t}</div>`;
const ui = (t) => `<span class="ui">${t}</span>`;
const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/** Support details printed in every manual (NaiqLabs is the system provider). */
export const SUPPORT = {
  company: 'NaiqLabs',
  email: 'connect@naiqlabs.com',
  phone: '+92 303 0361644',
};

export function supportTable() {
  return table(['Support item', 'Details'], [
    ['System provider', `<b>${SUPPORT.company}</b>`],
    ['Support e-mail', `<a href="mailto:${SUPPORT.email}">${SUPPORT.email}</a>`],
    ['Support phone / WhatsApp', SUPPORT.phone],
    ['Support hours', 'Monday to Saturday, 10:00 to 18:00 (Pakistan time)'],
    ['Urgent problems (system down, wrong data shown to a customer)', `Call or WhatsApp ${SUPPORT.phone} and also send an e-mail, so there is a written record`],
  ]);
}

/** Work and operations chapters for one manual. */
export function v31Chapters(m, fig, has) {
  const P = new Set(PRESET[m.key]);
  const can = (...x) => x.every((k) => P.has(k));
  const out = [];

  // ── Tasks and approvals ──
  const work = [];
  work.push({
    title: 'Tasks',
    html:
      p(`${ui('Tasks')} (in the menu under Overview) is the to-do list of the whole office: calls to make, documents to collect, cheques to deposit, site checks. Every task has a title, an optional description, a due date, a priority (${ui('Low')}, ${ui('Medium')}, ${ui('High')}, ${ui('Urgent')}), the person it is assigned to and, optionally, the client, property, deal, project, unit, lease, repair, holding, member or contractor it is about.`) +
      ol([
        `Click ${ui('New task')}.`,
        'Type what needs doing, pick the due date and the priority.',
        can('tasks:read_all') || can('members:read') ? 'Choose who it is for (yourself or a colleague).' : 'The task is assigned to you (only managers and owners can give tasks to others).',
        `Optional: set ${ui('Repeats')} (daily, weekly or monthly) for a job that comes back.`,
        `Click ${ui('Save')}. The person it is for gets a notification on the web and on the phone.`,
      ]) +
      p(`Tick the circle in front of a task to mark it done. A repeating task then creates its next one automatically. Overdue tasks are marked in red, and the person they are for is notified once when a task becomes overdue.`) +
      p(`The tabs show ${ui('Assigned to me')}, ${ui('Created by me')}${can('tasks:read_all') ? ` and ${ui('Everyone')} (the whole team’s tasks, because your access includes “see all tasks”)` : ''}. ${ui('Overdue only')} filters the late ones.`) +
      fig('g-tasks', 'Tasks of the team') +
      (can('tasks:read_all') ? tip(`${ui('Start an action plan')} creates a whole set of tasks at once from a template, for example everything that must happen after a unit is booked. Templates are kept in Settings → Workflow.`) : '') +
      note('Only the person who created a task or a manager can change who it is for or delete it.'),
  });
  work.push({
    title: 'Approvals',
    html:
      p(`${ui('Approvals')} replaces verbal “OK”s with a written decision. Discounts, refunds, payouts, bookings, change orders, expenses and contracts can be sent for approval. The business’s approval rules decide how many people must approve (one to three) depending on the type and the amount.`) +
      `<h4>Asking for an approval</h4>` +
      ol([
        `Click ${ui('Request approval')}.`,
        'Choose the type, write a short title, the amount (if there is one) and why it is needed.',
        'Send. The form shows how many approvals the rule requires; the approvers are notified.',
      ]) +
      fig('g-approval-request', 'Asking for an approval') +
      (can('approvals:decide')
        ? `<h4>Deciding</h4>` +
          p(`${ui('Waiting for me')} lists the requests you can decide. Read the details, then ${ui('Approve')} or ${ui('Reject')} with a short note. When the last required approval arrives the request becomes ${ui('Approved')} and the person who asked is notified; one rejection is enough to reject it.`) +
          warn('Nobody can approve a request they made themselves, and each person approves a request only once. Every decision is written to the audit log.')
        : p(`${ui('My requests')} shows what you asked for and how many approvals each request has. You are notified when it is approved or rejected. Deciding requests is for managers and owners.`)) +
      fig('g-approvals', 'The approvals queue') +
      note('A change order on a construction project is sent through the same approvals; when it is approved, the project budget and dates update by themselves.'),
  });
  out.push({ title: 'Tasks and approvals', sections: work });

  // ── Construction ──
  if (can('construction:read')) {
    out.push({
      title: 'Construction',
      sections: [
        {
          title: 'Site progress, daily reports and change orders',
          html:
            p(`${ui('Construction')} follows the building work of each project. Choose the project at the top right. The tiles show the last report, the average labour, safety incidents, change orders waiting and the cost and days of approved changes.`) +
            ul([
              `<b>Daily reports</b>: one per project per day — work done, labour count, weather, progress %, materials, issues and safety incidents, with photos. A report for a future date is refused.`,
              `<b>Change orders</b>: a change to the plan with its cost and time impact. It starts as a draft; ${ui('Submit')} sends it for approval; once approved it can be marked done.`,
              `<b>Contractors</b>: the firms working on site, with their trades and contact details.`,
            ]) +
            (can('construction:manage') ? p(`To add today’s report click ${ui('New daily report')}. Site staff usually send it from the phone, where they can add photos straight from the camera.`) : p('Your access lets you read the reports and change orders; site staff and project managers write them.')) +
            fig('g-construction', 'Construction: daily reports'),
        },
      ],
    });
  }

  // ── Portfolio ──
  if (can('portfolio:read')) {
    out.push({
      title: 'Portfolio',
      sections: [
        {
          title: 'Holdings, income, yield and return',
          html:
            p(`${ui('Portfolio')} is for properties the business (or its owner) holds as investments. For each holding record the purchase date and cost, extra capital costs, your ownership % and any partners’ shares, then add valuations over time and the income and expenses it brings.`) +
            p('The page works out, for your share: total invested, current value, net operating income (income minus expenses), cash yield and total return. The formulas are printed on the page so anyone can check them.') +
            (can('portfolio:manage') ? ol([`Click ${ui('Add holding')} and fill in the purchase details.`, 'Open the holding to add a valuation, or an income or expense entry (for example monthly rent, maintenance).']) : '') +
            fig('g-portfolio', 'The portfolio') +
            note('Partners’ shares and your share together cannot be more than 100%. Figures are estimates from the values you enter, not financial advice.'),
        },
      ],
    });
  }

  // ── Association ──
  if (can('association:read')) {
    out.push({
      title: 'Association management',
      sections: [
        {
          title: 'Members, dues, events and complaints',
          html:
            p(`${ui('Association')} is for estate-agent associations and similar bodies. Members move through ${ui('Applied')} → ${ui('Active')} → ${ui('Lapsed')} (dues not renewed), and can be ${ui('Suspended')} or ${ui('Rejected')}.`) +
            ul([
              `<b>Activate</b> an application to give the member a membership number (with your prefix, e.g. KEAA-00001) and create this year’s dues from their category’s annual fee.`,
              `<b>Renew</b> extends a membership by a year and creates the new dues; <b>Mark paid</b> records a payment with its receipt number.`,
              `<b>Events</b>: meetings and expos with registrations and check-in. <b>Committees</b> list who holds which post. <b>Complaints</b> are numbered and move from Open to Under review to Resolved or Dismissed.`,
              `<b>Settings</b>: member categories and their annual fees, the membership-number prefix, and whether the public can apply on your website.`,
            ]) +
            fig('g-association', 'Association members') +
            note('The public member directory on your website shows only active members who agreed to be listed, and never their phone numbers.'),
        },
      ],
    });
  }

  // ── Owner settings ──
  if (has('g-workflow') || has('g-branding') || has('g-webhooks') || has('g-roles')) {
    const s = [];
    if (has('g-workflow')) s.push({ title: 'Workflow: approval rules and action plans', html: p(`${ui('Settings → Workflow')} has the ${ui('approval rules')}: for each type (and optionally from a minimum amount) how many different people must approve. When no rule matches, one approval is needed (from anyone allowed to decide approvals). Below it, ${ui('Action plans')} are task templates: a list of steps with “days after start” and a priority, which anyone with access can start for a client, unit or project.`) + fig('g-workflow', 'Approval rules and action plans') });
    if (has('g-branding')) s.push({ title: 'Branding and your own domain', html: p(`On white-label plans ${ui('Settings → Branding')} sets your app name, logo, main and accent colours, the sign-in page title and text, and your support contacts, and can hide “Powered by Stateown”. They apply after sign-in on the web and in the phone app, and on your customer portal and website.`) + p('Your own address (for example crm.yourcompany.pk) is connected by your system provider; this page shows it with a “Verified” mark once its DNS is correct.') + fig('g-branding', 'Branding settings') });
    if (has('g-webhooks')) s.push({ title: 'Webhooks (connecting other software)', html: p(`${ui('Settings → Security → Webhooks')} sends an automatic message to another system (accounts software, ERP, marketing tool) when something happens, e.g. a deal is won, a payment received or an approval decided. Add the other system’s https address and choose the events.`) + ul(['The signing secret is shown only once: give it to whoever runs the other system so it can check each message is really from you.', 'Failed deliveries are retried automatically (after 1, 5, 30, 120 and 720 minutes); the list shows each attempt.', 'Only public https addresses are accepted.']) + fig('g-webhooks', 'Webhooks') });
    if (has('g-roles')) s.push({ title: 'Custom roles', html: p(`Below the user list, ${ui('Roles')} lets you save a set of permissions under a name (for example “Project sales officer” or “Site engineer”) and give it to several members at once. Editing a role updates everyone who has it.`) + note('A role can only contain permissions for modules in your plan, and a manager cannot create a role stronger than their own access.') + fig('g-roles', 'Custom roles') });
    out.push({ title: 'More settings', sections: s });
  }
  return out;
}

/** Phone screenshots and the newer phone screens, for the mobile chapter. */
export function mobileV31(m, fig) {
  const P = new Set(PRESET[m.key]);
  const can = (...x) => x.every((k) => P.has(k));
  return (
    p('The screenshots in this section are the real app screens, drawn by the app itself from demo data (Yousuf Estate & Builders). Menus show only what your access and your business’s plan allow.') +
    `<div class="phones">${fig('mobile/m-signin', 'Phone: sign in')}${fig('mobile/m-myday', 'Phone: My Day')}</div>` +
    p(`${ui('More')} lists every area your access allows, including ${ui('Tasks')} and ${ui('Approvals')}${can('construction:read') ? `, ${ui('Construction')}` : ''}${can('portfolio:read') ? `, ${ui('Portfolio')}` : ''}${can('association:read') ? ` and ${ui('Association')}` : ''}. These newer screens need internet.`) +
    `<div class="phones">${fig('mobile/m-more', 'Phone: the More menu')}${fig('mobile/m-tasks', 'Phone: tasks')}</div>` +
    p(`On ${ui('Approvals')}${can('approvals:decide') ? ' approve or reject with a note, ' : ' '}see what you asked for and its progress.`) +
    `<div class="phones">${fig('mobile/m-approvals', 'Phone: approvals')}${can('construction:read') ? fig('mobile/m-construction', 'Phone: construction daily reports') : ''}</div>` +
    (can('construction:read') ? p(`Site staff add the day’s report with the + button and attach photos with ${ui('Camera')} or ${ui('Gallery')}; photos are made smaller on the phone before upload. Change orders are on the second tab.`) + `<div class="phones">${fig('mobile/m-change-orders', 'Phone: change orders')}${can('portfolio:read') ? fig('mobile/m-portfolio', 'Phone: portfolio') : ''}</div>` : can('portfolio:read') ? `<div class="phones">${fig('mobile/m-portfolio', 'Phone: portfolio')}</div>` : '') +
    (can('association:read') ? `<div class="phones">${fig('mobile/m-association', 'Phone: association members')}</div>` : '') +
    p(`Buyers, tenants and owners do not need a staff account: on the sign-in screen they tap ${ui('I am a customer')} and open the private link the agency sent them.`) +
    `<div class="phones">${fig('mobile/m-portal-entry', 'Phone: customer portal entry')}</div>`
  );
}

// ───────────── Control Center manual (Stateown / NaiqLabs platform staff) ─────────────

export function platformChapters(m, fig) {
  const out = [];
  out.push({
    title: 'Introduction',
    sections: [
      {
        title: 'What the Control Center is',
        html:
          p(`The ${ui('Control Center')} is where the system provider (NaiqLabs) runs Stateown as a service for many businesses (“tenants”). It is never shown to customers. Each tenant’s data stays separate; staff see tenants’ plans, usage and settings, not their clients or properties.`) +
          p(`Open it from the menu entry ${ui('Control Center')} or at /platform. Only accounts listed as platform staff can open it; everyone else sees “Only Stateown platform administrators can open this page.”`) +
          table(['Staff role', 'Can do'], [
            ['Super admin', 'Everything, including staff and platform settings'],
            ['Operations', 'Tenants, licences, tenant users, feature flags, announcements, system health'],
            ['Billing', 'Plans, subscriptions, renewals and payments'],
            ['Support', 'View tenants, help tenant users (for example a password reset), system health'],
            ['Viewer', 'Read only'],
          ]),
      },
    ],
  });
  out.push({
    title: 'Running the platform',
    sections: [
      { title: 'Overview', html: p('Tenants by status, new and active tenants, users, estimated monthly revenue, renewals due in the next 14 days, the busiest tenants and the health of the server (database, response times, errors, memory).') + fig('cc-overview', 'Control Center overview') },
      {
        title: 'Tenants and free trials',
        html:
          p(`${ui('Tenants')} lists every business with its plan, status, users and renewal date. ${ui('New tenant')} creates a business and its owner account (an invitation e-mail is sent), on a trial or paid plan.`) +
          ol([`Click ${ui('New tenant')}.`, 'Enter the business name, its web address (sub-domain), the owner’s name, e-mail and mobile.', `Choose the plan and status ${ui('Trial')}; trial days default to the plan’s trial length (30 days).`, 'Save. The owner receives an e-mail to set a password.']) +
          fig('cc-tenants', 'Tenants') +
          p(`Open a tenant to see its subscription, licence (modules and limits), branding, feature flags, users and activity. From there you can change the plan, extend or end a trial, set the paid-until date, suspend or reactivate the business, reset a user’s password, connect its own domain, and set custom limits for its licence.`) +
          fig('cc-tenant', 'One tenant') +
          note('New self-service sign-ups get the trial set in Settings → “Trial days for new sign-ups” (30 days). When a trial ends without a paid plan the business becomes Expired: its users can still sign in, see and export all their data, but cannot add or change anything until you set a plan. Owners are reminded 7, 3 and 1 days before the trial ends. (Paid plans get grace days after their renewal date; trials do not.)'),
      },
      { title: 'Plans and licences', html: p('Each plan lists its modules, limits (users, branches, storage, records, API calls and AI requests), monthly and annual price, trial and grace days, and whether it is public and white-label. Edits apply to tenants on that plan; a tenant can also have its own custom limits.') + fig('cc-plans', 'Plans') },
      { title: 'Feature flags', html: p('Switch a feature on for everyone, for some plans or for named tenants, to roll it out gradually. The apps read flags at sign-in, so a change shows on the next refresh.') + fig('cc-flags', 'Feature flags') },
      { title: 'Announcements', html: p('A message shown as a banner inside tenants’ web and phone apps (maintenance windows, new features, payment reminders): choose the audience, style and start and end time.') + fig('cc-announcements', 'Announcements') },
      { title: 'Platform settings', html: p('Whether new businesses can sign up, the plan and trial days for sign-ups, support contacts, and the mobile app versions: the minimum build (older phones must update) and the latest build (phones are offered the update), with the download link and release notes.') + fig('cc-settings', 'Platform settings') },
      { title: 'Staff and audit log', html: p('Invite staff and give each a role. Every staff action (plan changes, suspensions, user changes, settings) is in the platform audit log with who, what and when.') + fig('cc-staff', 'Staff') + fig('cc-audit', 'Platform audit log') },
    ],
  });
  out.push({ title: 'Support and escalation', sections: [{ title: 'Contacts', html: supportTable() }] });
  return out;
}
