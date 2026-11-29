import { Router, type Request, type Response } from 'express';
import { PERMISSIONS as P } from '@recrm/shared';
import { authOf } from '../middleware/authenticate';
import { requirePermission as can } from '../middleware/authorize';
import { inquiryLimiter } from '../middleware/rateLimiters';
import { validate } from '../middleware/validate';
import { buyerToolsService } from '../services/buyerToolsService';
import { maintenanceService } from '../services/maintenanceService';
import { partnerService } from '../services/partnerService';
import { portalService } from '../services/portalService';
import { projectService } from '../services/projectService';
import { asyncHandler as h, pageMeta, sendSuccess } from '../utils/http';
import { idParams } from '../validators/common';
import * as s from '../validators/projects.schemas';

type Paged = { page: number; limit: number };
const q = <T>(req: Request) => req.query as unknown as T & Paged;
const paged = <T>(res: Response, page: number, limit: number, r: { items: T[]; total: number }) => sendSuccess(res, r.items, { meta: pageMeta(page, limit, r.total) });
const meta = (req: Request) => ({ ip: req.ip, userAgent: req.get('user-agent') });
const id = validate({ params: idParams });
const sub = validate({ params: s.subIdParams });

/** Signed-in routes: developer projects, units, channel partners and maintenance. */
export const projectRoutes = Router();
const r = projectRoutes;

// ── Projects ──
r.get('/projects', can(P.PROJECTS_READ), validate({ query: s.projectListQuery }), h(async (req, res) => {
  const x = q<Record<string, string>>(req);
  paged(res, x.page, x.limit, await projectService.list(authOf(req), x));
}));
r.post('/projects', can(P.PROJECTS_MANAGE), validate({ body: s.projectCreateSchema }), h(async (req, res) => sendSuccess(res, await projectService.create(authOf(req), req.body, meta(req)), { status: 201, message: 'Project created' })));
r.get('/projects/:id', can(P.PROJECTS_READ), id, h(async (req, res) => sendSuccess(res, await projectService.get(authOf(req), req.params.id))));
r.patch('/projects/:id', can(P.PROJECTS_MANAGE), validate({ params: idParams, body: s.projectUpdateSchema }), h(async (req, res) => sendSuccess(res, await projectService.update(authOf(req), req.params.id, req.body, meta(req)))));
r.delete('/projects/:id', can(P.PROJECTS_MANAGE), id, h(async (req, res) => sendSuccess(res, await projectService.remove(authOf(req), req.params.id, meta(req)))));
r.put('/projects/:id/price-list', can(P.PROJECTS_MANAGE), validate({ params: idParams, body: s.priceListSchema }), h(async (req, res) => sendSuccess(res, await projectService.setPriceList(authOf(req), req.params.id, req.body), { message: 'Price list saved' })));
r.post('/projects/:id/approvals', can(P.PROJECTS_MANAGE), validate({ params: idParams, body: s.approvalSchema }), h(async (req, res) => sendSuccess(res, await projectService.upsertApproval(authOf(req), req.params.id, req.body))));
r.delete('/projects/:id/approvals/:subId', can(P.PROJECTS_MANAGE), sub, h(async (req, res) => sendSuccess(res, await projectService.removeApproval(authOf(req), req.params.id, req.params.subId))));
r.post('/projects/:id/milestones', can(P.PROJECTS_MANAGE), validate({ params: idParams, body: s.milestoneSchema }), h(async (req, res) => sendSuccess(res, await projectService.upsertMilestone(authOf(req), req.params.id, req.body))));
r.delete('/projects/:id/milestones/:subId', can(P.PROJECTS_MANAGE), sub, h(async (req, res) => sendSuccess(res, await projectService.removeMilestone(authOf(req), req.params.id, req.params.subId))));
r.post('/projects/:id/milestones/:subId/progress', can(P.PROJECTS_MANAGE), validate({ params: s.subIdParams, body: s.progressSchema }), h(async (req, res) => sendSuccess(res, await projectService.addProgress(authOf(req), req.params.id, req.params.subId, req.body), { message: 'Progress posted' })));
r.get('/projects/:id/report', can(P.PROJECTS_READ), id, h(async (req, res) => sendSuccess(res, await projectService.report(authOf(req), req.params.id))));
r.get('/projects/:id/files', can(P.PROJECTS_READ), validate({ params: idParams, query: s.fileLookupQuery }), h(async (req, res) => sendSuccess(res, await projectService.fileHistory(authOf(req), req.params.id, String(req.query.fileNo)))));

// ── Units ──
r.get('/projects/:id/units', can(P.PROJECTS_READ), validate({ params: idParams, query: s.unitListQuery }), h(async (req, res) => {
  const x = q<Record<string, string>>(req);
  paged(res, x.page, x.limit, await projectService.listUnits(authOf(req), req.params.id, x));
}));
r.post('/projects/:id/units', can(P.PROJECTS_MANAGE), validate({ params: idParams, body: s.unitCreateSchema }), h(async (req, res) => sendSuccess(res, await projectService.createUnit(authOf(req), req.params.id, req.body), { status: 201 })));
r.post('/projects/:id/units/generate', can(P.PROJECTS_MANAGE), validate({ params: idParams, body: s.unitGenerateSchema }), h(async (req, res) => sendSuccess(res, await projectService.generateUnits(authOf(req), req.params.id, req.body), { status: 201 })));
r.get('/units/:id', can(P.PROJECTS_READ), id, h(async (req, res) => sendSuccess(res, await projectService.getUnit(authOf(req), req.params.id))));
r.patch('/units/:id', can(P.PROJECTS_MANAGE), validate({ params: idParams, body: s.unitUpdateSchema }), h(async (req, res) => sendSuccess(res, await projectService.updateUnit(authOf(req), req.params.id, req.body))));
r.delete('/units/:id', can(P.PROJECTS_MANAGE), id, h(async (req, res) => sendSuccess(res, await projectService.removeUnit(authOf(req), req.params.id))));
r.post('/units/:id/hold', can(P.UNITS_BOOK), validate({ params: idParams, body: s.holdSchema }), h(async (req, res) => sendSuccess(res, await projectService.hold(authOf(req), req.params.id, req.body), { message: 'Unit held' })));
r.post('/units/:id/release', can(P.UNITS_BOOK), validate({ params: idParams, body: s.releaseSchema }), h(async (req, res) => sendSuccess(res, await projectService.release(authOf(req), req.params.id, req.body.note))));
r.post('/units/:id/book', can(P.UNITS_BOOK), validate({ params: idParams, body: s.bookSchema }), h(async (req, res) => sendSuccess(res, await projectService.book(authOf(req), req.params.id, req.body, meta(req)), { message: 'Unit booked' })));
r.post('/units/:id/cancel', can(P.PROJECTS_MANAGE), validate({ params: idParams, body: s.cancelBookingSchema }), h(async (req, res) => sendSuccess(res, await projectService.cancelBooking(authOf(req), req.params.id, req.body.reason, meta(req)))));
r.post('/units/:id/allot', can(P.UNITS_BOOK), validate({ params: idParams, body: s.allotSchema }), h(async (req, res) => sendSuccess(res, await projectService.allot(authOf(req), req.params.id, req.body))));
r.post('/units/:id/possession', can(P.UNITS_BOOK), validate({ params: idParams, body: s.handOverSchema }), h(async (req, res) => sendSuccess(res, await projectService.handOver(authOf(req), req.params.id, req.body))));
r.post('/units/:id/transfers', can(P.UNITS_BOOK), validate({ params: idParams, body: s.transferRequestSchema }), h(async (req, res) => sendSuccess(res, await projectService.requestTransfer(authOf(req), req.params.id, req.body), { status: 201 })));
r.patch('/units/:id/transfers/:subId', can(P.UNITS_BOOK), validate({ params: s.subIdParams, body: s.transferUpdateSchema }), h(async (req, res) => sendSuccess(res, await projectService.updateTransfer(authOf(req), req.params.id, req.params.subId, req.body))));
r.post('/units/:id/transfers/:subId/complete', can(P.PROJECTS_MANAGE), validate({ params: s.subIdParams, body: s.transferCompleteSchema }), h(async (req, res) => sendSuccess(res, await projectService.completeTransfer(authOf(req), req.params.id, req.params.subId, req.body, meta(req)), { message: 'Transfer completed' })));
r.post('/units/:id/payout/approve', can(P.PARTNERS_MANAGE), id, h(async (req, res) => sendSuccess(res, await projectService.approvePayout(authOf(req), req.params.id))));
r.post('/units/:id/payout/pay', can(P.PARTNERS_MANAGE), can(P.FINANCE_CREATE), validate({ params: idParams, body: s.payoutPaySchema }), h(async (req, res) => sendSuccess(res, await projectService.payPayout(authOf(req), req.params.id, req.body, meta(req)), { message: 'Commission paid' })));

// ── Channel partners ──
r.get('/partners', can(P.PARTNERS_MANAGE), validate({ query: s.partnerListQuery }), h(async (req, res) => {
  const x = q<Record<string, string>>(req);
  paged(res, x.page, x.limit, await partnerService.list(authOf(req), x));
}));
r.post('/partners', can(P.PARTNERS_MANAGE), validate({ body: s.partnerCreateSchema }), h(async (req, res) => sendSuccess(res, await partnerService.create(authOf(req), req.body), { status: 201, message: 'Partner added' })));
r.get('/partners/:id', can(P.PARTNERS_MANAGE), id, h(async (req, res) => sendSuccess(res, await partnerService.get(authOf(req), req.params.id))));
r.patch('/partners/:id', can(P.PARTNERS_MANAGE), validate({ params: idParams, body: s.partnerUpdateSchema }), h(async (req, res) => sendSuccess(res, await partnerService.update(authOf(req), req.params.id, req.body))));
r.delete('/partners/:id', can(P.PARTNERS_MANAGE), id, h(async (req, res) => sendSuccess(res, await partnerService.remove(authOf(req), req.params.id))));
r.post('/partners/:id/leads', can(P.PARTNERS_MANAGE), validate({ params: idParams, body: s.leadRegisterSchema }), h(async (req, res) => sendSuccess(res, await partnerService.registerLead(authOf(req), req.params.id, req.body), { status: 201 })));
r.patch('/partner-leads/:id', can(P.PARTNERS_MANAGE), validate({ params: idParams, body: s.leadUpdateSchema }), h(async (req, res) => sendSuccess(res, await partnerService.updateLead(authOf(req), req.params.id, req.body))));
r.post('/partners/:id/portal', can(P.PARTNERS_MANAGE), id, h(async (req, res) => sendSuccess(res, await partnerService.createPortal(authOf(req), req.params.id), { status: 201 })));
r.delete('/partners/:id/portal', can(P.PARTNERS_MANAGE), id, h(async (req, res) => sendSuccess(res, await partnerService.revokePortal(authOf(req), req.params.id))));

// ── Maintenance ──
r.get('/maintenance', can(P.MAINTENANCE_READ), validate({ query: s.ticketListQuery }), h(async (req, res) => {
  const x = q<Record<string, string>>(req);
  paged(res, x.page, x.limit, await maintenanceService.list(authOf(req), x as never));
}));
r.get('/maintenance/summary', can(P.MAINTENANCE_READ), h(async (req, res) => sendSuccess(res, await maintenanceService.summary(authOf(req)))));
r.post('/maintenance', can(P.MAINTENANCE_MANAGE), validate({ body: s.ticketCreateSchema }), h(async (req, res) => sendSuccess(res, await maintenanceService.create(authOf(req), req.body, meta(req)), { status: 201, message: 'Ticket created' })));
r.get('/maintenance/:id', can(P.MAINTENANCE_READ), id, h(async (req, res) => sendSuccess(res, await maintenanceService.get(authOf(req), req.params.id))));
r.patch('/maintenance/:id', can(P.MAINTENANCE_MANAGE), validate({ params: idParams, body: s.ticketUpdateSchema }), h(async (req, res) => sendSuccess(res, await maintenanceService.update(authOf(req), req.params.id, req.body))));
r.post('/maintenance/:id/comments', can(P.MAINTENANCE_MANAGE), validate({ params: idParams, body: s.ticketCommentSchema }), h(async (req, res) => sendSuccess(res, await maintenanceService.comment(authOf(req), req.params.id, req.body))));
r.post('/maintenance/:id/close', can(P.MAINTENANCE_MANAGE), validate({ params: idParams, body: s.ticketCloseSchema }), h(async (req, res) => sendSuccess(res, await maintenanceService.close(authOf(req), req.params.id, req.body, meta(req)), { message: 'Job closed' })));
r.get('/vendors', can(P.MAINTENANCE_READ), validate({ query: s.vendorListQuery }), h(async (req, res) => {
  const x = q<Record<string, string>>(req);
  paged(res, x.page, x.limit, await maintenanceService.listVendors(authOf(req), x as never));
}));
r.post('/vendors', can(P.MAINTENANCE_MANAGE), validate({ body: s.vendorCreateSchema }), h(async (req, res) => sendSuccess(res, await maintenanceService.createVendor(authOf(req), req.body), { status: 201, message: 'Vendor added' })));
r.patch('/vendors/:id', can(P.MAINTENANCE_MANAGE), validate({ params: idParams, body: s.vendorUpdateSchema }), h(async (req, res) => sendSuccess(res, await maintenanceService.updateVendor(authOf(req), req.params.id, req.body))));
r.delete('/vendors/:id', can(P.MAINTENANCE_MANAGE), id, h(async (req, res) => sendSuccess(res, await maintenanceService.removeVendor(authOf(req), req.params.id))));

/** Public routes (no sign-in): project pages, visit booking and alerts, partner portal, portal repairs. */
export const projectPublicRoutes = Router();
const pr = projectPublicRoutes;

pr.get('/sites/:slug/projects', validate({ params: s.slugParams }), h(async (req, res) => sendSuccess(res, await buyerToolsService.projects(req.params.slug))));
pr.get('/sites/:slug/projects/:projectSlug', validate({ params: s.projectSlugParams }), h(async (req, res) => sendSuccess(res, await buyerToolsService.project(req.params.slug, req.params.projectSlug))));
pr.post('/sites/:slug/requests', inquiryLimiter, validate({ params: s.slugParams, body: s.publicRequestSchema }), h(async (req, res) => sendSuccess(res, await buyerToolsService.request(req.params.slug, req.body, req.ip), { status: 201, message: 'Thank you — we will contact you shortly' })));
pr.get('/alerts/off/:token', validate({ params: s.tokenParams }), h(async (req, res) => {
  await buyerToolsService.unsubscribe(req.params.token);
  res.type('text/plain').send('You will not receive listing alerts any more.');
}));
pr.get('/partner/:token', validate({ params: s.tokenParams }), h(async (req, res) => sendSuccess(res, await partnerService.portal(req.params.token))));
pr.post('/partner/:token/leads', inquiryLimiter, validate({ params: s.tokenParams, body: s.partnerPortalLeadSchema }), h(async (req, res) => sendSuccess(res, await partnerService.portalRegister(req.params.token, req.body), { status: 201, message: 'Buyer registered' })));
pr.post('/portal/:token/maintenance', inquiryLimiter, validate({ params: s.tokenParams, body: s.portalMaintenanceSchema }), h(async (req, res) => sendSuccess(res, await portalService.reportMaintenance(req.params.token, req.body), { status: 201, message: 'Request received — we will be in touch' })));
