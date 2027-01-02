import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { useSites } from '@/sites/site';
import { isPreview } from '@/preview/config';
import { Toaster } from '@/components/Toaster';
import { PageLoader } from '@/components/ui';
import { AppLayout } from '@/layout/AppLayout';
import { ChangeTemporaryPasswordPage, ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from '@/pages/AuthPages';
import { connectRealtime } from '@/realtime/socket';
import { useAuth } from '@/store/auth';
import { ApiError } from '@/api/client';
import { PERMISSIONS, type Module, type Permission } from '@recrm/shared';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/ui';

// Each area is its own chunk, loaded on first visit.
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const admin = () => import('@/pages/AdminPages');
const clients = () => import('@/pages/ClientPages');
const dash = () => import('@/pages/DashboardPages');
const props = () => import('@/pages/PropertyPages');
const work = () => import('@/pages/WorkPages');
const deals = () => import('@/pages/DealPages');
const finance = () => import('@/pages/FinancePages');
const agreements = () => import('@/pages/AgreementPages');
const explore = () => import('./marketplace/MarketplacePages');
const suite = () => import('./suite/SuitePages');
const SalesDeskPage = page(suite, 'SalesDeskPage');
const HandoverPage = page(suite, 'HandoverPage');
const ProcurementPage = page(suite, 'ProcurementPage');
const LandBankPage = page(suite, 'LandBankPage');
const BooksPage = page(suite, 'BooksPage');
const CommissionsPage = page(suite, 'CommissionsPage');
const CalendarPage = page(suite, 'CalendarPage');
const InboxPage = page(suite, 'InboxPage');
const MarketplaceDeskPage = page(suite, 'MarketplaceDeskPage');
const networkPages = () => import('./network/NetworkPages');
const AgentNetworkPage = page(networkPages, 'AgentNetworkPage');
const MyBuildersPage = page(networkPages, 'MyBuildersPage');
const SitesPage = page(() => import('./sites/SitesPages'), 'SitesPage');
const ReportBuilderPage = page(suite, 'ReportBuilderPage');
const TeamHubPage = page(suite, 'TeamHubPage');
const ExploreHomePage = page(explore, 'ExploreHomePage');
const ExploreSearchPage = page(explore, 'ExploreSearchPage');
const ExplorePropertyPage = page(explore, 'ExplorePropertyPage');
const ExploreProjectsPage = page(explore, 'ExploreProjectsPage');
const ExploreProjectPage = page(explore, 'ExploreProjectPage');
const ExploreAgenciesPage = page(explore, 'ExploreAgenciesPage');
const ExploreAgencyPage = page(explore, 'ExploreAgencyPage');
const ExploreDealersPage = page(explore, 'ExploreDealersPage');
const ExploreSignInPage = page(explore, 'ExploreSignInPage');
const ExploreAccountPage = page(explore, 'ExploreAccountPage');
const SiteAboutPage = page(explore, 'SiteAboutPage');
const SiteTeamPage = page(explore, 'SiteTeamPage');
const SiteContactPage = page(explore, 'SiteContactPage');
const DashboardPage = page(dash, 'DashboardPage');
const MyDayPage = page(dash, 'MyDayPage');
const ClientsPage = page(clients, 'ClientsPage');
const ClientDetailPage = page(clients, 'ClientDetailPage');
const PropertiesPage = page(props, 'PropertiesPage');
const PropertyDetailPage = page(props, 'PropertyDetailPage');
const DealsPage = page(deals, 'DealsPage');
const DealDetailPage = page(deals, 'DealDetailPage');
const FinancePage = page(finance, 'FinancePage');
const AgreementsPage = page(agreements, 'AgreementsPage');
const AgreementDetailPage = page(agreements, 'AgreementDetailPage');
const OwnersPage = page(work, 'OwnersPage');
const OwnerDetailPage = page(work, 'OwnerDetailPage');
const MatchesPage = page(work, 'MatchesPage');
const FollowUpsPage = page(work, 'FollowUpsPage');
const DocumentsPage = page(work, 'DocumentsPage');
const ReportsPage = page(work, 'ReportsPage');
const UsersPage = page(admin, 'UsersPage');
const NotificationsPage = page(admin, 'NotificationsPage');
const AuditPage = page(admin, 'AuditPage');
const SettingsPage = page(admin, 'SettingsPage');
const ControlCenterPage = page(() => import('@/pages/PlatformPages'), 'ControlCenterPage');
const ops = () => import('@/pages/OperationsPages');
const TasksPage = page(ops, 'TasksPage');
const ApprovalsPage = page(ops, 'ApprovalsPage');
const ConstructionPage = page(ops, 'ConstructionPage');
const PortfolioPage = page(ops, 'PortfolioPage');
const AssociationPage = page(ops, 'AssociationPage');
const TenantDetailPage = page(() => import('@/pages/PlatformPages'), 'TenantDetailPage');
const VerificationsPage = page(() => import('@/pages/Phase4Pages'), 'VerificationsPage');
const rentals = () => import('@/pages/RentalPages');
const installments = () => import('@/pages/InstallmentPages');
const marketing = () => import('@/pages/MarketingPages');
const AssistantPage = page(() => import('@/pages/AiPages'), 'AssistantPage');
const MarketingPage = page(marketing, 'MarketingPage');
const publicPages = () => import('@/pages/PublicPages');
const PublicSitePage = page(publicPages, 'PublicSitePage');
const PublicListingPage = page(publicPages, 'PublicListingPage');
const PortalPage = page(publicPages, 'PortalPage');
const PublicAgentPage = page(publicPages, 'PublicAgentPage');
const InstallmentsPage = page(installments, 'InstallmentsPage');
const InstallmentDetailPage = page(installments, 'InstallmentDetailPage');
const RentalsPage = page(rentals, 'RentalsPage');
const projects = () => import('@/pages/ProjectPages');
const ProjectsPage = page(projects, 'ProjectsPage');
const ProjectDetailPage = page(projects, 'ProjectDetailPage');
const partners = () => import('@/pages/PartnerPages');
const PartnersPage = page(partners, 'PartnersPage');
const PartnerDetailPage = page(partners, 'PartnerDetailPage');
const MaintenancePage = page(() => import('@/pages/MaintenancePages'), 'MaintenancePage');
const stakeholderPublic = () => import('@/pages/StakeholderPublic');
const PublicProjectPage = page(stakeholderPublic, 'PublicProjectPage');
const PartnerPortalPage = page(stakeholderPublic, 'PartnerPortalPage');
const LeaseDetailPage = page(rentals, 'LeaseDetailPage');

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      refetchOnWindowFocus: true,
      // Don't retry permission or validation errors.
      retry: (count, err) => !(err instanceof ApiError && err.status && err.status < 500) && count < 2,
    },
  },
});

function Realtime() {
  const qc = useQueryClient();
  const status = useAuth((s) => s.status);
  useEffect(() => (status === 'authenticated' && !import.meta.env.VITE_PREVIEW_RELEASE ? connectRealtime(qc) : undefined), [status, qc]);
  return null;
}

function Protected({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  if (status === 'loading') return <PageLoader />;
  if (status === 'anonymous') return <Navigate to="/login" replace />;
  if (user?.mustChangePassword) return <ChangeTemporaryPasswordPage />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status);
  if (status === 'loading') return <PageLoader />;
  return status === 'authenticated' ? <Navigate to="/" replace /> : <>{children}</>;
}


const NO_PERMISSIONS: readonly Permission[] = [];
/** Same rule as the sidebar: a page opened by URL needs its permission and its plan module. */
export function Guard({ perm, module, children }: { perm?: Permission; module?: Module; children: ReactNode }) {
  const { t } = useTranslation();
  const permissions = useAuth((s) => s.membership?.permissions ?? NO_PERMISSIONS);
  const entitlements = useAuth((s) => s.entitlements);
  const allowed = (!perm || permissions.includes(perm)) && (!module || !entitlements || entitlements.modules.includes(module));
  return allowed ? <>{children}</> : <EmptyState title={t('common.noAccessTitle')} hint={t('common.noAccessHint')} />;
}

/** Control Center pages: platform staff only (business members get the no-access panel). */
function PlatformOnly({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const platformAdmin = useAuth((s) => s.platformAdmin);
  return platformAdmin ? <>{children}</> : <EmptyState title={t('common.noAccessTitle')} hint={t('common.noAccessHint')} />;
}

/** Preview: an agency that has a white-label website opens the full site instead of the classic page. */
function SellerSite() {
  const { slug } = useParams();
  const sites = useSites();
  return isPreview && sites.some((x) => x.slug === slug) ? <Navigate to={`/explore?site=${slug}`} replace /> : <PublicSitePage />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><RegisterPage /></PublicOnly>} />
      <Route path="/forgot-password" element={<PublicOnly><ForgotPasswordPage /></PublicOnly>} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      {/* Public: agency websites and client / owner portals (no sign-in). */}
      <Route path="/w/:slug" element={<SellerSite />} />
      <Route path="/w/:slug/p/:id" element={<PublicListingPage />} />
      <Route path="/w/:slug/a/:id" element={<PublicAgentPage />} />
      <Route path="/portal/:token" element={<PortalPage />} />
      <Route path="/w/:slug/projects/:projectSlug" element={<PublicProjectPage />} />
      <Route path="/partner/:token" element={<PartnerPortalPage />} />
      {isPreview && (
        <>
          <Route path="/explore" element={<ExploreHomePage />} />
          <Route path="/explore/search" element={<ExploreSearchPage />} />
          <Route path="/explore/about" element={<SiteAboutPage />} />
          <Route path="/explore/team" element={<SiteTeamPage />} />
          <Route path="/explore/contact" element={<SiteContactPage />} />
          <Route path="/explore/property/:id" element={<ExplorePropertyPage />} />
          <Route path="/explore/projects" element={<ExploreProjectsPage />} />
          <Route path="/explore/projects/:slug" element={<ExploreProjectPage />} />
          <Route path="/explore/agencies" element={<ExploreAgenciesPage />} />
          <Route path="/explore/agencies/:slug" element={<ExploreAgencyPage />} />
          <Route path="/explore/dealers" element={<ExploreDealersPage />} />
          <Route path="/explore/signin" element={<ExploreSignInPage />} />
          <Route path="/explore/account" element={<ExploreAccountPage />} />
        </>
      )}
      <Route element={<Protected><AppLayout /></Protected>}>
        <Route index element={<DashboardPage />} />
        {isPreview && (
          <>
            <Route path="sales-desk" element={<Guard perm={PERMISSIONS.PROJECTS_READ}><SalesDeskPage /></Guard>} />
            <Route path="handover" element={<Guard perm={PERMISSIONS.PROJECTS_READ}><HandoverPage /></Guard>} />
            <Route path="procurement" element={<Guard perm={PERMISSIONS.CONSTRUCTION_READ}><ProcurementPage /></Guard>} />
            <Route path="land" element={<Guard perm={PERMISSIONS.PROJECTS_READ}><LandBankPage /></Guard>} />
            <Route path="books" element={<Guard perm={PERMISSIONS.FINANCE_READ}><BooksPage /></Guard>} />
            <Route path="commissions" element={<Guard perm={PERMISSIONS.DEALS_READ_ALL}><CommissionsPage /></Guard>} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="inbox" element={<Guard perm={PERMISSIONS.CLIENTS_READ}><InboxPage /></Guard>} />
            <Route path="marketplace-desk" element={<Guard perm={PERMISSIONS.PROPERTIES_READ}><MarketplaceDeskPage /></Guard>} />
            <Route path="network" element={<Guard perm={PERMISSIONS.PARTNERS_MANAGE}><AgentNetworkPage /></Guard>} />
            <Route path="my-builders" element={<Guard perm={PERMISSIONS.UNITS_BOOK}><MyBuildersPage /></Guard>} />
            <Route path="platform/sites" element={<PlatformOnly><SitesPage /></PlatformOnly>} />
            <Route path="report-builder" element={<Guard perm={PERMISSIONS.REPORTS_READ}><ReportBuilderPage /></Guard>} />
            <Route path="team-hub" element={<Guard perm={PERMISSIONS.MEMBERS_READ}><TeamHubPage /></Guard>} />
          </>
        )}
        <Route path="my-day" element={<MyDayPage />} />
        <Route path="clients" element={<Guard perm={PERMISSIONS.CLIENTS_READ}><ClientsPage /></Guard>} />
        <Route path="clients/:id" element={<Guard perm={PERMISSIONS.CLIENTS_READ}><ClientDetailPage /></Guard>} />
        <Route path="properties" element={<Guard perm={PERMISSIONS.PROPERTIES_READ}><PropertiesPage /></Guard>} />
        <Route path="properties/:id" element={<Guard perm={PERMISSIONS.PROPERTIES_READ}><PropertyDetailPage /></Guard>} />
        <Route path="deals" element={<Guard perm={PERMISSIONS.DEALS_READ} module="deals"><DealsPage /></Guard>} />
        <Route path="deals/:id" element={<Guard perm={PERMISSIONS.DEALS_READ} module="deals"><DealDetailPage /></Guard>} />
        <Route path="finance" element={<Guard perm={PERMISSIONS.FINANCE_READ} module="finance"><FinancePage /></Guard>} />
        <Route path="agreements" element={<Guard perm={PERMISSIONS.AGREEMENTS_READ} module="agreements"><AgreementsPage /></Guard>} />
        <Route path="agreements/:id" element={<Guard perm={PERMISSIONS.AGREEMENTS_READ} module="agreements"><AgreementDetailPage /></Guard>} />
        <Route path="owners" element={<Guard perm={PERMISSIONS.OWNERS_READ}><OwnersPage /></Guard>} />
        <Route path="owners/:id" element={<Guard perm={PERMISSIONS.OWNERS_READ}><OwnerDetailPage /></Guard>} />
        <Route path="matches" element={<Guard perm={PERMISSIONS.MATCHES_READ}><MatchesPage /></Guard>} />
        <Route path="followups" element={<Guard perm={PERMISSIONS.FOLLOWUPS_READ}><FollowUpsPage /></Guard>} />
        <Route path="documents" element={<Guard perm={PERMISSIONS.DOCUMENTS_READ}><DocumentsPage /></Guard>} />
        <Route path="reports" element={<Guard perm={PERMISSIONS.REPORTS_READ} module="reports"><ReportsPage /></Guard>} />
        <Route path="users" element={<Guard perm={PERMISSIONS.MEMBERS_READ}><UsersPage /></Guard>} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="audit" element={<Guard perm={PERMISSIONS.AUDIT_READ}><AuditPage /></Guard>} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="platform" element={<PlatformOnly><ControlCenterPage /></PlatformOnly>} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="approvals" element={<ApprovalsPage />} />
        <Route path="construction" element={<Guard perm={PERMISSIONS.CONSTRUCTION_READ} module="projects"><ConstructionPage /></Guard>} />
        <Route path="portfolio" element={<Guard perm={PERMISSIONS.PORTFOLIO_READ} module="portfolio"><PortfolioPage /></Guard>} />
        <Route path="association" element={<Guard perm={PERMISSIONS.ASSOCIATION_READ} module="association"><AssociationPage /></Guard>} />
        <Route path="platform/tenants/:id" element={<PlatformOnly><TenantDetailPage /></PlatformOnly>} />
        <Route path="verifications" element={<Guard perm={PERMISSIONS.VERIFICATION_SUBMIT}><VerificationsPage /></Guard>} />
        <Route path="leases" element={<Guard perm={PERMISSIONS.RENTALS_READ} module="rentals"><RentalsPage /></Guard>} />
        <Route path="leases/:id" element={<Guard perm={PERMISSIONS.RENTALS_READ} module="rentals"><LeaseDetailPage /></Guard>} />
        <Route path="installments" element={<Guard perm={PERMISSIONS.FINANCE_READ} module="finance"><InstallmentsPage /></Guard>} />
        <Route path="installments/:id" element={<Guard perm={PERMISSIONS.FINANCE_READ} module="finance"><InstallmentDetailPage /></Guard>} />
        <Route path="marketing" element={<MarketingPage />} />
        <Route path="projects" element={<Guard perm={PERMISSIONS.PROJECTS_READ} module="projects"><ProjectsPage /></Guard>} />
        <Route path="projects/:id" element={<Guard perm={PERMISSIONS.PROJECTS_READ} module="projects"><ProjectDetailPage /></Guard>} />
        <Route path="partners" element={<Guard perm={PERMISSIONS.PARTNERS_MANAGE} module="projects"><PartnersPage /></Guard>} />
        <Route path="partners/:id" element={<Guard perm={PERMISSIONS.PARTNERS_MANAGE} module="projects"><PartnerDetailPage /></Guard>} />
        <Route path="maintenance" element={<Guard perm={PERMISSIONS.MAINTENANCE_READ} module="rentals"><MaintenancePage /></Guard>} />
        <Route path="assistant" element={<Guard module="ai"><AssistantPage /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  useEffect(() => {
    void useAuth.getState().bootstrap();
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Realtime />
        <Suspense fallback={<PageLoader />}>
          <AppRoutes />
        </Suspense>
        <Toaster />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
