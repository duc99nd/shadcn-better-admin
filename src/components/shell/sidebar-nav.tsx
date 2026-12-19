"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { isNavItemActive, NAV_GROUPS } from "@/lib/navigation";
import { normalizeRole, ROLE_META } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/brand-mark";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export interface ShellUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  twoFactorEnabled: boolean;
}

interface SidebarNavProps {
  user: ShellUser;
  collapsed?: boolean;
  onNavigate?: () => void;
}

export function SidebarNav({ user, collapsed = false, onNavigate }: SidebarNavProps) {
  const pathname = usePathname();
  const role = normalizeRole(user.role);
  const roleMeta = ROLE_META[role];

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-full flex-col bg-surface-subtle">
        <div
          className={cn(
            "flex h-14 shrink-0 items-center border-b border-border",
            collapsed ? "justify-center px-2" : "px-4"
          )}
        >
          <Link
            href="/dashboard"
            onClick={onNavigate}
            className="rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <BrandMark compact={collapsed} />
          </Link>
        </div>

        <nav
          aria-label="Primary sidebar navigation"
          className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4"
        >
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="space-y-1">
              {!collapsed && (
                <p className="px-2.5 pb-1 text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
                  {group.label}
                </p>
              )}

              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(pathname, item);
                  const linkNode = (
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-md text-[13px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        collapsed ? "mx-auto h-9 w-9 justify-center" : "h-9 px-2.5",
                        active
                          ? "bg-background text-foreground shadow-2xs ring-1 ring-border"
                          : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"
                      )}
                    >
                      {active && !collapsed && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 bottom-1.5 left-0 w-[2.5px] rounded-r-full bg-signal"
                        />
                      )}
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active
                            ? "text-signal"
                            : "text-muted-foreground group-hover:text-foreground"
                        )}
                      />
                      {!collapsed && <span className="truncate">{item.title}</span>}
                    </Link>
                  );

                  return (
                    <li key={item.href}>
                      {collapsed ? (
                        <Tooltip>
                          <TooltipTrigger asChild>{linkNode}</TooltipTrigger>
                          <TooltipContent side="right" className="font-medium">
                            {item.title}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        linkNode
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-border p-2.5">
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href="/dashboard/settings/security"
                  onClick={onNavigate}
                  aria-label={
                    user.twoFactorEnabled ? "2FA enabled" : "Enable two-factor authentication"
                  }
                  className={cn(
                    "mx-auto flex h-9 w-9 items-center justify-center rounded-md border transition-colors",
                    user.twoFactorEnabled
                      ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
                      : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                  )}
                >
                  {user.twoFactorEnabled ? (
                    <ShieldCheck className="h-4 w-4" />
                  ) : (
                    <ShieldAlert className="h-4 w-4" />
                  )}
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">
                {user.twoFactorEnabled ? "2FA active" : "2FA not enabled — configure now"}
              </TooltipContent>
            </Tooltip>
          ) : (
            <Link
              href="/dashboard/settings/security"
              onClick={onNavigate}
              className="block rounded-md border border-border bg-background p-2.5 transition-colors hover:bg-accent/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">Access Posture</span>
                <Badge variant={roleMeta.badgeVariant}>{roleMeta.label}</Badge>
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-[11.5px]">
                {user.twoFactorEnabled ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-success-fg)]" />
                    <span className="text-muted-foreground">2FA TOTP protected</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-3.5 w-3.5 text-[var(--status-warning-fg)]" />
                    <span className="text-[var(--status-warning-fg)]">Enable 2FA protection</span>
                  </>
                )}
              </div>
            </Link>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}
