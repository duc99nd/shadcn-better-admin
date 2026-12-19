import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { closeDb, db } from "./index";
import { account, auditLog, project, session, user, userPreference } from "./schema";
import { DEMO_ADMIN } from "../lib/demo";
import type { AppRole } from "../lib/permissions";
import { assertSeedAllowed } from "../lib/seed-guard";

interface SeedUserSpec {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  twoFactorEnabled: boolean;
  emailVerified: boolean;
  banned?: boolean;
  banReason?: string;
  daysAgo: number;
}

const SAMPLE_USERS: SeedUserSpec[] = [
  {
    id: "seed-user-01",
    name: "Maya Chen",
    email: "maya.chen@acme.dev",
    role: "admin",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 28,
  },
  {
    id: "seed-user-02",
    name: "Liam O'Connor",
    email: "liam.oconnor@acme.dev",
    role: "admin",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 26,
  },
  {
    id: "seed-user-03",
    name: "Priya Nair",
    email: "priya.nair@acme.dev",
    role: "admin",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 24,
  },
  {
    id: "seed-user-04",
    name: "Daniel Kim",
    email: "daniel.kim@acme.dev",
    role: "editor",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 23,
  },
  {
    id: "seed-user-05",
    name: "Sofia Martinez",
    email: "sofia.martinez@acme.dev",
    role: "editor",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 21,
  },
  {
    id: "seed-user-06",
    name: "Marcus Vance",
    email: "marcus.vance@acme.dev",
    role: "editor",
    twoFactorEnabled: false,
    emailVerified: true,
    daysAgo: 20,
  },
  {
    id: "seed-user-07",
    name: "Hana Takahashi",
    email: "hana.takahashi@acme.dev",
    role: "editor",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 18,
  },
  {
    id: "seed-user-08",
    name: "Noah Lindqvist",
    email: "noah.lindqvist@acme.dev",
    role: "editor",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 17,
  },
  {
    id: "seed-user-09",
    name: "Claire Dubois",
    email: "claire.dubois@acme.dev",
    role: "editor",
    twoFactorEnabled: false,
    emailVerified: true,
    daysAgo: 15,
  },
  {
    id: "seed-user-10",
    name: "Ethan Brooks",
    email: "ethan.brooks@acme.dev",
    role: "editor",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 13,
  },
  {
    id: "seed-user-11",
    name: "Ananya Patel",
    email: "ananya.patel@acme.dev",
    role: "editor",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 12,
  },
  {
    id: "seed-user-12",
    name: "Lucas Ferreira",
    email: "lucas.ferreira@acme.dev",
    role: "editor",
    twoFactorEnabled: false,
    emailVerified: true,
    banned: true,
    banReason: "Repeated failed token escalation attempts",
    daysAgo: 11,
  },
  {
    id: "seed-user-13",
    name: "Minh Nguyen",
    email: "minh.nguyen@acme.dev",
    role: "viewer",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 10,
  },
  {
    id: "seed-user-14",
    name: "Olivia Wright",
    email: "olivia.wright@acme.dev",
    role: "viewer",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 9,
  },
  {
    id: "seed-user-15",
    name: "Jonas Weber",
    email: "jonas.weber@acme.dev",
    role: "viewer",
    twoFactorEnabled: false,
    emailVerified: true,
    daysAgo: 8,
  },
  {
    id: "seed-user-16",
    name: "Aisha Al-Mansoor",
    email: "aisha.almansoor@acme.dev",
    role: "viewer",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 7,
  },
  {
    id: "seed-user-17",
    name: "Victor Morales",
    email: "victor.morales@acme.dev",
    role: "viewer",
    twoFactorEnabled: false,
    emailVerified: false,
    banned: true,
    banReason: "Departed contractor — access revoked per offboarding policy",
    daysAgo: 6,
  },
  {
    id: "seed-user-18",
    name: "Grace Park",
    email: "grace.park@acme.dev",
    role: "viewer",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 5,
  },
  {
    id: "seed-user-19",
    name: "Owen Gallagher",
    email: "owen.gallagher@acme.dev",
    role: "viewer",
    twoFactorEnabled: false,
    emailVerified: true,
    daysAgo: 5,
  },
  {
    id: "seed-user-20",
    name: "Yuki Sato",
    email: "yuki.sato@acme.dev",
    role: "viewer",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 4,
  },
  {
    id: "seed-user-21",
    name: "Chloe Bennett",
    email: "chloe.bennett@acme.dev",
    role: "viewer",
    twoFactorEnabled: false,
    emailVerified: true,
    daysAgo: 3,
  },
  {
    id: "seed-user-22",
    name: "Mateo Silva",
    email: "mateo.silva@acme.dev",
    role: "viewer",
    twoFactorEnabled: false,
    emailVerified: false,
    banned: true,
    banReason: "Compromised credential alert from external threat feed",
    daysAgo: 3,
  },
  {
    id: "seed-user-23",
    name: "Nadia Kowalski",
    email: "nadia.kowalski@acme.dev",
    role: "viewer",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 2,
  },
  {
    id: "seed-user-24",
    name: "Samuel Mensah",
    email: "samuel.mensah@acme.dev",
    role: "viewer",
    twoFactorEnabled: false,
    emailVerified: true,
    daysAgo: 1,
  },
  {
    id: "seed-user-25",
    name: "Elena Popescu",
    email: "elena.popescu@acme.dev",
    role: "viewer",
    twoFactorEnabled: true,
    emailVerified: true,
    daysAgo: 0,
  },
];

const USER_AGENTS = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Edge/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
];

const RFC5737_IPS = [
  "203.0.113.14",
  "203.0.113.42",
  "198.51.100.27",
  "198.51.100.89",
  "192.0.2.63",
  "192.0.2.118",
];

interface SeedAuditSpec {
  action: string;
  category: "auth" | "security" | "users" | "session" | "profile";
  severity: "info" | "warning" | "critical";
  actorIdx: number; // -1 = Demo Admin, 0..24 = SAMPLE_USERS[idx]
  targetType?: string;
  targetUserIdx?: number;
  hoursAgo: number;
  metadata: Record<string, unknown>;
}

const SAMPLE_AUDIT_EVENTS: SeedAuditSpec[] = [
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: -1,
    targetType: "session",
    hoursAgo: 1,
    metadata: { method: "email", mfaVerified: false },
  },
  {
    action: "user.role_updated",
    category: "users",
    severity: "warning",
    actorIdx: -1,
    targetType: "user",
    targetUserIdx: 3,
    hoursAgo: 3,
    metadata: { previousRole: "viewer", role: "editor", reason: "Promoted to Ops lead" },
  },
  {
    action: "security.2fa_enabled",
    category: "security",
    severity: "info",
    actorIdx: 24,
    targetType: "account",
    hoursAgo: 4,
    metadata: { method: "totp", backupCodesGenerated: 8 },
  },
  {
    action: "auth.sign_in_failed",
    category: "auth",
    severity: "warning",
    actorIdx: 21,
    hoursAgo: 6,
    metadata: { method: "email", reason: "invalid_password", attemptCount: 3 },
  },
  {
    action: "user.banned",
    category: "users",
    severity: "critical",
    actorIdx: 0,
    targetType: "user",
    targetUserIdx: 21,
    hoursAgo: 7,
    metadata: { banReason: "Compromised credential alert from external threat feed" },
  },
  {
    action: "session.revoked_others",
    category: "session",
    severity: "warning",
    actorIdx: 1,
    targetType: "session",
    hoursAgo: 9,
    metadata: { revokedCount: 2 },
  },
  {
    action: "user.created",
    category: "users",
    severity: "info",
    actorIdx: -1,
    targetType: "user",
    targetUserIdx: 24,
    hoursAgo: 11,
    metadata: { role: "viewer", invitedBy: "admin" },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 0,
    targetType: "session",
    hoursAgo: 13,
    metadata: { method: "email", mfaVerified: true },
  },
  {
    action: "security.password_changed",
    category: "security",
    severity: "warning",
    actorIdx: 4,
    targetType: "account",
    hoursAgo: 15,
    metadata: { revokeOtherSessions: true },
  },
  {
    action: "profile.updated",
    category: "profile",
    severity: "info",
    actorIdx: 6,
    targetType: "user",
    hoursAgo: 18,
    metadata: { fields: ["name", "density"] },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 2,
    targetType: "session",
    hoursAgo: 21,
    metadata: { method: "email", mfaVerified: true },
  },
  {
    action: "security.backup_codes_regenerated",
    category: "security",
    severity: "warning",
    actorIdx: 0,
    targetType: "account",
    hoursAgo: 26,
    metadata: { count: 8 },
  },
  {
    action: "user.created",
    category: "users",
    severity: "info",
    actorIdx: 1,
    targetType: "user",
    targetUserIdx: 23,
    hoursAgo: 29,
    metadata: { role: "viewer" },
  },
  {
    action: "auth.sign_in_failed",
    category: "auth",
    severity: "warning",
    actorIdx: 11,
    hoursAgo: 32,
    metadata: { method: "email", reason: "account_banned" },
  },
  {
    action: "session.revoked",
    category: "session",
    severity: "warning",
    actorIdx: -1,
    targetType: "session",
    hoursAgo: 36,
    metadata: { device: "Firefox on Linux" },
  },
  {
    action: "security.2fa_enabled",
    category: "security",
    severity: "info",
    actorIdx: 22,
    targetType: "account",
    hoursAgo: 42,
    metadata: { method: "totp" },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 7,
    targetType: "session",
    hoursAgo: 47,
    metadata: { method: "email", mfaVerified: true },
  },
  {
    action: "user.role_updated",
    category: "users",
    severity: "warning",
    actorIdx: 0,
    targetType: "user",
    targetUserIdx: 9,
    hoursAgo: 52,
    metadata: { previousRole: "viewer", role: "editor" },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 12,
    targetType: "session",
    hoursAgo: 58,
    metadata: { method: "email", mfaVerified: true },
  },
  {
    action: "user.created",
    category: "users",
    severity: "info",
    actorIdx: -1,
    targetType: "user",
    targetUserIdx: 20,
    hoursAgo: 64,
    metadata: { role: "viewer" },
  },
  {
    action: "security.2fa_disabled",
    category: "security",
    severity: "warning",
    actorIdx: 5,
    targetType: "account",
    hoursAgo: 71,
    metadata: { reason: "device_migration" },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 3,
    targetType: "session",
    hoursAgo: 78,
    metadata: { method: "email", mfaVerified: true },
  },
  {
    action: "user.unbanned",
    category: "users",
    severity: "info",
    actorIdx: -1,
    targetType: "user",
    targetUserIdx: 8,
    hoursAgo: 86,
    metadata: { ticket: "SEC-418" },
  },
  {
    action: "auth.sign_in_failed",
    category: "auth",
    severity: "warning",
    actorIdx: 16,
    hoursAgo: 94,
    metadata: { method: "email", reason: "invalid_password", attemptCount: 2 },
  },
  {
    action: "user.banned",
    category: "users",
    severity: "critical",
    actorIdx: 1,
    targetType: "user",
    targetUserIdx: 16,
    hoursAgo: 102,
    metadata: { banReason: "Departed contractor — access revoked per offboarding policy" },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 13,
    targetType: "session",
    hoursAgo: 112,
    metadata: { method: "email", mfaVerified: true },
  },
  {
    action: "security.2fa_enabled",
    category: "security",
    severity: "info",
    actorIdx: 19,
    targetType: "account",
    hoursAgo: 120,
    metadata: { method: "totp" },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: -1,
    targetType: "session",
    hoursAgo: 128,
    metadata: { method: "email" },
  },
  {
    action: "user.created",
    category: "users",
    severity: "info",
    actorIdx: 0,
    targetType: "user",
    targetUserIdx: 17,
    hoursAgo: 136,
    metadata: { role: "viewer" },
  },
  {
    action: "session.revoked",
    category: "session",
    severity: "warning",
    actorIdx: 2,
    targetType: "session",
    hoursAgo: 145,
    metadata: { device: "Safari on iOS" },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 10,
    targetType: "session",
    hoursAgo: 156,
    metadata: { method: "email", mfaVerified: true },
  },
  {
    action: "security.password_changed",
    category: "security",
    severity: "warning",
    actorIdx: 14,
    targetType: "account",
    hoursAgo: 168,
    metadata: { revokeOtherSessions: false },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 15,
    targetType: "session",
    hoursAgo: 180,
    metadata: { method: "email", mfaVerified: true },
  },
  {
    action: "user.role_updated",
    category: "users",
    severity: "warning",
    actorIdx: 2,
    targetType: "user",
    targetUserIdx: 10,
    hoursAgo: 194,
    metadata: { previousRole: "viewer", role: "editor" },
  },
  {
    action: "auth.sign_in_failed",
    category: "auth",
    severity: "warning",
    actorIdx: 5,
    hoursAgo: 205,
    metadata: { method: "email", reason: "invalid_password" },
  },
  {
    action: "security.2fa_enabled",
    category: "security",
    severity: "info",
    actorIdx: 15,
    targetType: "account",
    hoursAgo: 218,
    metadata: { method: "totp" },
  },
  {
    action: "user.banned",
    category: "users",
    severity: "critical",
    actorIdx: -1,
    targetType: "user",
    targetUserIdx: 11,
    hoursAgo: 230,
    metadata: { banReason: "Repeated failed token escalation attempts" },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 1,
    targetType: "session",
    hoursAgo: 244,
    metadata: { method: "email", mfaVerified: true },
  },
  {
    action: "user.bulk_updated",
    category: "users",
    severity: "warning",
    actorIdx: 0,
    targetType: "user",
    hoursAgo: 256,
    metadata: { operation: "role_sync", affectedCount: 3 },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 4,
    targetType: "session",
    hoursAgo: 270,
    metadata: { method: "email", mfaVerified: true },
  },
  {
    action: "security.2fa_enabled",
    category: "security",
    severity: "info",
    actorIdx: 7,
    targetType: "account",
    hoursAgo: 282,
    metadata: { method: "totp" },
  },
  {
    action: "auth.password_reset_requested",
    category: "auth",
    severity: "warning",
    actorIdx: 18,
    targetType: "user",
    hoursAgo: 294,
    metadata: { channel: "email" },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 8,
    targetType: "session",
    hoursAgo: 308,
    metadata: { method: "email" },
  },
  {
    action: "profile.updated",
    category: "profile",
    severity: "info",
    actorIdx: -1,
    targetType: "user",
    hoursAgo: 318,
    metadata: { fields: ["name"] },
  },
  {
    action: "auth.sign_in",
    category: "auth",
    severity: "info",
    actorIdx: 0,
    targetType: "session",
    hoursAgo: 326,
    metadata: { method: "email", mfaVerified: true },
  },
];

interface SeedProjectSpec {
  name: string;
  description: string | null;
  status: "active" | "paused" | "archived";
  /** Index into SAMPLE_USERS, -1 = Demo Admin, null = unassigned. */
  ownerIdx: number | null;
  createdDaysAgo: number;
  updatedDaysAgo: number;
}

// Deterministic demo projects (ids are `seed-project-NN` by array position).
const SAMPLE_PROJECTS: SeedProjectSpec[] = [
  {
    name: "Atlas Billing Migration",
    description:
      "Move invoicing from the legacy monolith to the new billing service with zero downtime.",
    status: "active",
    ownerIdx: 0,
    createdDaysAgo: 27,
    updatedDaysAgo: 1,
  },
  {
    name: "Customer Portal Redesign",
    description:
      "Refresh the self-service portal with the new design system and accessibility fixes.",
    status: "active",
    ownerIdx: 3,
    createdDaysAgo: 26,
    updatedDaysAgo: 2,
  },
  {
    name: "SSO Rollout",
    description: "Roll out SAML and OIDC single sign-on to enterprise tenants.",
    status: "active",
    ownerIdx: 1,
    createdDaysAgo: 25,
    updatedDaysAgo: 3,
  },
  {
    name: "Data Warehouse v2",
    description: "Consolidate analytics sources into a single columnar warehouse.",
    status: "active",
    ownerIdx: 2,
    createdDaysAgo: 24,
    updatedDaysAgo: 4,
  },
  {
    name: "Mobile App Beta",
    description: "Ship the iOS and Android beta to the early-access cohort.",
    status: "active",
    ownerIdx: 4,
    createdDaysAgo: 23,
    updatedDaysAgo: 1,
  },
  {
    name: "Audit Retention Policy",
    description: "Define and enforce retention windows for audit and session records.",
    status: "active",
    ownerIdx: -1,
    createdDaysAgo: 22,
    updatedDaysAgo: 5,
  },
  {
    name: "Partner API Gateway",
    description: "Rate-limited public API with per-partner keys and usage dashboards.",
    status: "active",
    ownerIdx: 6,
    createdDaysAgo: 21,
    updatedDaysAgo: 2,
  },
  {
    name: "Onboarding Checklist Revamp",
    description: "Guided first-run checklist to improve week-one activation.",
    status: "active",
    ownerIdx: 7,
    createdDaysAgo: 20,
    updatedDaysAgo: 6,
  },
  {
    name: "Observability Stack",
    description: "Unified tracing, metrics, and alerting across all services.",
    status: "active",
    ownerIdx: 5,
    createdDaysAgo: 19,
    updatedDaysAgo: 3,
  },
  {
    name: "Localization Pipeline",
    description: "Automate string extraction and translation sync for 8 locales.",
    status: "active",
    ownerIdx: 9,
    createdDaysAgo: 18,
    updatedDaysAgo: 7,
  },
  {
    name: "Search Relevance Tuning",
    description: null,
    status: "active",
    ownerIdx: 10,
    createdDaysAgo: 17,
    updatedDaysAgo: 4,
  },
  {
    name: "Zero-Trust Network Pilot",
    description: "Evaluate identity-aware proxies for internal tools.",
    status: "active",
    ownerIdx: 2,
    createdDaysAgo: 16,
    updatedDaysAgo: 8,
  },
  {
    name: "Legacy CRM Sunset",
    description: "Wind down the old CRM once the data export is validated.",
    status: "paused",
    ownerIdx: 3,
    createdDaysAgo: 15,
    updatedDaysAgo: 9,
  },
  {
    name: "Edge Caching Experiment",
    description: "Waiting on vendor pricing before expanding beyond the pilot region.",
    status: "paused",
    ownerIdx: 8,
    createdDaysAgo: 14,
    updatedDaysAgo: 10,
  },
  {
    name: "Usage-Based Pricing",
    description: "Paused pending the finance review of the metering model.",
    status: "paused",
    ownerIdx: 0,
    createdDaysAgo: 13,
    updatedDaysAgo: 11,
  },
  {
    name: "Chatbot Support Assistant",
    description: "Deflect tier-1 tickets; blocked on the privacy assessment.",
    status: "paused",
    ownerIdx: 12,
    createdDaysAgo: 12,
    updatedDaysAgo: 5,
  },
  {
    name: "Internal Wiki Migration",
    description: null,
    status: "paused",
    ownerIdx: null,
    createdDaysAgo: 11,
    updatedDaysAgo: 12,
  },
  {
    name: "Dark Mode Audit",
    description: "Contrast and token audit across every dashboard surface.",
    status: "paused",
    ownerIdx: 5,
    createdDaysAgo: 10,
    updatedDaysAgo: 6,
  },
  {
    name: "Q3 Compliance Review",
    description: "SOC 2 evidence collection and control mapping. Completed.",
    status: "archived",
    ownerIdx: 1,
    createdDaysAgo: 29,
    updatedDaysAgo: 14,
  },
  {
    name: "Website Rebrand",
    description: "Marketing site refresh shipped in the previous quarter.",
    status: "archived",
    ownerIdx: 4,
    createdDaysAgo: 28,
    updatedDaysAgo: 15,
  },
  {
    name: "Payments Provider Evaluation",
    description: "Vendor bake-off concluded; Stripe selected.",
    status: "archived",
    ownerIdx: 6,
    createdDaysAgo: 27,
    updatedDaysAgo: 16,
  },
  {
    name: "Hackathon Prototypes",
    description: "Collected demos from the autumn hackathon.",
    status: "archived",
    ownerIdx: null,
    createdDaysAgo: 26,
    updatedDaysAgo: 18,
  },
  {
    name: "Email Deliverability Audit",
    description: "SPF, DKIM, and DMARC alignment across sending domains.",
    status: "archived",
    ownerIdx: 2,
    createdDaysAgo: 25,
    updatedDaysAgo: 20,
  },
  {
    name: "Disaster Recovery Drill",
    description: "Annual failover exercise with runbook updates.",
    status: "active",
    ownerIdx: 5,
    createdDaysAgo: 9,
    updatedDaysAgo: 0,
  },
];

interface SeedProjectAuditSpec {
  action: "project.created" | "project.updated" | "project.deleted";
  severity: "info" | "warning";
  actorIdx: number; // -1 = Demo Admin
  /** Index into SAMPLE_PROJECTS, or null for a project that no longer exists (deleted). */
  projectIdx: number | null;
  hoursAgo: number;
  metadata: Record<string, unknown>;
}

const SAMPLE_PROJECT_AUDIT_EVENTS: SeedProjectAuditSpec[] = [
  {
    action: "project.created",
    severity: "info",
    actorIdx: 0,
    projectIdx: 0,
    hoursAgo: 640,
    metadata: { name: "Atlas Billing Migration", status: "active" },
  },
  {
    action: "project.created",
    severity: "info",
    actorIdx: 3,
    projectIdx: 1,
    hoursAgo: 620,
    metadata: { name: "Customer Portal Redesign", status: "active" },
  },
  {
    action: "project.updated",
    severity: "info",
    actorIdx: 3,
    projectIdx: 12,
    hoursAgo: 200,
    metadata: { changes: { status: { before: "active", after: "paused" } } },
  },
  {
    action: "project.updated",
    severity: "info",
    actorIdx: -1,
    projectIdx: 13,
    hoursAgo: 120,
    metadata: {
      changes: {
        status: { before: "active", after: "paused" },
        ownerId: { before: "seed-user-03", after: "seed-user-09" },
      },
    },
  },
  {
    action: "project.updated",
    severity: "info",
    actorIdx: 1,
    projectIdx: 18,
    hoursAgo: 90,
    metadata: { changes: { status: { before: "active", after: "archived" } } },
  },
  {
    action: "project.deleted",
    severity: "warning",
    actorIdx: -1,
    projectIdx: 21,
    hoursAgo: 30,
    metadata: { name: "Hackathon Prototypes (duplicate)", status: "archived", ownerId: null },
  },
];

async function seed() {
  assertSeedAllowed();
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const hourMs = 60 * 60 * 1000;

  const demoAdminPasswordHash = await hashPassword(DEMO_ADMIN.password);
  const sampleUserPasswordHash = await hashPassword("DemoUser1234!");

  // 1. Seed Demo Admin account (idempotent)
  const existingAdmin = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, DEMO_ADMIN.email))
    .limit(1);

  if (existingAdmin.length === 0) {
    const adminCreatedAt = new Date(now - 30 * dayMs);
    await db.insert(user).values({
      id: DEMO_ADMIN.id,
      name: DEMO_ADMIN.name,
      email: DEMO_ADMIN.email,
      emailVerified: true,
      image: null,
      role: DEMO_ADMIN.role,
      banned: false,
      banReason: null,
      banExpires: null,
      twoFactorEnabled: false,
      createdAt: adminCreatedAt,
      updatedAt: adminCreatedAt,
    });

    await db.insert(account).values({
      id: `seed-account-${DEMO_ADMIN.id}`,
      accountId: DEMO_ADMIN.id,
      providerId: "credential",
      userId: DEMO_ADMIN.id,
      password: demoAdminPasswordHash,
      createdAt: adminCreatedAt,
      updatedAt: adminCreatedAt,
    });

    await db
      .insert(userPreference)
      .values({
        userId: DEMO_ADMIN.id,
        density: "comfortable",
        updatedAt: adminCreatedAt,
      })
      .onConflictDoNothing();

    // Seed 2 realistic secondary sessions so Active Sessions management is immediately testable
    await db
      .insert(session)
      .values([
        {
          id: "seed-session-macos",
          userId: DEMO_ADMIN.id,
          token: "seed-demo-session-token-macos-workbench",
          ipAddress: "203.0.113.14",
          userAgent: USER_AGENTS[3] ?? USER_AGENTS[0]!,
          createdAt: new Date(now - 14 * hourMs),
          updatedAt: new Date(now - 2 * hourMs),
          expiresAt: new Date(now + 6 * dayMs),
        },
        {
          id: "seed-session-mobile",
          userId: DEMO_ADMIN.id,
          token: "seed-demo-session-token-ios-mobile",
          ipAddress: "198.51.100.27",
          userAgent: USER_AGENTS[4] ?? USER_AGENTS[0]!,
          createdAt: new Date(now - 38 * hourMs),
          updatedAt: new Date(now - 11 * hourMs),
          expiresAt: new Date(now + 5 * dayMs),
        },
      ])
      .onConflictDoNothing();
  }

  // 2. Seed 25 realistic team users (idempotent)
  let insertedUsers = 0;
  for (const spec of SAMPLE_USERS) {
    const existing = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, spec.email))
      .limit(1);

    if (existing.length > 0) {
      continue;
    }

    const createdAt = new Date(now - spec.daysAgo * dayMs - 2 * hourMs);
    await db.insert(user).values({
      id: spec.id,
      name: spec.name,
      email: spec.email,
      emailVerified: spec.emailVerified,
      image: null,
      role: spec.role,
      banned: Boolean(spec.banned),
      banReason: spec.banReason ?? null,
      banExpires: null,
      twoFactorEnabled: spec.twoFactorEnabled,
      createdAt,
      updatedAt: createdAt,
    });

    await db.insert(account).values({
      id: `seed-account-${spec.id}`,
      accountId: spec.id,
      providerId: "credential",
      userId: spec.id,
      password: sampleUserPasswordHash,
      createdAt,
      updatedAt: createdAt,
    });

    insertedUsers += 1;
  }

  // Seed 2 realistic active sessions for a sample editor (`seed-user-04`, 2FA enabled)
  // so `/dashboard/users/seed-user-04` immediately showcases active session revocation and 2FA controls.
  await db
    .insert(session)
    .values([
      {
        id: "seed-session-daniel-chrome",
        userId: "seed-user-04",
        token: "seed-demo-session-token-daniel-chrome",
        ipAddress: "198.51.100.89",
        userAgent: USER_AGENTS[0]!,
        createdAt: new Date(now - 8 * hourMs),
        updatedAt: new Date(now - 1 * hourMs),
        expiresAt: new Date(now + 6 * dayMs),
      },
      {
        id: "seed-session-daniel-firefox",
        userId: "seed-user-04",
        token: "seed-demo-session-token-daniel-firefox",
        ipAddress: "192.0.2.63",
        userAgent: USER_AGENTS[2]!,
        createdAt: new Date(now - 26 * hourMs),
        updatedAt: new Date(now - 5 * hourMs),
        expiresAt: new Date(now + 5 * dayMs),
      },
    ])
    .onConflictDoNothing();

  // 3. Seed 45 realistic audit log events (idempotent via deterministic IDs)
  for (let i = 0; i < SAMPLE_AUDIT_EVENTS.length; i += 1) {
    const ev = SAMPLE_AUDIT_EVENTS[i]!;
    const actor =
      ev.actorIdx === -1
        ? { id: DEMO_ADMIN.id, name: DEMO_ADMIN.name, email: DEMO_ADMIN.email }
        : SAMPLE_USERS[ev.actorIdx]!;
    const targetUser = ev.targetUserIdx !== undefined ? SAMPLE_USERS[ev.targetUserIdx] : undefined;

    await db
      .insert(auditLog)
      .values({
        id: `seed-audit-${String(i + 1).padStart(2, "0")}`,
        action: ev.action,
        category: ev.category,
        severity: ev.severity,
        actorId: actor.id,
        actorEmail: actor.email,
        actorName: actor.name,
        targetType: ev.targetType ?? null,
        targetId: targetUser?.id ?? (ev.targetType ? actor.id : null),
        targetLabel: targetUser?.email ?? (ev.targetType ? actor.email : null),
        ipAddress: RFC5737_IPS[i % RFC5737_IPS.length] ?? "203.0.113.14",
        userAgent: USER_AGENTS[i % USER_AGENTS.length] ?? USER_AGENTS[0]!,
        metadata: JSON.stringify(ev.metadata),
        createdAt: new Date(now - ev.hoursAgo * hourMs),
      })
      .onConflictDoNothing();
  }

  // 4. Seed demo projects + a few project.* audit events (idempotent via deterministic IDs)
  const ownerIdFor = (idx: number | null): string | null =>
    idx === null ? null : idx === -1 ? DEMO_ADMIN.id : (SAMPLE_USERS[idx]?.id ?? null);

  for (let i = 0; i < SAMPLE_PROJECTS.length; i += 1) {
    const spec = SAMPLE_PROJECTS[i]!;
    await db
      .insert(project)
      .values({
        id: `seed-project-${String(i + 1).padStart(2, "0")}`,
        name: spec.name,
        description: spec.description,
        status: spec.status,
        ownerId: ownerIdFor(spec.ownerIdx),
        createdAt: new Date(now - spec.createdDaysAgo * dayMs),
        updatedAt: new Date(now - spec.updatedDaysAgo * dayMs),
      })
      .onConflictDoNothing();
  }

  for (let i = 0; i < SAMPLE_PROJECT_AUDIT_EVENTS.length; i += 1) {
    const ev = SAMPLE_PROJECT_AUDIT_EVENTS[i]!;
    const actor =
      ev.actorIdx === -1
        ? { id: DEMO_ADMIN.id, name: DEMO_ADMIN.name, email: DEMO_ADMIN.email }
        : SAMPLE_USERS[ev.actorIdx]!;
    const target = ev.projectIdx === null ? undefined : SAMPLE_PROJECTS[ev.projectIdx];
    const targetId =
      ev.projectIdx === null
        ? "seed-project-deleted"
        : `seed-project-${String(ev.projectIdx + 1).padStart(2, "0")}`;
    const targetLabel = target?.name ?? String(ev.metadata.name ?? "Deleted project");

    await db
      .insert(auditLog)
      .values({
        id: `seed-audit-project-${String(i + 1).padStart(2, "0")}`,
        action: ev.action,
        category: "projects",
        severity: ev.severity,
        actorId: actor.id,
        actorEmail: actor.email,
        actorName: actor.name,
        targetType: "project",
        targetId,
        targetLabel,
        ipAddress: RFC5737_IPS[i % RFC5737_IPS.length] ?? "203.0.113.14",
        userAgent: USER_AGENTS[i % USER_AGENTS.length] ?? USER_AGENTS[0]!,
        metadata: JSON.stringify(ev.metadata),
        createdAt: new Date(now - ev.hoursAgo * hourMs),
      })
      .onConflictDoNothing();
  }

  console.log(
    `[seed] Complete. Demo Admin (${DEMO_ADMIN.email}), +${insertedUsers} new sample users, ${SAMPLE_AUDIT_EVENTS.length + SAMPLE_PROJECT_AUDIT_EVENTS.length} audit events and ${SAMPLE_PROJECTS.length} projects ensured.`
  );
}

seed()
  .then(async () => {
    await closeDb();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error("[seed] Failed:", error);
    await closeDb().catch(() => undefined);
    process.exit(1);
  });
