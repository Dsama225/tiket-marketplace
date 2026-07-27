import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/useAuth";
import { AdminAuthProvider } from "@/hooks/useAdminAuth";
import { AppLayout } from "@/components/layout/AppLayout";
import NotFound from "@/pages/not-found";

import Home from "@/pages/Home";
import Decouvrir from "@/pages/Decouvrir";
import Concerts from "@/pages/Concerts";
import Festivals from "@/pages/Festivals";
import Sports from "@/pages/Sports";
import Events from "@/pages/Events";
import EventDetail from "@/pages/EventDetail";
import Cart from "@/pages/Cart";
import Checkout from "@/pages/Checkout";
import CheckoutConfirm from "@/pages/CheckoutConfirm";
import ClaimAccount from "@/pages/ClaimAccount";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import AuthCallback from "@/pages/AuthCallback";
import VerifyEmail from "@/pages/VerifyEmail";
import ForgotPassword from "@/pages/ForgotPassword";
import ResetPassword from "@/pages/ResetPassword";
import Account from "@/pages/Account";
import AccountTickets from "@/pages/AccountTickets";
import TicketDetail from "@/pages/TicketDetail";
import OrganizerDashboard from "@/pages/OrganizerDashboard";
import OrganizerEvents from "@/pages/OrganizerEvents";
import OrganizerCreateEvent from "@/pages/OrganizerCreateEvent";
import OrganizerEventScan from "@/pages/OrganizerEventScan";
import OrganizerWallet from "@/pages/OrganizerWallet";
import StaffEvents from "@/pages/StaffEvents";
import StaffEventScan from "@/pages/StaffEventScan";
import ScanTokenPage from "@/pages/ScanTokenPage";
import AdminLogin from "@/pages/admin/AdminLogin";
import AdminOverview from "@/pages/admin/AdminOverview";
import AdminUsers from "@/pages/admin/AdminUsers";
import AdminUserDetail from "@/pages/admin/AdminUserDetail";
import AdminOrganizers from "@/pages/admin/AdminOrganizers";
import AdminOrganizerDetail from "@/pages/admin/AdminOrganizerDetail";
import AdminWallets from "@/pages/admin/AdminWallets";
import AdminWalletDetail from "@/pages/admin/AdminWalletDetail";
import AdminPayouts from "@/pages/admin/AdminPayouts";
import AdminPayoutDetail from "@/pages/admin/AdminPayoutDetail";
import AdminEvents from "@/pages/admin/AdminEvents";
import AdminEventDetail from "@/pages/admin/AdminEventDetail";
import AdminOrders from "@/pages/admin/AdminOrders";
import AdminOrderDetail from "@/pages/admin/AdminOrderDetail";
import AdminSales from "@/pages/admin/AdminSales";
import AdminRefunds from "@/pages/admin/AdminRefunds";
import AdminDisputes from "@/pages/admin/AdminDisputes";
import AdminAuditLog from "@/pages/admin/AdminAuditLog";
import AdminMobile from "@/pages/admin/AdminMobile";
import AdminMobileClientDetail from "@/pages/admin/AdminMobileClientDetail";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <AppLayout>
      <Switch>
        <Route path="/" component={Home} />

        <Route path="/decouvrir" component={Decouvrir} />
        <Route path="/concerts" component={Concerts} />
        <Route path="/festivals" component={Festivals} />
        <Route path="/sports" component={Sports} />

        <Route path="/events/:id" component={EventDetail} />
        <Route path="/events" component={Events} />

        <Route path="/cart" component={Cart} />
        <Route path="/checkout" component={Checkout} />
        <Route path="/checkout/confirm" component={CheckoutConfirm} />
        <Route path="/claim/:token" component={ClaimAccount} />

        <Route path="/login" component={Login} />
        <Route path="/register" component={Register} />
        <Route path="/forgot-password" component={ForgotPassword} />
        <Route path="/auth/callback" component={AuthCallback} />
        <Route path="/auth/verify-email" component={VerifyEmail} />
        <Route path="/auth/reset-password" component={ResetPassword} />

        <Route path="/account" component={Account} />
        <Route path="/account/tickets" component={AccountTickets} />
        <Route path="/account/tickets/:id" component={TicketDetail} />

        <Route path="/organizer" component={OrganizerDashboard} />
        <Route path="/organizer/events" component={OrganizerEvents} />
        <Route path="/organizer/events/new" component={OrganizerCreateEvent} />
        <Route path="/organizer/events/:id/scan" component={OrganizerEventScan} />
        <Route path="/organizer/wallet" component={OrganizerWallet} />

        <Route path="/staff" component={StaffEvents} />
        <Route path="/staff/events/:id/scan" component={StaffEventScan} />
        <Route path="/scan/:token" component={ScanTokenPage} />

        <Route path="/adminBillet/login" component={AdminLogin} />
        <Route path="/adminBillet/utilisateurs/:id" component={AdminUserDetail} />
        <Route path="/adminBillet/utilisateurs" component={AdminUsers} />
        <Route path="/adminBillet/organisateurs/:id" component={AdminOrganizerDetail} />
        <Route path="/adminBillet/organisateurs" component={AdminOrganizers} />
        <Route path="/adminBillet/portefeuilles/:id" component={AdminWalletDetail} />
        <Route path="/adminBillet/portefeuilles" component={AdminWallets} />
        <Route path="/adminBillet/versements/:id" component={AdminPayoutDetail} />
        <Route path="/adminBillet/versements" component={AdminPayouts} />
        <Route path="/adminBillet/evenements/:id" component={AdminEventDetail} />
        <Route path="/adminBillet/evenements" component={AdminEvents} />
        <Route path="/adminBillet/commandes/:id" component={AdminOrderDetail} />
        <Route path="/adminBillet/commandes" component={AdminOrders} />
        <Route path="/adminBillet/mobile/clients/:id" component={AdminMobileClientDetail} />
        <Route path="/adminBillet/mobile" component={AdminMobile} />
        <Route path="/adminBillet/ventes" component={AdminSales} />
        <Route path="/adminBillet/remboursements" component={AdminRefunds} />
        <Route path="/adminBillet/litiges" component={AdminDisputes} />
        <Route path="/adminBillet/journal" component={AdminAuditLog} />
        <Route path="/adminBillet" component={AdminOverview} />

        <Route component={NotFound} />
      </Switch>
    </AppLayout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AdminAuthProvider>
          <TooltipProvider>
            <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
              <Router />
            </WouterRouter>
            <Toaster />
          </TooltipProvider>
        </AdminAuthProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
