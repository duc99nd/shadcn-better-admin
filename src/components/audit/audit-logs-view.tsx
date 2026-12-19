"use client";

import * as React from "react";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { getAuditActionLabel } from "@/lib/audit-constants";
import { formatDateTime, formatRelativeTime, parseUserAgent } from "@/lib/utils";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface AuditLogItem {
  id: string;
  action: string;
  category: string;
  severity: string;
  actorId: string | null;
  actorEmail: string;
  actorName: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: string;
  createdAt: string;
}

interface AuditLogsApiResponse {
  logs: AuditLogItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  canInspect: boolean;
  filters: {
    actions: string[];
    actors: Array<{ email: string; name: string }>;
  };
  summary: {
    totalEvents: number;
    warningCount: number;
    criticalCount: number;
  };
}

function severityVariant(severity: string): "info" | "warning" | "destructive" {
  if (severity === "critical") return "destructive";
  if (severity === "warning") return "warning";
  return "info";
}

function formatPrettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function extractImpersonatedBy(raw: string): { id?: string; email: string } | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || !("impersonatedBy" in parsed)) {
      return null;
    }
    const imp = (parsed as { impersonatedBy?: unknown }).impersonatedBy;
    if (typeof imp === "object" && imp !== null && "email" in imp) {
      const email = (imp as { email?: unknown }).email;
      const id = (imp as { id?: unknown }).id;
      if (typeof email === "string" && email.length > 0) {
        return { email, id: typeof id === "string" ? id : undefined };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function AuditLogsView() {
  const [query, setQuery] = useQueryStates(
    {
      search: parseAsString.withDefault(""),
      action: parseAsString.withDefault("all"),
      category: parseAsString.withDefault("all"),
      severity: parseAsString.withDefault("all"),
      actor: parseAsString.withDefault("all"),
      page: parseAsInteger.withDefault(1),
    },
    { history: "replace" }
  );

  const [searchInput, setSearchInput] = React.useState(query.search);
  const [data, setData] = React.useState<AuditLogsApiResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [exporting, setExporting] = React.useState(false);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [selectedLog, setSelectedLog] = React.useState<AuditLogItem | null>(null);
  const [copiedJson, setCopiedJson] = React.useState(false);

  React.useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === query.search) {
      return;
    }
    const timer = window.setTimeout(() => {
      void setQuery({ search: trimmed, page: 1 });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput, query.search, setQuery]);

  React.useEffect(() => {
    const controller = new AbortController();

    async function loadLogs() {
      try {
        const params = new URLSearchParams({
          search: query.search,
          action: query.action,
          category: query.category,
          severity: query.severity,
          actor: query.actor,
          page: String(query.page),
          pageSize: "15",
        });
        const response = await fetch(`/api/audit-logs?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          toast.error("Failed to load audit logs.");
          return;
        }
        const json = (await response.json()) as AuditLogsApiResponse;
        if (!controller.signal.aborted) {
          setData(json);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        toast.error("Network error while loading audit logs.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadLogs();
    return () => controller.abort();
  }, [
    query.search,
    query.action,
    query.category,
    query.severity,
    query.actor,
    query.page,
    refreshTick,
  ]);

  function handleRefresh() {
    setLoading(true);
    setRefreshTick((tick) => tick + 1);
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const params = new URLSearchParams({
        search: query.search,
        action: query.action,
        category: query.category,
        severity: query.severity,
        actor: query.actor,
      });
      const response = await fetch(`/api/audit-logs/export?${params.toString()}`);
      if (!response.ok) {
        toast.error("Failed to export audit logs.");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success("Exported audit logs CSV.");
    } catch {
      toast.error("Network error while exporting CSV.");
    } finally {
      setExporting(false);
    }
  }

  const hasFilters =
    Boolean(searchInput) ||
    query.action !== "all" ||
    query.category !== "all" ||
    query.severity !== "all" ||
    query.actor !== "all";

  function resetFilters() {
    setSearchInput("");
    void setQuery({
      search: "",
      action: "all",
      category: "all",
      severity: "all",
      actor: "all",
      page: 1,
    });
  }

  async function handleCopyMetadata() {
    if (!selectedLog) return;
    try {
      await navigator.clipboard.writeText(formatPrettyJson(selectedLog.metadata));
      setCopiedJson(true);
      toast.success("Copied JSON metadata.");
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      toast.error("Failed to copy metadata to clipboard.");
    }
  }

  const startIndex = data && data.total > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const endIndex = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  const parsedDevice = selectedLog ? parseUserAgent(selectedLog.userAgent) : null;
  const selectedImpersonator =
    selectedLog && data?.canInspect ? extractImpersonatedBy(selectedLog.metadata) : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Security & Audit Logs"
        description="Automatic audit trail for sign-ins, 2FA changes, role updates, user bans, and session revocations."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleExportCsv()}
              disabled={exporting}
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Export CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={loading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Recorded Events</span>
            <span className="font-mono text-lg font-semibold tabular-nums">
              {data?.summary.totalEvents ?? "—"}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Warnings</span>
            <span className="font-mono text-lg font-semibold text-[var(--status-warning-fg)] tabular-nums">
              {data?.summary.warningCount ?? "—"}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Critical Alerts</span>
            <span className="font-mono text-lg font-semibold text-[var(--status-danger-fg)] tabular-nums">
              {data?.summary.criticalCount ?? "—"}
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Table */}
      <Card>
        <div className="flex flex-col gap-3 border-b border-border p-4">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search audit events"
                placeholder="Search action, actor, target, IP..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-8"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={query.action}
                onValueChange={(val) => {
                  void setQuery({ action: val, page: 1 });
                }}
              >
                <SelectTrigger className="w-[180px]" aria-label="Filter by action">
                  <SelectValue placeholder="All actions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All actions</SelectItem>
                  {(data?.filters.actions ?? []).map((act) => (
                    <SelectItem key={act} value={act}>
                      {getAuditActionLabel(act)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={query.actor}
                onValueChange={(val) => {
                  void setQuery({ actor: val, page: 1 });
                }}
              >
                <SelectTrigger className="w-[180px]" aria-label="Filter by actor">
                  <SelectValue placeholder="All actors" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All actors</SelectItem>
                  {(data?.filters.actors ?? []).map((actor) => (
                    <SelectItem key={actor.email} value={actor.email}>
                      {actor.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={query.category}
                onValueChange={(val) => {
                  void setQuery({ category: val, page: 1 });
                }}
              >
                <SelectTrigger className="w-[130px]" aria-label="Filter by category">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  <SelectItem value="auth">Auth</SelectItem>
                  <SelectItem value="security">Security</SelectItem>
                  <SelectItem value="users">Users</SelectItem>
                  <SelectItem value="session">Session</SelectItem>
                  <SelectItem value="profile">Profile</SelectItem>
                  <SelectItem value="projects">Projects</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={query.severity}
                onValueChange={(val) => {
                  void setQuery({ severity: val, page: 1 });
                }}
              >
                <SelectTrigger className="w-[125px]" aria-label="Filter by severity">
                  <SelectValue placeholder="Severity" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All levels</SelectItem>
                  <SelectItem value="info">Info</SelectItem>
                  <SelectItem value="warning">Warning</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>

              {hasFilters && (
                <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </Button>
              )}
            </div>
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Event</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead className="hidden md:table-cell">Target</TableHead>
              <TableHead className="hidden lg:table-cell">IP Address</TableHead>
              <TableHead>Timestamp</TableHead>
              <TableHead className="pr-4 text-right">Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && !data ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                  <span className="inline-flex items-center gap-2 text-xs">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading audit trail...
                  </span>
                </TableCell>
              </TableRow>
            ) : (data?.logs.length ?? 0) === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                  No audit events match the active filters.
                </TableCell>
              </TableRow>
            ) : (
              data?.logs.map((log) => (
                <TableRow
                  key={log.id}
                  onClick={() => setSelectedLog(log)}
                  className="cursor-pointer"
                >
                  <TableCell className="pl-4">
                    <div className="space-y-0.5">
                      <Badge variant={severityVariant(log.severity)}>
                        {getAuditActionLabel(log.action)}
                      </Badge>
                      <p className="font-mono text-[11px] text-muted-foreground">{log.action}</p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{log.actorName}</p>
                      <p className="truncate font-mono text-[11.5px] text-muted-foreground">
                        {log.actorEmail}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell className="hidden max-w-[200px] truncate font-mono text-xs text-muted-foreground md:table-cell">
                    {log.targetLabel ?? "—"}
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs text-muted-foreground tabular-nums lg:table-cell">
                    {data.canInspect ? (log.ipAddress ?? "—") : "Redacted"}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-0.5">
                      <p className="font-mono text-xs text-foreground tabular-nums">
                        {formatRelativeTime(log.createdAt)}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatDateTime(log.createdAt)}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedLog(log);
                      }}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Inspect
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            Showing{" "}
            <span className="font-mono font-medium text-foreground tabular-nums">
              {startIndex}–{endIndex}
            </span>{" "}
            of{" "}
            <span className="font-mono font-medium text-foreground tabular-nums">
              {data?.total ?? 0}
            </span>{" "}
            events
          </p>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Previous page"
              disabled={query.page <= 1 || loading}
              onClick={() => void setQuery({ page: Math.max(1, query.page - 1) })}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="px-2 font-mono text-xs text-muted-foreground tabular-nums">
              {data?.page ?? query.page} / {data?.totalPages ?? 1}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Next page"
              disabled={query.page >= (data?.totalPages ?? 1) || loading}
              onClick={() => void setQuery({ page: query.page + 1 })}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>

      {/* Audit Detail Drawer */}
      <Sheet
        open={Boolean(selectedLog)}
        onOpenChange={(open) => {
          if (!open) setSelectedLog(null);
        }}
      >
        <SheetContent side="right" className="overflow-y-auto">
          {selectedLog && (
            <div className="space-y-5">
              <SheetHeader>
                <div className="flex items-center gap-2">
                  <Badge variant={severityVariant(selectedLog.severity)}>
                    {selectedLog.severity.toUpperCase()}
                  </Badge>
                  <Badge variant="secondary">{selectedLog.category}</Badge>
                </div>
                <SheetTitle className="pt-1">{getAuditActionLabel(selectedLog.action)}</SheetTitle>
                <SheetDescription className="font-mono text-xs">
                  {selectedLog.action} · {selectedLog.id}
                </SheetDescription>
              </SheetHeader>

              <Separator />

              <dl className="grid grid-cols-1 gap-3 text-xs">
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Timestamp</dt>
                  <dd className="text-right font-mono text-foreground tabular-nums">
                    <div>{formatDateTime(selectedLog.createdAt)}</div>
                    <div className="text-[11px] text-muted-foreground">{selectedLog.createdAt}</div>
                  </dd>
                </div>

                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Actor</dt>
                  <dd className="text-right">
                    <div className="font-medium text-foreground">{selectedLog.actorName}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {selectedLog.actorEmail}
                    </div>
                    {selectedImpersonator && (
                      <div className="mt-1 inline-flex items-center rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--status-warning-fg)]">
                        via {selectedImpersonator.email}
                      </div>
                    )}
                  </dd>
                </div>

                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Target</dt>
                  <dd className="text-right font-mono text-foreground">
                    {selectedLog.targetLabel ?? "—"}
                    {selectedLog.targetType && (
                      <div className="text-[11px] text-muted-foreground">
                        type: {selectedLog.targetType}
                      </div>
                    )}
                  </dd>
                </div>

                {data?.canInspect && (
                  <>
                    <div className="flex items-start justify-between gap-4">
                      <dt className="text-muted-foreground">IP Address</dt>
                      <dd className="font-mono text-foreground tabular-nums">
                        {selectedLog.ipAddress ?? "—"}
                      </dd>
                    </div>

                    <div className="flex items-start justify-between gap-4">
                      <dt className="text-muted-foreground">Client</dt>
                      <dd className="max-w-[260px] text-right">
                        <div className="font-medium text-foreground">
                          {parsedDevice
                            ? `${parsedDevice.browser} on ${parsedDevice.os}`
                            : "Unknown"}
                        </div>
                        <div className="font-mono text-[10.5px] break-all text-muted-foreground">
                          {selectedLog.userAgent ?? "—"}
                        </div>
                      </dd>
                    </div>
                  </>
                )}
              </dl>

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold tracking-[0.04em] text-muted-foreground uppercase">
                    Metadata JSON
                  </h3>
                  {data?.canInspect && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => void handleCopyMetadata()}
                    >
                      {copiedJson ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--status-success-fg)]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy JSON
                        </>
                      )}
                    </Button>
                  )}
                </div>

                {data?.canInspect ? (
                  <pre className="max-h-[320px] overflow-auto rounded-md border border-border bg-surface-subtle p-3 font-mono text-xs leading-relaxed text-foreground">
                    {formatPrettyJson(selectedLog.metadata)}
                  </pre>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-md border border-border bg-surface-subtle p-3.5 text-xs text-muted-foreground">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Detailed IP addresses, User-Agent strings, and JSON payloads are restricted to
                      Admin and Editor roles.
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
