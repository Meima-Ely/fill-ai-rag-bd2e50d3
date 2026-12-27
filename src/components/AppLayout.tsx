import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Moon, Sun, LogOut, Languages } from "lucide-react";

import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { AppSidebar } from "@/components/AppSidebar";
import { useTheme } from "@/hooks/useTheme";
import { useAuth } from "@/hooks/useAuth";
import { LangProvider, useLang } from "@/hooks/useLang";
import { texts } from "@/i18n/app";
import { DomTranslator } from "@/i18n/DomTranslator";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

function Breadcrumb() {
  const { pathname } = useLocation();
  const { lang } = useLang();
  const T = texts(lang);
  const segs = pathname.split("/").filter(Boolean);
  const trail = segs.length === 0 ? [T.routes[""]] : ["FillAI", ...segs.map((s) => T.routes[s] ?? s)];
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

function Shell() {
  const { theme, toggle } = useTheme();
  const { lang, toggle: toggleLang, dir } = useLang();
  const T = texts(lang);

  return (
    <SidebarProvider>
      <DomTranslator active={lang === "ar"} />
      <div dir={dir} lang={lang} className={cn("flex min-h-screen w-full", lang === "ar" && "font-arabic")}>
        <AppSidebar />
        <div className="flex flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b border-border bg-background/80 px-4 backdrop-blur">
            <SidebarTrigger className="rtl:rotate-180" />
            <Breadcrumb />
            <div className="ms-auto flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={toggleLang}
                className={cn("gap-1.5", lang === "fr" && "font-arabic")}
                aria-label="FR / عربي"
              >
                <Languages className="h-4 w-4" />
                {T.switchTo}
              </Button>
              <Button variant="ghost" size="icon" onClick={toggle} aria-label={T.theme}>
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <Button variant="ghost" size="icon" onClick={() => supabase.auth.signOut()} aria-label={T.logout}>
                <LogOut className="h-4 w-4 rtl:rotate-180" />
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

export default function AppLayout() {
  const { session, loading } = useAuth();

  if (loading) return null;
  if (!session) return <Navigate to="/auth" replace />;

  return (
    <LangProvider>
      <Shell />
    </LangProvider>
  );
}
