import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";

import AppLayout from "@/components/AppLayout";
import Dashboard from "./pages/Dashboard";
import Upload from "./pages/Upload";
import Create from "./pages/Create";
import Documents from "./pages/Documents";
import Rag from "./pages/Rag";
import Workspace from "./pages/Workspace";
import Brand from "./pages/Brand";
import Team from "./pages/Team";
import Auth from "./pages/Auth";
import Sign from "./pages/Sign";
import Invite from "./pages/Invite";
import NotFound from "./pages/NotFound";
import ApiDocs from "./pages/ApiDocs";
import Landing from "./pages/Landing";
import { useAuth } from "@/hooks/useAuth";

// Connecté : tableau de bord directement. Pas connecté : page d'accueil.
function HomeRoute() {
  const { session, loading } = useAuth();
  if (loading) return null;
  return session ? <Navigate to="/dashboard" replace /> : <Landing />;
}
import ResetPassword from "./pages/ResetPassword";
import McpDocs from "./pages/McpDocs";
import Pricing from "./pages/Pricing";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/sign/:token" element={<Sign />} />
          <Route path="/invite/:token" element={<Invite />} />
          <Route path="/docs/api" element={<ApiDocs />} />
          <Route path="/docs/mcp" element={<McpDocs />} />
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/upload" element={<Upload />} />
            <Route path="/create" element={<Create />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/rag" element={<Rag />} />
            <Route path="/workspace" element={<Workspace />} />
            <Route path="/brand" element={<Brand />} />
            <Route path="/team" element={<Team />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
