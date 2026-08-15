import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./lib/AuthContext";
import SecurityBanToast from "./components/SecurityBanToast";
import ProtectedRoute from "./components/ProtectedRoute";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";

// Note: the admin dashboard is intentionally NOT part of this app. It lives
// in a fully separate project (../admin-frontend), served from a different
// domain/port, with its own authentication, its own JWT secret/audience,
// and an additional shared-secret + IP-allowlist gate on the backend. This
// app has no route, no code, and no bundle reference to it at all.
export default function App() {
  return (
    <AuthProvider>
      <SecurityBanToast />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </AuthProvider>
  );
}
