import { lazy, Suspense } from "react";
import { Switch, Route, Redirect } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider, useAuth } from "@/lib/auth";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { I18nProvider, LanguageToggle } from "@/lib/i18n";
import { LandingPage, SignupPage, ForgotPasswordPage, ResetPasswordPage } from "@/pages/public";
import { Skeleton } from "@/components/ui/skeleton";
import NotFound from "@/pages/not-found";
import LoginPage from "@/pages/login";
const DashboardPage = lazy(() => import("@/pages/dashboard"));
const MembersPage = lazy(() => import("@/pages/members"));
const MemberDetailPage = lazy(() => import("@/pages/member-detail"));
const TrainersPage = lazy(() => import("@/pages/trainers"));
const ActivityPage = lazy(() => import("@/pages/activity"));
const SchedulePage = lazy(() => import("@/pages/schedule"));
const SettingsPage = lazy(() => import("@/pages/settings"));
const InventoryPage = lazy(() => import("@/pages/inventory"));
const SuppliersPage = lazy(() => import("@/pages/suppliers"));
const InvoicingPage = lazy(() => import("@/pages/invoicing"));
const BranchesPage = lazy(() => import("@/pages/branches"));
const CheckInPage = lazy(() => import("@/pages/check-in"));
const NotificationsPage = lazy(() => import("@/pages/notifications"));
const CouponsPage = lazy(() => import("@/pages/coupons"));
const ReferralsPage = lazy(() => import("@/pages/referrals"));
const AnalyticsPage = lazy(() => import("@/pages/analytics"));
const MaintenancePage = lazy(() => import("@/pages/maintenance"));
const PaymentsPage = lazy(() => import("@/pages/payments"));
const MemberPortalPage = lazy(() => import("@/pages/member-portal"));
const TrainerPortalPage = lazy(() => import("@/pages/trainer-portal"));
const TrainerManagementPage = lazy(() => import("@/pages/trainer-management"));
const ReportsPage = lazy(() => import("@/pages/reports"));
const AdminDashboardPage = lazy(() => import("@/pages/admin/dashboard"));
const TenantsPage = lazy(() => import("@/pages/admin/tenants"));
const PlansPage = lazy(() => import("@/pages/admin/plans"));
const AdminSettingsPage = lazy(() => import("@/pages/admin/settings"));
const AdminReportsPage = lazy(() => import("@/pages/admin/reports"));
const AdminBillingPage = lazy(() => import("@/pages/admin/billing"));
const AdminStripeSettingsPage = lazy(() => import("@/pages/admin/stripe-settings"));
const BillingPage = lazy(() => import("@/pages/billing"));
const MembershipPlansPage = lazy(() => import("@/pages/membership-plans"));
const TaxSettingsPage = lazy(() => import("@/pages/tax-settings"));
const SupplierBillsPage = lazy(() => import("@/pages/supplier-bills"));
const VatReturnsPage = lazy(() => import("@/pages/vat-returns"));
const CorporateTaxPage = lazy(() => import("@/pages/corporate-tax"));
const FixedAssetsPage = lazy(() => import("@/pages/fixed-assets"));
const MembershipTransfersPage = lazy(() => import("@/pages/membership-transfers"));
const DevicesPage = lazy(() => import("@/pages/devices"));
const EnrolmentPage = lazy(() => import("@/pages/enrolment"));
const AccessEventsPage = lazy(() => import("@/pages/access-events"));
const AccessBlockRulesPage = lazy(() => import("@/pages/access-block-rules"));
const BiometricSettingsPage = lazy(() => import("@/pages/biometric-settings"));
const LeadsPage = lazy(() => import("@/pages/leads"));
const RenewalsPage = lazy(() => import("@/pages/renewals"));
const WellnessPage = lazy(() => import("@/pages/wellness"));
const MyFitroPage = lazy(() => import("@/pages/my-fitro"));
const PlatformPage = lazy(() => import("@/pages/admin/platform"));

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <div className="h-10 w-10 rounded-md bg-primary animate-pulse" />
        <Skeleton className="h-4 w-32" />
      </div>
    </div>
  );
}

function AdminRouter() {
  return (
    <Switch>
      <Route path="/" component={() => <Redirect to="/admin" />} />
      <Route path="/login" component={() => <Redirect to="/admin" />} />
      <Route path="/admin" component={AdminDashboardPage} />
      <Route path="/admin/tenants" component={TenantsPage} />
      <Route path="/admin/platform" component={PlatformPage} />
      <Route path="/admin/plans" component={PlansPage} />
      <Route path="/admin/reports" component={AdminReportsPage} />
      <Route path="/admin/activity" component={ActivityPage} />
      <Route path="/admin/notifications" component={NotificationsPage} />
      <Route path="/admin/billing" component={AdminBillingPage} />
      <Route path="/admin/stripe-settings" component={AdminStripeSettingsPage} />
      <Route path="/admin/settings" component={AdminSettingsPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function MemberRouter() {
  return (
    <Switch>
      <Route path="/" component={() => <Redirect to="/portal" />} />
      <Route path="/login" component={() => <Redirect to="/portal" />} />
      <Route path="/portal" component={MyFitroPage} />
      <Route path="/portal/schedule" component={() => <MemberPortalPage initialTab="sessions" />} />
      <Route path="/portal/progress" component={() => <MemberPortalPage initialTab="progress" />} />
      <Route path="/portal/profile" component={() => <MemberPortalPage initialTab="profile" />} />
      <Route path="/portal/entries" component={() => <MemberPortalPage initialTab="entries" />} />
      <Route path="/notifications" component={NotificationsPage} />
      <Route path="/settings" component={SettingsPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function TrainerRouter() {
  return (
    <Switch>
      <Route path="/" component={() => <Redirect to="/portal" />} />
      <Route path="/login" component={() => <Redirect to="/portal" />} />
      <Route path="/portal" component={TrainerPortalPage} />
      <Route path="/schedule" component={SchedulePage} />
      <Route path="/members" component={MembersPage} />
      <Route path="/check-in" component={CheckInPage} />
      <Route path="/wellness" component={WellnessPage} />
      <Route path="/notifications" component={NotificationsPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function ManagerRouter() {
  return (
    <Switch>
      <Route path="/" component={() => <Redirect to="/dashboard" />} />
      <Route path="/login" component={() => <Redirect to="/dashboard" />} />
      <Route path="/dashboard" component={DashboardPage} />
      <Route path="/members" component={MembersPage} />
      <Route path="/members/:id" component={MemberDetailPage} />
      <Route path="/trainers" component={TrainersPage} />
      <Route path="/schedule" component={SchedulePage} />
      <Route path="/check-in" component={CheckInPage} />
      <Route path="/leads" component={LeadsPage} />
      <Route path="/renewals" component={RenewalsPage} />
      <Route path="/wellness" component={WellnessPage} />
      <Route path="/payments" component={PaymentsPage} />
      <Route path="/leads" component={LeadsPage} />
      <Route path="/renewals" component={RenewalsPage} />
      <Route path="/wellness" component={WellnessPage} />
      <Route path="/branches" component={BranchesPage} />
      <Route path="/membership-plans" component={MembershipPlansPage} />
      <Route path="/membership-transfers" component={MembershipTransfersPage} />
      <Route path="/fixed-assets" component={FixedAssetsPage} />
      <Route path="/devices" component={DevicesPage} />
      <Route path="/enrolment" component={EnrolmentPage} />
      <Route path="/access-events" component={AccessEventsPage} />
      <Route path="/access-block-rules" component={AccessBlockRulesPage} />
      <Route path="/biometric-settings" component={BiometricSettingsPage} />
      <Route path="/activity" component={ActivityPage} />
      <Route path="/notifications" component={NotificationsPage} />
      <Route path="/analytics" component={AnalyticsPage} />
      <Route path="/reports" component={ReportsPage} />
      <Route path="/settings" component={SettingsPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function GymOwnerRouter() {
  return (
    <Switch>
      <Route path="/" component={() => <Redirect to="/dashboard" />} />
      <Route path="/login" component={() => <Redirect to="/dashboard" />} />
      <Route path="/dashboard" component={DashboardPage} />
      <Route path="/members" component={MembersPage} />
      <Route path="/members/:id" component={MemberDetailPage} />
      <Route path="/trainers" component={TrainersPage} />
      <Route path="/trainer-management" component={TrainerManagementPage} />
      <Route path="/schedule" component={SchedulePage} />
      <Route path="/check-in" component={CheckInPage} />
      <Route path="/activity" component={ActivityPage} />
      <Route path="/inventory" component={InventoryPage} />
      <Route path="/suppliers" component={SuppliersPage} />
      <Route path="/invoicing" component={InvoicingPage} />
      <Route path="/maintenance" component={MaintenancePage} />
      <Route path="/payments" component={PaymentsPage} />
      <Route path="/leads" component={LeadsPage} />
      <Route path="/renewals" component={RenewalsPage} />
      <Route path="/wellness" component={WellnessPage} />
      <Route path="/branches" component={BranchesPage} />
      <Route path="/notifications" component={NotificationsPage} />
      <Route path="/coupons" component={CouponsPage} />
      <Route path="/referrals" component={ReferralsPage} />
      <Route path="/membership-plans" component={MembershipPlansPage} />
      <Route path="/analytics" component={AnalyticsPage} />
      <Route path="/reports" component={ReportsPage} />
      <Route path="/settings" component={SettingsPage} />
      <Route path="/tax-settings" component={TaxSettingsPage} />
      <Route path="/supplier-bills" component={SupplierBillsPage} />
      <Route path="/vat-returns" component={VatReturnsPage} />
      <Route path="/corporate-tax" component={CorporateTaxPage} />
      <Route path="/fixed-assets" component={FixedAssetsPage} />
      <Route path="/membership-transfers" component={MembershipTransfersPage} />
      <Route path="/devices" component={DevicesPage} />
      <Route path="/enrolment" component={EnrolmentPage} />
      <Route path="/access-events" component={AccessEventsPage} />
      <Route path="/access-block-rules" component={AccessBlockRulesPage} />
      <Route path="/biometric-settings" component={BiometricSettingsPage} />
      <Route path="/settings/billing" component={BillingPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AuthenticatedLayout() {
  const { user } = useAuth();

  const style = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "3rem",
  };

  const getRouter = () => {
    switch (user?.role) {
      case "platform_admin": return <AdminRouter />;
      case "member": return <MemberRouter />;
      case "trainer": return <TrainerRouter />;
      case "manager": return <ManagerRouter />;
      case "gym_owner": return <GymOwnerRouter />;
      case "sales_executive": return <GymOwnerRouter />;
      default: return <NotFound />;
    }
  };

  return (
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-dvh w-full">
        <AppSidebar />
        <div className="flex flex-col flex-1 min-w-0">
          <header className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border/60 shrink-0 bg-background/95 backdrop-blur-sm">
            <div className="flex items-center gap-2">
              <SidebarTrigger
                data-testid="button-sidebar-toggle"
                className="h-9 w-9 rounded-lg hover:bg-accent text-foreground/70 hover:text-foreground transition-colors"
              />
              <div className="h-5 w-px bg-border/60 mx-1" />
              <span className="text-xs font-medium text-muted-foreground hidden sm:inline">
                Press <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-muted border border-border rounded">⌘B</kbd> to toggle
              </span>
            </div>
            <div className="flex items-center gap-2"><LanguageToggle /><ThemeToggle /></div>
          </header>
          <main className="flex-1 overflow-auto">
            <Suspense fallback={<LoadingScreen />}>{getRouter()}</Suspense>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function AppContent() {
  const { user, isLoading } = useAuth();

  if (isLoading) return <LoadingScreen />;
  if (!user) {
    const path = window.location.pathname;
    if (path === "/signup") return <SignupPage />;
    if (path === "/forgot-password") return <ForgotPasswordPage />;
    if (path === "/reset-password") return <ResetPasswordPage />;
    if (path === "/login") return <LoginPage />;
    return <LandingPage />;
  }

  return <AuthenticatedLayout />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ThemeProvider>
          <I18nProvider><AuthProvider>
            <AppContent />
            <Toaster />
          </AuthProvider></I18nProvider>
        </ThemeProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
