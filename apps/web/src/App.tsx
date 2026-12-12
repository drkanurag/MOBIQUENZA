import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion } from "motion/react";
import { AppStateProvider, useAppState } from "./context/AppStateContext.js";
import { Navbar } from "./components/layout/Navbar.js";
import { Footer } from "./components/layout/Footer.js";
import { MobileBottomNav } from "./components/layout/MobileBottomNav.js";
import { CommandPalette } from "./components/search/CommandPalette.js";
import { CompareTray } from "./components/comparison/CompareTray.js";
import { AuthModal } from "./components/auth/AuthModal.js";
import { MobiAiDrawer } from "./components/ai/MobiAiDrawer.js";
import { PageSkeleton } from "./components/motion/MotionPrimitives.js";

const HomePage = lazy(() => import("./pages/HomePage.js").then((m) => ({ default: m.HomePage })));
const PhonesPage = lazy(() => import("./pages/PhonesPage.js").then((m) => ({ default: m.PhonesPage })));
const PhoneDetailPage = lazy(() => import("./pages/PhoneDetailPage.js").then((m) => ({ default: m.PhoneDetailPage })));
const ComparePage = lazy(() => import("./pages/ComparePage.js").then((m) => ({ default: m.ComparePage })));
const FindMyPhonePage = lazy(() => import("./pages/FindMyPhonePage.js").then((m) => ({ default: m.FindMyPhonePage })));
const UpgradeAdvisorPage = lazy(() => import("./pages/UpgradeAdvisorPage.js").then((m) => ({ default: m.UpgradeAdvisorPage })));
const AccessoriesPage = lazy(() => import("./pages/AccessoriesPage.js").then((m) => ({ default: m.AccessoriesPage })));
const LaunchesPage = lazy(() => import("./pages/LaunchesPage.js").then((m) => ({ default: m.LaunchesPage })));
const GuidesPage = lazy(() => import("./pages/GuidesPage.js").then((m) => ({ default: m.GuidesPage })));
const NewsPage = lazy(() => import("./pages/NewsPage.js").then((m) => ({ default: m.NewsPage })));
const MyPhonePage = lazy(() => import("./pages/MyPhonePage.js").then((m) => ({ default: m.MyPhonePage })));
const SoftwareSupportPage = lazy(() => import("./pages/SoftwareSupportPage.js").then((m) => ({ default: m.SoftwareSupportPage })));
const AccountPage = lazy(() => import("./pages/AccountPage.js").then((m) => ({ default: m.AccountPage })));
const AdminPage = lazy(() => import("./pages/AdminPage.js").then((m) => ({ default: m.AdminPage })));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage.js").then((m) => ({ default: m.NotFoundPage })));

function AnimatedRoutes() {
  const location = useLocation();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [location.pathname]);

  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.div
        key={location.pathname}
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: reduceMotion ? 1 : 0, y: reduceMotion ? 0 : -5 }}
        transition={{ duration: reduceMotion ? 0 : 0.16 }}
      >
        <Suspense fallback={<PageSkeleton />}>
          <Routes location={location}>
            <Route path="/" element={<HomePage />} />
            <Route path="/phones" element={<PhonesPage />} />
            <Route path="/phones/:slug" element={<PhoneDetailPage />} />
            <Route path="/brands" element={<LaunchesPage />} />
            <Route path="/brands/:brand" element={<PhonesPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/find-my-phone" element={<FindMyPhonePage />} />
            <Route path="/recommendations" element={<Navigate to="/find-my-phone" replace />} />
            <Route path="/upgrade-advisor" element={<UpgradeAdvisorPage />} />
            <Route path="/accessories" element={<AccessoriesPage />} />
            <Route path="/launches" element={<LaunchesPage />} />
            <Route path="/upcoming" element={<LaunchesPage />} />
            <Route path="/guides" element={<GuidesPage />} />
            <Route path="/news" element={<NewsPage />} />
            <Route path="/news/latest" element={<NewsPage />} />
            <Route path="/news/trending" element={<NewsPage />} />
            <Route path="/news/category/:category" element={<NewsPage />} />
            <Route path="/news/bookmarks" element={<NewsPage />} />
            <Route path="/news/my-feed" element={<NewsPage />} />
            <Route path="/news/launch-radar" element={<LaunchesPage />} />
            <Route path="/software-support" element={<SoftwareSupportPage />} />
            <Route path="/account/my-phone" element={<MyPhonePage />} />
            <Route path="/account/my-phone/*" element={<MyPhonePage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/account/*" element={<AccountPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/admin/*" element={<AdminPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

function AppShell() {
  const { toast } = useAppState();
  return (
    <LayoutGroup>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <Navbar />
      <main id="main-content" tabIndex={-1}>
        <AnimatedRoutes />
      </main>
      <Footer />
      <MobileBottomNav />
      <CompareTray />
      <CommandPalette />
      <AuthModal />
      <MobiAiDrawer />
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </LayoutGroup>
  );
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <AppStateProvider>
            <AppShell />
          </AppStateProvider>
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  );
}
