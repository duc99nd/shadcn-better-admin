"use client";

import * as React from "react";
import * as RechartsPrimitive from "recharts";
import { useIsClient } from "@/hooks/use-is-client";
import { cn } from "@/lib/utils";

export type ChartConfig = Record<
  string,
  {
    label: string;
    color: string;
  }
>;

interface ChartContextValue {
  config: ChartConfig;
}

const ChartContext = React.createContext<ChartContextValue | null>(null);

function useChartConfig(): ChartConfig {
  const ctx = React.useContext(ChartContext);
  if (!ctx) {
    throw new Error("Chart components must be rendered inside <ChartContainer>");
  }
  return ctx.config;
}

interface ChartContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  config: ChartConfig;
  children: React.ComponentProps<typeof RechartsPrimitive.ResponsiveContainer>["children"];
}

export function ChartContainer({
  config,
  className,
  style,
  children,
  ...props
}: ChartContainerProps) {
  const mounted = useIsClient();

  const cssVars = React.useMemo(() => {
    const vars: Record<string, string> = {};
    for (const [key, entry] of Object.entries(config)) {
      vars[`--color-${key}`] = entry.color;
    }
    return vars as React.CSSProperties;
  }, [config]);

  return (
    <ChartContext.Provider value={{ config }}>
      <div
        className={cn("h-[250px] w-full text-xs", className)}
        style={{ ...cssVars, ...style }}
        {...props}
      >
        {mounted ? (
          <RechartsPrimitive.ResponsiveContainer width="100%" height="100%">
            {children}
          </RechartsPrimitive.ResponsiveContainer>
        ) : (
          <div className="h-full w-full animate-pulse rounded-md bg-muted/40" />
        )}
      </div>
    </ChartContext.Provider>
  );
}

export const ChartTooltip = RechartsPrimitive.Tooltip;

interface TooltipPayloadItem {
  dataKey?: string | number;
  name?: string;
  value?: number | string;
  color?: string;
}

interface ChartTooltipContentProps {
  active?: boolean;
  label?: string;
  payload?: TooltipPayloadItem[];
}

export function ChartTooltipContent({ active, label, payload }: ChartTooltipContentProps) {
  const config = useChartConfig();

  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {label && <p className="mb-1.5 font-medium text-foreground">{label}</p>}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const key = String(entry.dataKey ?? entry.name ?? idx);
          const itemConfig = config[key];
          const color = itemConfig?.color ?? entry.color ?? "var(--chart-1)";
          const displayLabel = itemConfig?.label ?? entry.name ?? key;

          return (
            <div key={`${key}-${idx}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                {displayLabel}
              </span>
              <span className="font-mono font-medium text-foreground tabular-nums">
                {entry.value ?? 0}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
