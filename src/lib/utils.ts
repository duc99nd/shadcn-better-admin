import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function getInitials(name: string | null | undefined, email?: string | null): string {
  const source = (name ?? "").trim() || (email ?? "").trim();
  if (!source) return "U";

  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 1) {
    return (parts[0] ?? "U").slice(0, 2).toUpperCase();
  }
  const first = parts[0]?.[0] ?? "";
  const second = parts[1]?.[0] ?? "";
  return `${first}${second}`.toUpperCase() || "U";
}

export function formatRelativeTime(input: Date | string | number): string {
  const date = input instanceof Date ? input : new Date(input);
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.round(diffMs / 1000);

  if (diffSec < 45) return "just now";
  if (diffSec < 3600) {
    const mins = Math.max(1, Math.floor(diffSec / 60));
    return `${mins}m ago`;
  }
  if (diffSec < 86400) {
    const hours = Math.floor(diffSec / 3600);
    return `${hours}h ago`;
  }
  const days = Math.floor(diffSec / 86400);
  if (days < 30) {
    return `${days}d ago`;
  }
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(input: Date | string | number): string {
  const date = input instanceof Date ? input : new Date(input);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function parseUserAgent(ua: string | null | undefined): {
  browser: string;
  os: string;
  deviceType: "desktop" | "mobile" | "unknown";
} {
  if (!ua) {
    return { browser: "Unknown browser", os: "Unknown OS", deviceType: "unknown" };
  }

  let browser = "Browser";
  if (ua.includes("Edg/")) browser = "Edge";
  else if (ua.includes("Chrome/") && !ua.includes("Edg/")) browser = "Chrome";
  else if (ua.includes("Firefox/")) browser = "Firefox";
  else if (ua.includes("Safari/") && !ua.includes("Chrome/")) browser = "Safari";
  else if (ua.includes("curl/")) browser = "curl";

  let os = "Unknown OS";
  let deviceType: "desktop" | "mobile" | "unknown" = "desktop";
  if (ua.includes("iPhone") || ua.includes("iPad")) {
    os = ua.includes("iPad") ? "iPadOS" : "iOS";
    deviceType = "mobile";
  } else if (ua.includes("Android")) {
    os = "Android";
    deviceType = "mobile";
  } else if (ua.includes("Mac OS X")) {
    os = "macOS";
  } else if (ua.includes("Windows")) {
    os = "Windows";
  } else if (ua.includes("Linux")) {
    os = "Linux";
  }

  return { browser, os, deviceType };
}
