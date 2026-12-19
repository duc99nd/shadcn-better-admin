# Design System — shadcn-better-admin

A production-grade design specification for **shadcn-better-admin**, built on **Industrial Precision**: the pragmatic density and full-application layout of AdminLTE paired with the typographic restraint and surface clarity of Linear, Vercel, and Stripe Dashboard.

---

## 1. Visual Philosophy & Anti-Slop Guardrails

- **No decorative AI tropes:** No purple/indigo gradients, no neon glows, no glassmorphism blurs over busy backdrops, no floating decorative orbs, and no gratuitous entrance animations.
- **Hierarchy through contrast, not chrome:** Use hairline 1px borders, subtle surface steps, clear typographic weight, and generous breathing room rather than heavy drop shadows.
- **Data-first clarity:** Numbers in KPI cards, tables, timestamps, and charts always use `tabular-nums` (`font-variant-numeric: tabular-nums`) so columns align vertically.
- **Functional color only:** Color carries semantic meaning (status, delta direction, risk severity, active navigation focus) rather than decoration.

---

## 2. Color System (OKLCH, WCAG 2.2 AA Verified)

Built on a cool neutral zinc scale with a restrained **Signal Blue** functional accent. All foreground/background text pairs meet or exceed **WCAG 2.2 AA** (≥ 4.5:1 for normal text, ≥ 3:1 for large text and UI boundaries).

### Surface & Ink Tokens

| Token                  | Light Mode | Dark Mode | Role                                             | Contrast Notes             |
| ---------------------- | ---------- | --------- | ------------------------------------------------ | -------------------------- |
| `--background`         | `#FFFFFF`  | `#09090B` | Main content canvas                              | Base canvas                |
| `--surface-subtle`     | `#F8F9FA`  | `#111113` | Sidebar, table headers, subtle wells             | Distinct 1-step chrome     |
| `--card`               | `#FFFFFF`  | `#121215` | Cards, panels, modals, popovers                  | Framed with 1px `--border` |
| `--border`             | `#E4E4E7`  | `#27272A` | Hairline dividers & inputs                       | Clean structural grid      |
| `--foreground`         | `#09090B`  | `#FAFAFA` | Primary ink, headings, KPI values                | > 18:1 on canvas           |
| `--muted-foreground`   | `#52525B`  | `#A1A1AA` | Labels, secondary copy, metadata                 | 7.4:1 light / 7.8:1 dark   |
| `--primary`            | `#18181B`  | `#FAFAFA` | Primary buttons & strong emphasis                | High-contrast ink CTA      |
| `--primary-foreground` | `#FAFAFA`  | `#09090B` | Text on primary buttons                          | > 17:1                     |
| `--accent-signal`      | `#2563EB`  | `#3B82F6` | Focus rings, active chart line, active indicator | Precision cobalt accent    |

### Semantic Status Tokens

| Semantics       | Light (Text / Bg / Border)        | Dark (Text / Bg / Border)         | Usage                                           |
| --------------- | --------------------------------- | --------------------------------- | ----------------------------------------------- |
| **Success**     | `#047857` / `#ECFDF5` / `#A7F3D0` | `#34D399` / `#052E1F` / `#065F46` | Active status, 2FA enabled, positive delta      |
| **Warning**     | `#B45309` / `#FFFBEB` / `#FDE68A` | `#FBBF24` / `#2E1E05` / `#78350F` | Elevated audit events, role changes, unverified |
| **Destructive** | `#B91C1C` / `#FEF2F2` / `#FECACA` | `#F87171` / `#2D0A0A` / `#7F1D1D` | Banned users, critical security events, revoke  |
| **Info / Role** | `#1D4ED8` / `#EFF6FF` / `#BFDBFE` | `#60A5FA` / `#0B1D3A` / `#1E3A8A` | Admin role badge, info audit events             |

---

## 3. Typography & Hierarchy

- **UI Sans:** `Inter` (`--font-sans`) — crisp legibility at dense 12–14px table sizes.
- **Technical Mono:** `JetBrains Mono` (`--font-mono`) — IP addresses, OTP & backup codes, session IDs, audit JSON payloads, keyboard shortcuts (`⌘K`).

| Element                | Size / Line-Height | Weight | Tracking   | Notes                            |
| ---------------------- | ------------------ | ------ | ---------- | -------------------------------- |
| Page Title (`h1`)      | `22px / 28px`      | `600`  | `-0.02em`  | Top of every dashboard view      |
| Section Title (`h2`)   | `15px / 22px`      | `600`  | `-0.01em`  | Card headers & settings sections |
| KPI Figure             | `28px / 32px`      | `600`  | `-0.025em` | Always `tabular-nums`            |
| Body / Table Cell      | `13.5px / 20px`    | `400`  | `0`        | Dense, scannable default         |
| Table Header / Eyebrow | `11.5px / 16px`    | `500`  | `+0.04em`  | Uppercase muted label            |
| Mono Metadata          | `12px / 18px`      | `400`  | `0`        | IPs, IDs, JSON inspector         |

---

## 4. Layout Architecture & Density

### Admin Shell Structure

- **Sidebar (Desktop ≥ 1024px):** Fixed left rail, `248px` expanded / `64px` collapsed (icon-only with tooltips). Collapse state persists across sessions. Grouped into clear operational domains:
  - **Workspace:** Overview (`/dashboard`)
  - **Access & Governance:** Users & RBAC (`/dashboard/users`), Audit Logs (`/dashboard/audit-logs`)
  - **Account:** Security & 2FA (`/dashboard/settings/security`), Profile & Preferences (`/dashboard/settings/profile`)
- **Topbar (`56px` height):** Sticky top bar with bottom hairline border, sidebar collapse / mobile drawer trigger, dynamic breadcrumbs, `⌘K` Command Palette search trigger, Theme Switcher (Light / Dark / System), and User Menu with role badge & Sign Out.
- **Main Content Area:** Centered container up to `1440px`, `24px` desktop padding (`16px` mobile), consistent `20px` vertical stack gap.

### Display Density Modes

Users can toggle density in `/dashboard/settings/profile`, applied via `data-density` on `<html>`:

- **`comfortable` (default):** `44px` table rows, `20px` card padding, balanced whitespace.
- **`compact`:** `34px` table rows, `14px` card padding — tailored for high-volume security and ops workflows.

---

## 5. Responsive Breakpoints

| Breakpoint                    | Behavior                                                                                                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Desktop (`≥ 1024px`)**      | Persistent collapsible sidebar, 4-column KPI grid, 12-column overview grid (7/5 chart + events split), full filter bars.                                                     |
| **Tablet (`768px – 1023px`)** | Sidebar switches to slide-over drawer (`Sheet`), 2-column KPI grid, stacked chart & recent events cards.                                                                     |
| **Mobile (`< 768px`)**        | Mobile drawer navigation, 1-column KPI stack, compact breadcrumbs, horizontally scrollable tables with sticky primary column (`overflow-x-auto`), full-width action drawers. |

---

## 6. Key Component Standards

- **KPI Cards:** Minimal surface card with metric label, subtle icon, large tabular value, semantic delta pill (`+12.4% vs prev 7d`), and 1-line contextual caption.
- **Data Tables (TanStack Table):** Server-side search, faceted role/status filters, sortable column headers with clear direction indicators, row selection checkboxes with floating/inline bulk action bar, and pagination footer (`Showing 1–10 of 26`).
- **Audit Detail Drawer:** Right-aligned slide-over `Sheet` presenting structured summary fields (actor, target, IP, user-agent, timestamp) above a syntax-clean formatted JSON metadata block with one-click copy.
- **Command Palette (`⌘K` / `Ctrl+K`):** Instant keyboard navigation across routes, quick actions (Create User, Toggle Theme, Open 2FA Settings, Sign Out), and accessible keyboard hints.
- **Auth Surfaces:** Split-panel or tightly framed `420px` centered card on a subtle dot/grid neutral backdrop with a clean one-click **Demo Admin** autofill banner when `DEMO_MODE=true`.
- **Accessibility:** Visible 2px `--accent-signal` focus rings (`focus-visible`), semantic landmarks (`<aside>`, `<header>`, `<main>`, `<nav>`), ARIA labels on icon buttons, full keyboard navigation for dialogs, dropdowns, and Command Palette.
