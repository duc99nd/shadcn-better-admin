import * as React from "react";
import type { Metadata } from "next";
import { AuditLogsView } from "@/components/audit/audit-logs-view";

export const metadata: Metadata = {
  title: "Audit Logs",
};

export default function AuditLogsPage() {
  return (
    <React.Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-muted/40" />}>
      <AuditLogsView />
    </React.Suspense>
  );
}
