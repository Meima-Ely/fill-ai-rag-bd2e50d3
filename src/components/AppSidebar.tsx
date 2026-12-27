import {
  LayoutDashboard,
  FileUp,
  FileText,
  Database,
  Settings,
  Building2,
  Palette,
  Users,
  Plug,
  Sparkles,
  Wand2,
} from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useBrand } from "@/hooks/useBrand";
import { useLang } from "@/hooks/useLang";
import { texts } from "@/i18n/app";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";

const mainDefs = [
  { key: "dashboard", url: "/dashboard", icon: LayoutDashboard },
  { key: "create", url: "/create", icon: Wand2 },
  { key: "upload", url: "/upload", icon: FileUp },
  { key: "documents", url: "/documents", icon: FileText },
  { key: "rag", url: "/rag", icon: Database },
];

const settingsDefs = [
  { key: "workspace", url: "/workspace", icon: Building2 },
  { key: "brand", url: "/brand", icon: Palette },
  { key: "team", url: "/team", icon: Users },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const { lang } = useLang();
  const T = texts(lang);
  const mainItems = mainDefs.map((d) => ({ ...d, title: T.routes[d.key] }));
  const settingsItems = settingsDefs.map((d) => ({ ...d, title: T.routes[d.key] }));
  const collapsed = state === "collapsed";
  const { pathname } = useLocation();

  const isActive = (path: string) => (path === "/" ? pathname === "/" : pathname.startsWith(path));
  const settingsExpanded = settingsItems.some((i) => isActive(i.url));

  const linkCls = (active: boolean) =>
    `flex items-center gap-3 rounded-md px-2 py-2 transition-colors ${
      active
        ? "bg-primary/10 text-primary font-medium"
        : "text-sidebar-foreground hover:bg-sidebar-accent"
    }`;

  const { brand } = useBrand();
  const companyLabel = brand.company_name?.trim() || "v2";

  return (
    <Sidebar collapsible="icon" side={lang === "ar" ? "right" : "left"} dir={lang === "ar" ? "rtl" : "ltr"} className={lang === "ar" ? "font-arabic" : undefined}>
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-2 px-2 py-3">
          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-glow">
            <Sparkles className="h-4 w-4" />
            <span className="absolute -end-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent" />
          </div>
          {!collapsed && (
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-semibold">FillAI</span>
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {companyLabel}
              </span>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{T.groupMain}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {mainItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={isActive(item.url)} tooltip={item.title}>
                    <NavLink to={item.url} end={item.url === "/"} className={linkCls(isActive(item.url))}>
                      <item.icon className="h-4 w-4" />
                      {!collapsed && <span>{item.title}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>{T.groupSettings}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={settingsExpanded}
                  tooltip={T.groupSettings}
                  className={linkCls(settingsExpanded)}
                >
                  <Settings className="h-4 w-4" />
                  {!collapsed && <span>{T.groupSettings}</span>}
                </SidebarMenuButton>
                {!collapsed && (
                  <SidebarMenuSub>
                    {settingsItems.map((item) => (
                      <SidebarMenuSubItem key={item.title}>
                        <SidebarMenuSubButton asChild isActive={isActive(item.url)}>
                          <NavLink to={item.url} className={linkCls(isActive(item.url))}>
                            <item.icon className="h-4 w-4" />
                            <span>{item.title}</span>
                          </NavLink>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                )}
                {collapsed &&
                  settingsItems.map((item) => (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton asChild isActive={isActive(item.url)} tooltip={item.title}>
                        <NavLink to={item.url} className={linkCls(isActive(item.url))}>
                          <item.icon className="h-4 w-4" />
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
