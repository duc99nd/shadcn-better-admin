---
name: industrial-ui-polish
description: UI craft checklist enforcing DESIGN.md Industrial Precision, WCAG 2.2 AA contrast, tabular-nums, density modes, and anti-slop discipline across dashboard views.
---

# Industrial UI Polish Checklist

Apply this checklist whenever creating or refining pages, tables, charts, dialogs, or settings screens.

## 1. Visual Restraint (Anti-Slop)

- Use the neutral Zinc surface tokens (`bg-background`, `bg-surface-subtle`, `bg-card`, `border-border`) defined in `src/app/globals.css`.
- Reserve `Signal Blue` (`--accent-signal` / `text-signal` / `bg-signal`) strictly for focus rings, active navigation markers, selected card outlines, and primary chart series.
- Avoid purple/indigo gradients, neon glows, floating decorative orbs, glassmorphism panels, and decorative entrance animations.
- Prefer hairline `1px` borders over heavy drop shadows.

## 2. Typography & Numeric Alignment

- Use `PageHeader` at the top of every dashboard view (`22px` semibold `-0.02em` heading + concise 1-line subtitle + right-aligned action buttons).
- Apply `font-mono tabular-nums` to KPI values, percentages, pagination counts, IP addresses, timestamps, OTP digits, backup codes, and JSON inspection blocks.
- Keep table headers uppercase `11.5px` muted labels (`tracking-[0.04em]`).

## 3. Accessibility & Dark/Light Parity

- Verify semantic status badges use `--status-{success,warning,danger,info}-{fg,bg,border}` tokens so contrast meets WCAG 2.2 AA in both Light and Dark themes.
- Provide explicit `aria-label` attributes on icon-only buttons, checkboxes, select filters, search inputs, and `<InputOTP>`.
- Use `useIsClient()` (`src/hooks/use-is-client.ts`) instead of `useEffect(() => setMounted(true), [])` when guarding client-only theme or chart reads.
- Wrap all Recharts visualizations in `<ChartContainer>` and `<ChartTooltipContent>` (`src/components/ui/chart.tsx`) so tooltips and gridlines adapt automatically to Dark Mode.

## 4. Density, Responsiveness & Safe Interactions

- Use `.density-card` and `.density-cell` classes so switching between `comfortable` and `compact` density updates padding seamlessly without SSR layout jump.
- Keep all data tables inside `<Table>` (`overflow-x-auto`) and hide secondary metadata columns progressively at smaller breakpoints (`hidden sm:table-cell`, `hidden md:table-cell`, `hidden lg:table-cell`).
- Require `<AlertDialog>` confirmation before destructive actions (bulk suspension, session revocation, user impersonation).
- Use `InputOTP` (6 slots with paste support) for TOTP entry and verification flows.
