import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppStateProvider, useAppState } from "./context/AppStateContext.js";
import { Navbar } from "./components/layout/Navbar.js";
import { Footer } from "./components/layout/Footer.js";
import { CommandPalette } from "./components/search/CommandPalette.js";
import { CompareTray } from "./components/comparison/CompareTray.js";
import { AuthModal } from "./components/auth/AuthModal.js";
import { MobiAiDrawer } from "./components/ai/MobiAiDrawer.js";
import { HomePage } from "./pages/HomePage.js";
import { PhonesPage } from "./pages/PhonesPage.js";
import { PhoneDetailPage } from "./pages/PhoneDetailPage.js";
import { ComparePage } from "./pages/ComparePage.js";
import { FindMyPhonePage } from "./pages/FindMyPhonePage.js";
import { UpgradeAdvisorPage } from "./pages/UpgradeAdvisorPage.js";
import { AccessoriesPage } from "./pages/AccessoriesPage.js";
import { LaunchesPage } from "./pages/LaunchesPage.js";
import { GuidesPage } from "./pages/GuidesPage.js";
import { AccountPage } from "./pages/AccountPage.js";
import { AdminPage } from "./pages/AdminPage.js";
import { NotFoundPage } from "./pages/NotFoundPage.js";

function AppShell() {
  const { toast } = useAppState();
  return (
    <>
      <Navbar />
      <main id="main-content">
        <Routes>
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
          <Route path="/account" element={<AccountPage />} />
          <Route path="/account/*" element={<AccountPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <Footer />
      <CompareTray />
      <CommandPalette />
      <AuthModal />
      <MobiAiDrawer />
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppStateProvider>
        <AppShell />
      </AppStateProvider>
    </BrowserRouter>
  );
}
