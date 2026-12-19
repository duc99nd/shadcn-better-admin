"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Eye, Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { normalizeRole, ROLE_META } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { CommandPalette } from "@/components/shell/command-palette";
import { SidebarNav, type ShellUser } from "@/components/shell/sidebar-nav";
import { Topbar } from "@/components/shell/topbar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

export type DisplayDensity = "comfortable" | "compact";

export interface ImpersonationState {
  impersonatedById: string;
  impersonatedByEmail: string | null;
}

interface DensityContextValue {
  density: DisplayDensity;
  setDensity: (next: DisplayDensity) => void;
}

const DensityContext = React.createContext<DensityContextValue>({
  density: "comfortable",
  setDensity: () => {},
});

export function useDisplayDensity(): DensityContextValue {
  return React.useContext(DensityContext);
}

interface AdminShellProps {
  user: ShellUser;
  impersonation: ImpersonationState | null;
  initialDensity: DisplayDensity;
  initialSidebarCollapsed: boolean;
  children: React.ReactNode;
}

export function AdminShell({
  user,
  impersonation,
  initialDensity,
  initialSidebarCollapsed,
  children,
}: AdminShellProps) {
  const router = useRouter();
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(initialSidebarCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [commandOpen, setCommandOpen] = React.useState(false);
  const [density, setDensityState] = React.useState<DisplayDensity>(initialDensity);
  const [stoppingImpersonation, setStoppingImpersonation] = React.useState(false);

  React.useEffect(() => {
    document.documentElement.dataset.density = density;
  }, [density]);

  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function handleToggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      document.cookie = `sba_sidebar_collapsed=${next ? "1" : "0"}; path=/; max-age=31536000; SameSite=Lax`;
      return next;
    });
  }

  const updateDensity = React.useCallback((next: DisplayDensity) => {
    setDensityState(next);
    document.documentElement.dataset.density = next;
  }, []);

  async function handleToggleDensityQuick() {
    const previous = density;
    const next: DisplayDensity = density === "compact" ? "comfortable" : "compact";
    updateDensity(next);
    try {
      const response = await fetch("/api/profile/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ density: next }),
      });
      if (!response.ok) {
        updateDensity(previous);
        toast.error("Failed to save display density preference.");
        return;
      }
      toast.success(`Display density set to ${next}.`);
    } catch {
      updateDensity(previous);
      toast.error("Failed to save display density preference.");
    }
  }

  async function handleStopImpersonating() {
    setStoppingImpersonation(true);
    try {
      const result = await authClient.admin.stopImpersonating();
      if (result.error) {
        toast.error(result.error.message ?? "Failed to stop impersonating.");
        setStoppingImpersonation(false);
        return;
      }
      toast.success("Returned to administrator session.");
      router.push("/dashboard/users");
      router.refresh();
    } catch {
      toast.error("Network error while ending impersonation.");
      setStoppingImpersonation(false);
    }
  }

  const roleLabel = ROLE_META[normalizeRole(user.role)].label;

  return (
    <DensityContext.Provider value={{ density, setDensity: updateDensity }}>
      <div data-density={density} className="flex min-h-screen flex-col bg-background">
        {impersonation && (
          <div
            role="status"
            aria-live="polite"
            className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-2 text-xs text-[var(--status-warning-fg)] lg:px-6"
          >
            <div className="flex items-center gap-2">
              <Eye className="h-3.5 w-3.5 shrink-0" />
              <span>
                Viewing as <strong className="font-semibold">{user.name}</strong>{" "}
                <span className="font-mono">({user.email})</span> · Role:{" "}
                <strong className="font-semibold">{roleLabel}</strong>
                {impersonation.impersonatedByEmail && (
                  <span className="hidden opacity-85 md:inline">
                    {" "}
                    · Started by{" "}
                    <span className="font-mono">{impersonation.impersonatedByEmail}</span>
                  </span>
                )}
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={stoppingImpersonation}
              onClick={() => void handleStopImpersonating()}
              className="h-7 border-[var(--status-warning-border)] bg-background px-2.5 text-xs text-foreground hover:bg-accent"
            >
              {stoppingImpersonation ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              Stop impersonating
            </Button>
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          <aside
            className={cn(
              "hidden shrink-0 border-r border-border transition-[width] duration-150 lg:sticky lg:top-0 lg:block lg:h-screen",
              sidebarCollapsed ? "w-16" : "w-[248px]"
            )}
          >
            <SidebarNav user={user} collapsed={sidebarCollapsed} />
          </aside>

          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetContent side="left" className="w-[264px] p-0">
              <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
              <SidebarNav user={user} onNavigate={() => setMobileMenuOpen(false)} />
            </SheetContent>
          </Sheet>

          <div className="flex min-w-0 flex-1 flex-col">
            <Topbar
              user={user}
              sidebarCollapsed={sidebarCollapsed}
              onToggleSidebar={handleToggleSidebar}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              onOpenCommandPalette={() => setCommandOpen(true)}
            />

            <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 lg:px-6 lg:py-6">
              {children}
            </main>
          </div>
        </div>

        <CommandPalette
          open={commandOpen}
          onOpenChange={setCommandOpen}
          userRole={user.role}
          density={density}
          onToggleDensity={handleToggleDensityQuick}
        />
      </div>
    </DensityContext.Provider>
  );
}
