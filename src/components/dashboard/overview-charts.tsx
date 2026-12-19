"use client";

import * as React from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { DailyActivityPoint, RoleBreakdownPoint } from "@/lib/dashboard-queries";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

interface OverviewChartsProps {
  activitySeries: DailyActivityPoint[];
  roleBreakdown: RoleBreakdownPoint[];
}

const activityChartConfig: ChartConfig = {
  signIns: { label: "Sign-ins", color: "var(--chart-1)" },
  securityChanges: { label: "Changes", color: "var(--chart-2)" },
  alerts: { label: "Alerts", color: "var(--chart-3)" },
};

const roleChartConfig: ChartConfig = {
  count: { label: "Total Members", color: "var(--chart-4)" },
  twoFactorEnabled: { label: "2FA Enabled", color: "var(--chart-1)" },
};

export function OverviewCharts({ activitySeries, roleBreakdown }: OverviewChartsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <Card className="xl:col-span-7">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle>Authentication &amp; Security Activity</CardTitle>
            <CardDescription>
              Daily sign-ins, security changes, and alert events over the last 14 days
            </CardDescription>
          </div>
          <div className="hidden shrink-0 items-center gap-3 text-[11.5px] whitespace-nowrap text-muted-foreground sm:flex">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-full bg-[var(--chart-1)]" />
              Sign-ins
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-full bg-[var(--chart-2)]" />
              Changes
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-full bg-[var(--chart-3)]" />
              Alerts
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <ChartContainer config={activityChartConfig}>
            <AreaChart data={activitySeries} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="fillSignIns" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-signIns)" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="var(--color-signIns)" stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id="fillChanges" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-securityChanges)" stopOpacity={0.18} />
                  <stop offset="95%" stopColor="var(--color-securityChanges)" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area
                type="monotone"
                dataKey="signIns"
                name="Sign-ins"
                stroke="var(--color-signIns)"
                strokeWidth={2}
                fill="url(#fillSignIns)"
              />
              <Area
                type="monotone"
                dataKey="securityChanges"
                name="Changes"
                stroke="var(--color-securityChanges)"
                strokeWidth={1.75}
                fill="url(#fillChanges)"
              />
              <Area
                type="monotone"
                dataKey="alerts"
                name="Alerts"
                stroke="var(--color-alerts)"
                strokeWidth={1.75}
                fill="transparent"
              />
            </AreaChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <Card className="xl:col-span-5">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle>RBAC &amp; 2FA Coverage</CardTitle>
            <CardDescription>Members by role compared with TOTP-protected accounts</CardDescription>
          </div>
          <div className="hidden shrink-0 items-center gap-3 text-[11.5px] whitespace-nowrap text-muted-foreground sm:flex">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-xs bg-[var(--chart-4)]" />
              Total
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-xs bg-[var(--chart-1)]" />
              2FA On
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <ChartContainer config={roleChartConfig}>
            <BarChart
              data={roleBreakdown}
              margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
              barGap={6}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              />
              <ChartTooltip
                content={<ChartTooltipContent />}
                cursor={{ fill: "var(--muted)", opacity: 0.45 }}
              />
              <Bar
                dataKey="count"
                name="Total Members"
                fill="var(--color-count)"
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
              />
              <Bar
                dataKey="twoFactorEnabled"
                name="2FA Enabled"
                fill="var(--color-twoFactorEnabled)"
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
              />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>
    </div>
  );
}
