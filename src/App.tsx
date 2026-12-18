import { Toaster } from "@/components/ui/toaster";
import { lazy, Suspense } from 'react';
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

import Layout from "./components/Layout";
import AuthWrapper from "./components/AuthWrapper";
import RBACProvider from "./context/RBACProvider";
import RoleBasedRoute from "./components/RoleBasedRoute";
import { UserRole } from "./context/roles";

// Pages
import Homepage from "./pages/Homepage";
import AboutPage from "./pages/AboutPage";
import QuizPage from "./pages/benfek/QuizPage";
import AuthPage from "./pages/AuthPage";
import SupportPage from "./pages/benfek/SupportPage";
import InvoicePage from "./pages/benfek/InvoicePage";
import AdminInboxPage from "./pages/admin/InboxPage";
import Dashboard from "./pages/benfek/Dashboard";
import CartPage from "./pages/benfek/CartPage";
import PodcastPage from "./pages/benfek/PodcastPage";
import BlogPage from "./pages/benfek/BlogPage";
import BenfekArticlesPage from "./pages/benfek/ArticlesPage";
import NotFound from "./pages/benfek/NotFound";
import MarketplacePage from "./pages/benfek/MarketplacePage";
import ProductPage from "./pages/benfek/ProductPage";
import QuizFormPage from "./pages/benfek/QuizFormPage";
import BenfekMyProfilePage from "./pages/benfek/MyProfilePage";
import BenfekVoucherPage from "./pages/benfek/VoucherPage";
import BenfekAccountPage from "./pages/benfek/AccountPage";
import PrincipalHomepage from "./pages/principal/Homepage";
import WholesalerHomepage from "./pages/wholesaler/Homepage";
import AssessmentPage from "./pages/Assessmentpage";

// Import Principal pages
import AccountPage from "./pages/principal/account";
import AddBenfekPage from "./pages/principal/add-benfek";
import BenfeksPage from "./pages/principal/benfeks";
import EarningsPage from "./pages/principal/earnings";
import PodcastsPage from "./pages/principal/podcasts";
import CreatePodcastPage from "./pages/principal/create-podcast";
import MedicationsPage from "./pages/principal/medications";
import PurchasesPage from "./pages/principal/purchases";
import ArticlesPage from "./pages/principal/articles";
import CreateArticlePage from "./pages/principal/create-article";
import VoucherPage from "./pages/principal/VoucherPage";
import WithdrawPage from "./pages/principal/withdraw";
import MyProfilePage from "./pages/principal/my-profile";

// Import Wholesaler pages
import WholesalerEarningsPage from "./pages/wholesaler/earnings";
import WholesalerAddProductPage from "./pages/wholesaler/add-product";
import WholesalerProductsPage from "./pages/wholesaler/products";
import WholesalerOrdersPage from "./pages/wholesaler/orders";
import WholesalerGalleryPage from "./pages/wholesaler/gallery";
import ResearcherAuthPage from "./pages/researcher/ResearcherAuthpage";
import ResearcherHomepage from "./pages/researcher/Homepage";
import ResearcherNotFound from "./pages/researcher/NotFound";
import ResearcherSelectedSupplementsPage from "./pages/researcher/SelectedSupplements";
import AuthSignupPage from "./pages/AuthsignupPage";
import PrincipalSignupPage from "./pages/principal/principalSignupPage";
import WholesalerSignupPage from "./pages/wholesaler/WholesalerSignupPage";

const queryClient = new QueryClient();
const AdminGrowthPage = lazy(() => import('./pages/admin/GrowthPage'));
const AppToaster = () => {
  const location = useLocation();
  return <Sonner position={location.pathname.startsWith('/admin') ? 'top-center' : 'bottom-right'} />;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <BrowserRouter>
        <AppToaster />
        <AuthWrapper>
          <RBACProvider>
            <Layout>
              <Routes>
                <Route path="/admin" element={<RoleBasedRoute allowedRoles={[UserRole.ADMIN]}><Navigate to="/admin/inbox" replace /></RoleBasedRoute>} />
                <Route path="/admin/inbox" element={<RoleBasedRoute allowedRoles={[UserRole.ADMIN]}><AdminInboxPage /></RoleBasedRoute>} />
                <Route path="/admin/growth" element={<RoleBasedRoute allowedRoles={[UserRole.ADMIN]}><Suspense fallback={<main role="status" className="p-6">Loading growth overview...</main>}><AdminGrowthPage /></Suspense></RoleBasedRoute>} />
                {/* Public routes */}

                <Route path="/" element={<Homepage />} />
                <Route path="/auth/*" element={<AuthPage />} />
                <Route path="/researcher/auth/*" element={<ResearcherAuthPage />} />
                <Route
                  path="/researcher"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.RESEARCHER]} fallbackPath="/">
                      <ResearcherHomepage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/researcher/gallery/selected"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.RESEARCHER]} fallbackPath="/">
                      <ResearcherSelectedSupplementsPage />
                    </RoleBasedRoute>
                  }
                />
                <Route path="/researcher/*" element={<ResearcherNotFound />} />
                <Route path="/auth/signup" element={<AuthSignupPage />} />
                <Route path="/auth/signup/principal" element={<PrincipalSignupPage />} />
                <Route path="/auth/signup/wholesaler" element={<WholesalerSignupPage />} />
                <Route path="/marketplace" element={<MarketplacePage />} />
                <Route path="/product/:id" element={<ProductPage />} />
                <Route path="/auth/signup/researcher" element={<ResearcherAuthPage />} />
                <Route path="/assessment" element={<AssessmentPage/>} />
                <Route path="/quiz" element={<QuizPage />} />
                <Route path="/benfek/quiz" element={<QuizPage />} />
                <Route path="/benfek/quiz-form" element={<QuizFormPage />} />


                {/* Role-based protected routes */}
                {/* Benfek Routes */}
                <Route
                  path="/benfek"
                  element={
                    <RoleBasedRoute
                      allowedRoles={[UserRole.BENFEK]}
                      fallbackPath="/"
                    >
                      <Navigate to="/benfek/dashboard" replace />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/benfek/Homepage"
                  element={<Navigate to="/benfek/dashboard" replace />}
                />
                <Route
                  path="/benfek/dashboard"
                  element={
                    <RoleBasedRoute
                      allowedRoles={[UserRole.BENFEK]}
                      fallbackPath="/"
                    >
                      <Dashboard />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/invoices/:id"
                  element={<RoleBasedRoute allowedRoles={[UserRole.BENFEK]}><InvoicePage /></RoleBasedRoute>}
                />
                <Route
                  path="/about"
                  element={
                    <AboutPage />
                  }
                />
                
                <Route
                  path="/support"
                  element={
                    <RoleBasedRoute
                      allowedRoles={[UserRole.BENFEK, UserRole.PRINCIPAL, UserRole.WHOLESALER]}
                      fallbackPath="/"
                    >
                      <SupportPage />
                    </RoleBasedRoute>
                  }
                />

                <Route path="/principal/support" element={<RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]}><SupportPage /></RoleBasedRoute>} />
                <Route path="/wholesaler/support" element={<RoleBasedRoute allowedRoles={[UserRole.WHOLESALER]}><SupportPage /></RoleBasedRoute>} />

                <Route
                  path="/benfek/my-profile"
                  element={
                    <RoleBasedRoute
                      allowedRoles={[UserRole.BENFEK]}
                      fallbackPath="/"
                    >
                      <BenfekMyProfilePage />
                    </RoleBasedRoute>
                  }
                />

                <Route
                  path="/benfek/account"
                  element={
                    <RoleBasedRoute
                      allowedRoles={[UserRole.BENFEK]}
                      fallbackPath="/"
                    >
                      <BenfekAccountPage />
                    </RoleBasedRoute>
                  }
                />

                <Route
                  path="/benfek/voucher"
                  element={
                    <RoleBasedRoute
                      allowedRoles={[UserRole.BENFEK]}
                      fallbackPath="/"
                    >
                      <BenfekVoucherPage />
                    </RoleBasedRoute>
                  }
                />
                <Route path="/benfek/bonus" element={<Navigate to="/benfek/voucher" replace />} />
                <Route
                  path="/blog"
                  element={<BenfekArticlesPage />}
                />
                <Route
                  path="/blog/:id"
                  element={<BlogPage />}
                />
                {/* Principal Routes */}
                <Route
                  path="/principal"
                  element={
                    <RoleBasedRoute
                      allowedRoles={[UserRole.PRINCIPAL]}
                      fallbackPath="/"
                    >
                      <PrincipalHomepage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/Homepage"
                  element={<Navigate to="/principal" replace />}
                />

                <Route
                  path="/principal/account"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <AccountPage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/add-benfek"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <AddBenfekPage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/users"
                  element={<Navigate to="/principal/my-profile" replace />}
                />
                <Route
                  path="/principal/my-profile"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <MyProfilePage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/benfeks"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <BenfeksPage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/earnings"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <EarningsPage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/podcasts"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <PodcastsPage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/podcasts/create"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <CreatePodcastPage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/medications"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <MedicationsPage />
                    </RoleBasedRoute>
                  }
                />

                <Route
                  path="/principal/settings"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <MyProfilePage defaultTab="settings" />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/purchases"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <PurchasesPage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/articles"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <ArticlesPage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/articles/create"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <CreateArticlePage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/articles/:id/edit"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <CreateArticlePage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/voucher"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <VoucherPage />
                    </RoleBasedRoute>
                  }
                />
                <Route
                  path="/principal/withdraw"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]} fallbackPath="/">
                      <WithdrawPage />
                    </RoleBasedRoute>
                  }
                />

                {/* Wholesaler Routes */}
                <Route
                  path="/wholesaler"
                  element={
                    <RoleBasedRoute
                      allowedRoles={[UserRole.WHOLESALER]}
                      fallbackPath="/"
                    >
                      <WholesalerHomepage />
                    </RoleBasedRoute>
                  }
                />

                {/* Wholesaler Earnings Route */}
                <Route
                  path="/wholesaler/earnings"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.WHOLESALER]}>
                      <WholesalerEarningsPage />
                    </RoleBasedRoute>
                  }
                />

                {/* Wholesaler Add Product Route */}
                <Route
                  path="/wholesaler/add-product"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.WHOLESALER]}>
                      <WholesalerAddProductPage />
                    </RoleBasedRoute>
                  }
                />

                {/* Wholesaler Products Route */}
                <Route
                  path="/wholesaler/products"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.WHOLESALER]}>
                      <WholesalerProductsPage />
                    </RoleBasedRoute>
                  }
                />

                <Route
                  path="/wholesaler/gallery"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.WHOLESALER]}>
                      <WholesalerGalleryPage />
                    </RoleBasedRoute>
                  }
                />

                {/* Wholesaler Orders Route */}
                <Route
                  path="/wholesaler/orders"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.WHOLESALER]}>
                      <WholesalerOrdersPage />
                    </RoleBasedRoute>
                  }
                />

                {/* Benfek-specific shared routes */}
                <Route
                  path="/podcast"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.BENFEK]}>
                      <PodcastPage />
                    </RoleBasedRoute>
                  }
                />

                <Route
                  path="/cart"
                  element={<CartPage />}
                />

                {/* Dashboard only for Principal */}
                <Route
                  path="/dashboard"
                  element={
                    <RoleBasedRoute allowedRoles={[UserRole.PRINCIPAL]}>
                      <Dashboard />
                    </RoleBasedRoute>
                  }
                />
                

                <Route path="*" element={<NotFound />} />
              </Routes>
            </Layout>
          </RBACProvider>
        </AuthWrapper>
      </BrowserRouter>

      <ToastContainer
        position="top-right"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop={false}
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
        theme="light"
      />
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
