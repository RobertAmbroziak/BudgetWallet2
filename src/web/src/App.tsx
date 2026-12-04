import { useEffect } from "react";
import { useLang } from "./i18n";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { AppLayout } from "./components/layout/AppLayout";
import { RequireAuth } from "./components/auth/RequireAuth";
import { AppHomePage } from "./pages/AppHomePage";
import { InstructionsPage } from "./pages/InstructionsPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ProfilePage } from "./pages/ProfilePage";
import { AiIntegrationsPage } from "./pages/AiIntegrationsPage";
import { McpConsentPage } from "./pages/McpConsentPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { AccountStatesPage } from "./pages/finance/AccountStatesPage";
import { BudgetsPage } from "./pages/finance/BudgetsPage";
import { CategoriesPage } from "./pages/finance/CategoriesPage";
import { ExpensesPage } from "./pages/finance/ExpensesPage";
import {
  ConfirmEmailPage,
  ExternalLoginSuccessPage,
  ForgotPasswordPage,
  ResetPasswordPage,
} from "./pages/AuthFlowPages";

export default function App() {
  const { pathname } = useLocation();
  // A new language re-mounts the pages, so every tr() call and formatter renders in it.
  const lang = useLang();

  // Each page starts at the top, the way a native app does.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);

  return (
    <Routes key={lang}>
      <Route element={<AppShell />}>
        <Route index element={<AppHomePage />} />
        <Route path="instrukcja" element={<InstructionsPage />} />
        <Route path="logowanie" element={<LoginPage />} />
        <Route path="logowanie/sukces" element={<ExternalLoginSuccessPage />} />
        <Route path="rejestracja" element={<RegisterPage />} />
        <Route path="potwierdz-email" element={<ConfirmEmailPage />} />
        <Route path="zapomnialem-hasla" element={<ForgotPasswordPage />} />
        <Route path="reset-hasla" element={<ResetPasswordPage />} />
        <Route
          path="profil"
          element={
            <RequireAuth>
              <ProfilePage />
            </RequireAuth>
          }
        />
        <Route
          path="integracje-ai"
          element={
            <RequireAuth>
              <AiIntegrationsPage />
            </RequireAuth>
          }
        />
        <Route
          path="mcp-zgoda"
          element={
            <RequireAuth>
              <McpConsentPage />
            </RequireAuth>
          }
        />
        <Route element={<AppLayout />}>
          <Route path="wydatki" element={<ExpensesPage />} />
          <Route path="konta" element={<AccountStatesPage />} />
          <Route path="kategorie" element={<CategoriesPage />} />
          <Route path="budzety" element={<BudgetsPage />} />
        </Route>
        <Route path="konfiguracja" element={<Navigate to="/kategorie" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
