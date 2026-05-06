import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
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
import Connectors from "./pages/Connectors";
import Auth from "./pages/Auth";
import Sign from "./pages/Sign";
import Invite from "./pages/Invite";
import NotFound from "./pages/NotFound";
import ApiDocs from "./pages/ApiDocs";
import Landing from "./pages/Landing";
import ResetPassword from "./pages/ResetPassword";
import McpDocs from "./pages/McpDocs";
import CheckoutReturn from "./pages/CheckoutReturn";
import Pricing from "./pages/Pricing";
import Unsubscribe from "./pages/Unsubscribe";
import { PaymentTestModeBanner } from "./components/PaymentTestModeBanner";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <PaymentTestModeBanner />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/checkout/return" element={<CheckoutReturn />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/sign/:token" element={<Sign />} />
          <Route path="/unsubscribe" element={<Unsubscribe />} />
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
            <Route path="/settings/connectors" element={<Connectors />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
