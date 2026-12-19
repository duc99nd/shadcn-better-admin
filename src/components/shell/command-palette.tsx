"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LogOut, Monitor, Moon, Rows3, Sun, UserPlus } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { ALL_NAV_ITEMS } from "@/lib/navigation";
import { canManageUsers } from "@/lib/permissions";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userRole: string;
  density: "comfortable" | "compact";
  onToggleDensity: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  userRole,
  density,
  onToggleDensity,
}: CommandPaletteProps) {
  const router = useRouter();
  const { setTheme } = useTheme();
  const isAdmin = canManageUsers(userRole);

  function runAndClose(action: () => void) {
    onOpenChange(false);
    action();
  }

  async function handleSignOut() {
    onOpenChange(false);
    try {
      const result = await authClient.signOut();
      if (result?.error) {
        toast.error(result.error.message ?? "Failed to sign out.");
        return;
      }
      toast.success("Signed out.");
      router.push("/sign-in");
      router.refresh();
    } catch {
      toast.error("Unable to sign out right now. Please try again.");
    }
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Type a command or navigate..." />
      <CommandList>
        <CommandEmpty>No matching commands found.</CommandEmpty>

        <CommandGroup heading="Navigation">
          {ALL_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.href}
                value={`${item.title} ${item.description}`}
                onSelect={() => runAndClose(() => router.push(item.href))}
              >
                <Icon className="h-4 w-4 text-muted-foreground" />
                <div className="flex flex-col">
                  <span>{item.title}</span>
                  <span className="text-[11.5px] text-muted-foreground">{item.description}</span>
                </div>
              </CommandItem>
            );
          })}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Quick Actions">
          {isAdmin && (
            <CommandItem
              value="Create new user invite add member"
              onSelect={() => runAndClose(() => router.push("/dashboard/users?action=create"))}
            >
              <UserPlus className="h-4 w-4 text-muted-foreground" />
              <span>Create new user</span>
              <CommandShortcut>Admin</CommandShortcut>
            </CommandItem>
          )}
          <CommandItem
            value="Toggle display density compact comfortable"
            onSelect={() => runAndClose(onToggleDensity)}
          >
            <Rows3 className="h-4 w-4 text-muted-foreground" />
            <span>Switch to {density === "compact" ? "Comfortable" : "Compact"} density</span>
          </CommandItem>
          <CommandItem
            value="Switch to Light theme"
            onSelect={() => runAndClose(() => setTheme("light"))}
          >
            <Sun className="h-4 w-4 text-muted-foreground" />
            <span>Theme: Light</span>
          </CommandItem>
          <CommandItem
            value="Switch to Dark theme"
            onSelect={() => runAndClose(() => setTheme("dark"))}
          >
            <Moon className="h-4 w-4 text-muted-foreground" />
            <span>Theme: Dark</span>
          </CommandItem>
          <CommandItem
            value="Switch to System theme"
            onSelect={() => runAndClose(() => setTheme("system"))}
          >
            <Monitor className="h-4 w-4 text-muted-foreground" />
            <span>Theme: System</span>
          </CommandItem>
          <CommandItem value="Sign out logout end session" onSelect={handleSignOut}>
            <LogOut className="h-4 w-4 text-muted-foreground" />
            <span>Sign out</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
