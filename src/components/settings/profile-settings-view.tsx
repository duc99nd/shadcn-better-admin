"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Monitor, Moon, Rows2, Rows3, Sun, X } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { useIsClient } from "@/hooks/use-is-client";
import { normalizeRole, ROLE_META } from "@/lib/permissions";
import { cn, formatDateTime, getInitials } from "@/lib/utils";
import { useDisplayDensity, type DisplayDensity } from "@/components/shell/admin-shell";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ProfileSettingsViewProps {
  initialProfile: {
    name: string;
    email: string;
    image: string | null;
    role: string;
    createdAt: string;
  };
}

const THEME_OPTIONS = [
  {
    id: "light",
    label: "Light",
    description: "Pure white canvas with subtle zinc chrome.",
    icon: Sun,
  },
  {
    id: "dark",
    label: "Dark",
    description: "Obsidian charcoal surface tuned for low-light focus.",
    icon: Moon,
  },
  {
    id: "system",
    label: "System",
    description: "Automatically match your operating system theme.",
    icon: Monitor,
  },
] as const;

const DENSITY_OPTIONS: Array<{
  id: DisplayDensity;
  label: string;
  description: string;
  rowSpec: string;
  icon: typeof Rows2;
}> = [
  {
    id: "comfortable",
    label: "Comfortable",
    description: "Balanced whitespace with 44px table rows and 20px card padding.",
    rowSpec: "44px rows · default",
    icon: Rows2,
  },
  {
    id: "compact",
    label: "Compact",
    description: "High-density layout with 34px table rows for security & ops queues.",
    rowSpec: "34px rows · dense",
    icon: Rows3,
  },
];

export function ProfileSettingsView({ initialProfile }: ProfileSettingsViewProps) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { density, setDensity } = useDisplayDensity();

  const mounted = useIsClient();
  const [name, setName] = React.useState(initialProfile.name);
  const [image, setImage] = React.useState(initialProfile.image ?? "");
  const [savingProfile, setSavingProfile] = React.useState(false);
  const [savingDensity, setSavingDensity] = React.useState(false);

  const roleMeta = ROLE_META[normalizeRole(initialProfile.role)];
  const profileDirty =
    name.trim() !== initialProfile.name || image.trim() !== (initialProfile.image ?? "");

  async function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim().length < 2) {
      toast.error("Display name must be at least 2 characters.");
      return;
    }

    setSavingProfile(true);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          image: image.trim(),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Could not save profile.");
        return;
      }

      toast.success("Profile updated.");
      router.refresh();
    } catch {
      toast.error("Network error while saving profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSelectDensity(next: DisplayDensity) {
    if (next === density || savingDensity) return;

    const previous = density;
    setDensity(next);
    setSavingDensity(true);
    try {
      const response = await fetch("/api/profile/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ density: next }),
      });
      if (!response.ok) {
        setDensity(previous);
        toast.error("Failed to save display density preference.");
        return;
      }
      toast.success(`Display density set to ${next}.`);
    } catch {
      setDensity(previous);
      toast.error("Network error while saving display density.");
    } finally {
      setSavingDensity(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Profile & Preferences"
        description="Customize your account identity, color theme, and dashboard information density."
      />

      {/* Profile Identity */}
      <Card>
        <CardHeader>
          <CardTitle>Profile Identity</CardTitle>
          <CardDescription>
            Displayed across the Topbar, Users directory, and Security Audit Logs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="max-w-xl space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <Avatar className="h-14 w-14 border border-border">
                {image.trim() && <AvatarImage src={image.trim()} alt={name} />}
                <AvatarFallback className="text-base font-medium">
                  {getInitials(name, initialProfile.email)}
                </AvatarFallback>
              </Avatar>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-foreground">
                    {name || initialProfile.name}
                  </p>
                  <Badge variant={roleMeta.badgeVariant}>{roleMeta.label}</Badge>
                </div>
                <p className="font-mono text-xs text-muted-foreground">{initialProfile.email}</p>
                <p className="text-xs text-muted-foreground">
                  Member since {formatDateTime(initialProfile.createdAt)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="profile-name">Display name</Label>
                <Input
                  id="profile-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={savingProfile}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profile-email">Email address</Label>
                <Input
                  id="profile-email"
                  value={initialProfile.email}
                  disabled
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="profile-avatar">Avatar URL (optional)</Label>
                {image && (
                  <button
                    type="button"
                    onClick={() => setImage("")}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                    Clear
                  </button>
                )}
              </div>
              <Input
                id="profile-avatar"
                type="url"
                placeholder="https://avatars.githubusercontent.com/u/..."
                value={image}
                onChange={(e) => setImage(e.target.value)}
                disabled={savingProfile}
              />
              <p className="text-xs text-muted-foreground">
                Leave empty to use high-contrast monogram initials automatically.
              </p>
            </div>

            <Button type="submit" size="sm" disabled={savingProfile || !profileDirty}>
              {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save profile
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Appearance & Theme */}
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>
            Both Light and Dark themes follow WCAG 2.2 AA contrast tokens without decorative
            gradients.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {THEME_OPTIONS.map((option) => {
              const Icon = option.icon;
              const active = mounted && theme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setTheme(option.id)}
                  className={cn(
                    "flex flex-col items-start gap-2 rounded-md border p-3.5 text-left transition-colors",
                    active
                      ? "border-signal bg-surface-subtle ring-1 ring-signal"
                      : "border-border hover:bg-accent/40"
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-foreground">
                      <Icon className="h-4 w-4" />
                    </span>
                    {active && <Check className="h-4 w-4 text-signal" />}
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-[13px] font-medium text-foreground">{option.label}</p>
                    <p className="text-xs text-muted-foreground">{option.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Display Density */}
      <Card>
        <CardHeader>
          <CardTitle>Interface Density</CardTitle>
          <CardDescription>
            Adjust table row height and card spacing across the entire admin console. Saved per
            account in SQLite.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {DENSITY_OPTIONS.map((option) => {
              const Icon = option.icon;
              const active = density === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={savingDensity}
                  onClick={() => void handleSelectDensity(option.id)}
                  className={cn(
                    "flex flex-col items-start gap-2.5 rounded-md border p-4 text-left transition-colors",
                    active
                      ? "border-signal bg-surface-subtle ring-1 ring-signal"
                      : "border-border hover:bg-accent/40"
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-foreground" />
                      <span className="text-[13px] font-medium text-foreground">
                        {option.label}
                      </span>
                    </div>
                    <Badge variant={active ? "info" : "secondary"}>{option.rowSpec}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{option.description}</p>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
