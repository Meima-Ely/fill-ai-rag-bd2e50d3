import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Moon, Sun, LogOut } from "lucide-react";

import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { AppSidebar } from "@/components/AppSidebar";
import { useTheme } from "@/hooks/useTheme";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

const ROUTE_LABELS: Record<string, string> = {
  "": "Tableau de bord",
  dashboard: "Tableau de bord",
  create: "Créer",
  upload: "Téléverser & Remplir",
  documents: "Documents",
  rag: "Base de connaissances",
  workspace: "Espace de travail",
  brand: "Marque",
  team: "Équipe",
  settings: "Paramètres",
  connectors: "Connecteurs",
  sign: "Signer",
};

function Breadcrumb() {
  const { pathname } = useLocation();
  const segs = pathname.split("/").filter(Boolean);
  const trail = segs.length === 0 ? ["Tableau de bord"] : ["FillAI", ...segs.map((s) => ROUTE_LABELS[s] ?? s)];
  return (
    <nav className="text-sm text-muted-foreground">
      {trail.map((s, i) => (
        <span key={i}>
          {i > 0 && <span className="mx-2 text-muted-foreground/50">/</span>}
          <span className={i === trail.length - 1 ? "text-foreground font-medium" : ""}>{s}</span>
        </span>
      ))}
    </nav>
  );
}

export default function AppLayout() {
  const { theme, toggle } = useTheme();
  const { session, loading } = useAuth();

  if (loading) return null;
  if (!session) return <Navigate to="/auth" replace />;

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <AppSidebar />
        <div className="flex flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b border-border bg-background/80 px-4 backdrop-blur">
            <SidebarTrigger />
            <Breadcrumb />
            <div className="ml-auto flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={toggle} aria-label="Changer de thème">
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <Button variant="ghost" size="icon" onClick={() => supabase.auth.signOut()} aria-label="Se déconnecter">
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </header>
          <main className="flex-1 p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
