"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  MoreHorizontal,
  RotateCcw,
  Search,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  UserCog,
  UserPlus,
  UserSearch,
} from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { APP_ROLES, ROLE_META, type AppRole } from "@/lib/permissions";
import { formatRelativeTime, getInitials } from "@/lib/utils";
import { PageHeader } from "@/components/shell/page-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  BanUserDialog,
  ChangeRoleDialog,
  CreateUserDialog,
  type UserRow,
} from "@/components/users/user-dialogs";

interface UsersApiResponse {
  users: UserRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  stats: {
    totalUsers: number;
    adminCount: number;
    bannedCount: number;
    twoFactorCount: number;
  };
}

interface UsersTableViewProps {
  currentUserId: string;
  canManage: boolean;
  isImpersonating: boolean;
}

export function UsersTableView({ currentUserId, canManage, isImpersonating }: UsersTableViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [query, setQuery] = useQueryStates(
    {
      search: parseAsString.withDefault(""),
      role: parseAsString.withDefault("all"),
      status: parseAsString.withDefault("all"),
      twoFactor: parseAsString.withDefault("all"),
      sortBy: parseAsString.withDefault("createdAt"),
      sortDir: parseAsString.withDefault("desc"),
      page: parseAsInteger.withDefault(1),
      pageSize: parseAsInteger.withDefault(10),
    },
    { history: "replace" }
  );

  const [searchInput, setSearchInput] = React.useState(query.search);
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({});
  const [data, setData] = React.useState<UsersApiResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [bulkBusy, setBulkBusy] = React.useState(false);
  const [bulkBanConfirmOpen, setBulkBanConfirmOpen] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);

  const [createOpen, setCreateOpen] = React.useState(
    () => canManage && searchParams.get("action") === "create"
  );
  const [roleTarget, setRoleTarget] = React.useState<UserRow | null>(null);
  const [banTarget, setBanTarget] = React.useState<UserRow | null>(null);
  const [impersonateTarget, setImpersonateTarget] = React.useState<UserRow | null>(null);
  const [impersonateBusy, setImpersonateBusy] = React.useState(false);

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

    async function loadUsers() {
      try {
        const params = new URLSearchParams({
          search: query.search,
          role: query.role,
          status: query.status,
          twoFactor: query.twoFactor,
          sortBy: query.sortBy,
          sortDir: query.sortDir,
          page: String(query.page),
          pageSize: String(query.pageSize),
        });
        const response = await fetch(`/api/users?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          toast.error("Failed to load users.");
          return;
        }
        const json = (await response.json()) as UsersApiResponse;
        if (!controller.signal.aborted) {
          setData(json);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        toast.error("Network error while loading users.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadUsers();
    return () => controller.abort();
  }, [
    query.search,
    query.role,
    query.status,
    query.twoFactor,
    query.sortBy,
    query.sortDir,
    query.page,
    query.pageSize,
    refreshTick,
  ]);

  const triggerRefresh = React.useCallback(() => {
    setLoading(true);
    setRefreshTick((tick) => tick + 1);
  }, []);

  const sorting = React.useMemo<SortingState>(
    () => [{ id: query.sortBy, desc: query.sortDir !== "asc" }],
    [query.sortBy, query.sortDir]
  );

  const users = React.useMemo(() => data?.users ?? [], [data]);
  const selectedIds = React.useMemo(
    () =>
      Object.entries(rowSelection)
        .filter(([, selected]) => selected)
        .map(([id]) => id)
        .filter((id) => id !== currentUserId),
    [rowSelection, currentUserId]
  );

  async function runBulkAction(payload: { action: "set_role" | "ban" | "unban"; role?: AppRole }) {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const response = await fetch("/api/users/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, userIds: selectedIds }),
      });
      const json = (await response.json()) as { error?: string; affectedCount?: number };
      if (!response.ok) {
        toast.error(json.error ?? "Bulk update failed.");
        return;
      }
      toast.success(`Updated ${json.affectedCount ?? selectedIds.length} user(s).`);
      setRowSelection({});
      setBulkBanConfirmOpen(false);
      triggerRefresh();
    } catch {
      toast.error("Network error during bulk update.");
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const params = new URLSearchParams({
        search: query.search,
        role: query.role,
        status: query.status,
        twoFactor: query.twoFactor,
        sortBy: query.sortBy,
        sortDir: query.sortDir,
      });
      const response = await fetch(`/api/users/export?${params.toString()}`);
      if (!response.ok) {
        toast.error("Failed to export users CSV.");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `users-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success("Exported users CSV.");
    } catch {
      toast.error("Network error while exporting CSV.");
    } finally {
      setExporting(false);
    }
  }

  async function confirmImpersonateUser() {
    if (!impersonateTarget) return;
    setImpersonateBusy(true);
    try {
      const result = await authClient.admin.impersonateUser({
        userId: impersonateTarget.id,
      });
      if (result.error) {
        toast.error(result.error.message ?? "Unable to impersonate user.");
        setImpersonateBusy(false);
        return;
      }
      toast.success(`Now viewing console as ${impersonateTarget.name}.`);
      setImpersonateTarget(null);
      router.push("/dashboard");
      router.refresh();
    } catch {
      toast.error("Network error while starting impersonation.");
      setImpersonateBusy(false);
    }
  }

  const columns = React.useMemo<ColumnDef<UserRow>[]>(() => {
    const baseCols: ColumnDef<UserRow>[] = [];

    if (canManage) {
      baseCols.push({
        id: "select",
        header: ({ table }) => (
          <Checkbox
            aria-label="Select all users on this page"
            checked={
              table.getIsAllPageRowsSelected() ||
              (table.getIsSomePageRowsSelected() && "indeterminate")
            }
            onCheckedChange={(checked) => table.toggleAllPageRowsSelected(checked === true)}
          />
        ),
        cell: ({ row }) => {
          const isSelf = row.original.id === currentUserId;
          return (
            <Checkbox
              aria-label={`Select ${row.original.name}`}
              checked={row.getIsSelected()}
              disabled={isSelf}
              onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            />
          );
        },
        enableSorting: false,
      });
    }

    baseCols.push(
      {
        accessorKey: "name",
        header: ({ column }) => (
          <button
            type="button"
            className="inline-flex items-center gap-1 uppercase hover:text-foreground"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            User
            {column.getIsSorted() === "asc" ? (
              <ArrowUp className="h-3 w-3" />
            ) : column.getIsSorted() === "desc" ? (
              <ArrowDown className="h-3 w-3" />
            ) : (
              <ArrowUpDown className="h-3 w-3 opacity-50" />
            )}
          </button>
        ),
        cell: ({ row }) => {
          const item = row.original;
          const isSelf = item.id === currentUserId;
          return (
            <div className="flex items-center gap-2.5">
              <Avatar className="h-7 w-7 border border-border">
                {item.image && <AvatarImage src={item.image} alt={item.name} />}
                <AvatarFallback className="text-[11px]">
                  {getInitials(item.name, item.email)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {canManage ? (
                    <Link
                      href={`/dashboard/users/${item.id}`}
                      className="truncate font-medium text-foreground underline-offset-4 hover:underline"
                    >
                      {item.name}
                    </Link>
                  ) : (
                    <span className="truncate font-medium text-foreground">{item.name}</span>
                  )}
                  {isSelf && <Badge variant="secondary">You</Badge>}
                </div>
                <p className="truncate font-mono text-[11.5px] text-muted-foreground">
                  {item.email}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "role",
        header: ({ column }) => (
          <button
            type="button"
            className="inline-flex items-center gap-1 uppercase hover:text-foreground"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            Role
            {column.getIsSorted() === "asc" ? (
              <ArrowUp className="h-3 w-3" />
            ) : column.getIsSorted() === "desc" ? (
              <ArrowDown className="h-3 w-3" />
            ) : (
              <ArrowUpDown className="h-3 w-3 opacity-50" />
            )}
          </button>
        ),
        cell: ({ row }) => {
          const meta = ROLE_META[row.original.role];
          return <Badge variant={meta.badgeVariant}>{meta.label}</Badge>;
        },
      },
      {
        id: "twoFactor",
        header: "2FA",
        cell: ({ row }) =>
          row.original.twoFactorEnabled ? (
            <Badge variant="success">
              <ShieldCheck className="h-3 w-3" />
              Enabled
            </Badge>
          ) : (
            <Badge variant="secondary">
              <ShieldOff className="h-3 w-3" />
              Off
            </Badge>
          ),
      },
      {
        id: "status",
        header: "Status",
        cell: ({ row }) =>
          row.original.banned ? (
            <div className="space-y-0.5">
              <Badge variant="destructive">Banned</Badge>
              {row.original.banReason && (
                <p className="max-w-[180px] truncate text-[11px] text-muted-foreground">
                  {row.original.banReason}
                </p>
              )}
            </div>
          ) : (
            <Badge variant="success">Active</Badge>
          ),
      },
      {
        accessorKey: "createdAt",
        header: ({ column }) => (
          <button
            type="button"
            className="inline-flex items-center gap-1 uppercase hover:text-foreground"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            Joined
            {column.getIsSorted() === "asc" ? (
              <ArrowUp className="h-3 w-3" />
            ) : column.getIsSorted() === "desc" ? (
              <ArrowDown className="h-3 w-3" />
            ) : (
              <ArrowUpDown className="h-3 w-3 opacity-50" />
            )}
          </button>
        ),
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {formatRelativeTime(row.original.createdAt)}
          </span>
        ),
      }
    );

    if (canManage) {
      baseCols.push({
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => {
          const item = row.original;
          const isSelf = item.id === currentUserId;
          const canImpersonate =
            !isSelf && !item.banned && !isImpersonating && item.role !== "admin";
          return (
            <div className="text-right">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Actions for ${item.name}`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem asChild>
                    <Link href={`/dashboard/users/${item.id}`}>
                      <UserSearch className="h-4 w-4 text-muted-foreground" />
                      <span>View details</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setRoleTarget(item)} disabled={isSelf}>
                    <UserCog className="h-4 w-4 text-muted-foreground" />
                    <span>Change role</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setImpersonateTarget(item)}
                    disabled={!canImpersonate}
                  >
                    <Eye className="h-4 w-4 text-muted-foreground" />
                    <span>Impersonate user</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => setBanTarget(item)}
                    disabled={isSelf}
                    className={
                      item.banned
                        ? ""
                        : "text-[var(--status-danger-fg)] focus:text-[var(--status-danger-fg)]"
                    }
                  >
                    {item.banned ? (
                      <>
                        <UserCheck className="h-4 w-4" />
                        <span>Restore access</span>
                      </>
                    ) : (
                      <>
                        <Ban className="h-4 w-4" />
                        <span>Suspend user</span>
                      </>
                    )}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      });
    }

    return baseCols;
  }, [canManage, currentUserId, isImpersonating]);

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table v8 returns unmemoizable table methods by design
  const table = useReactTable({
    data: users,
    columns,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    pageCount: data?.totalPages ?? 1,
    state: {
      sorting,
      rowSelection,
    },
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      const first = next[0];
      void setQuery({
        sortBy: first?.id ?? "createdAt",
        sortDir: first?.desc === false ? "asc" : "desc",
        page: 1,
      });
    },
    onRowSelectionChange: setRowSelection,
  });

  const hasFilters =
    Boolean(searchInput) ||
    query.role !== "all" ||
    query.status !== "all" ||
    query.twoFactor !== "all";

  function resetFilters() {
    setSearchInput("");
    void setQuery({
      search: "",
      role: "all",
      status: "all",
      twoFactor: "all",
      page: 1,
    });
  }

  const startIndex = data && data.total > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const endIndex = data ? Math.min(data.page * data.pageSize, data.total) : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Users & RBAC"
        description="Server-side member directory with role-based permissions, session-revoking bans, and bulk actions."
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
            {canManage ? (
              <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
                <UserPlus className="h-3.5 w-3.5" />
                Invite user
              </Button>
            ) : (
              <Badge variant="secondary">Read-only view</Badge>
            )}
          </>
        }
      />

      {/* Compact Directory Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Total Directory</span>
            <span className="font-mono text-lg font-semibold tabular-nums">
              {data?.stats.totalUsers ?? "—"}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Administrators</span>
            <span className="font-mono text-lg font-semibold tabular-nums">
              {data?.stats.adminCount ?? "—"}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">2FA Protected</span>
            <span className="font-mono text-lg font-semibold text-[var(--status-success-fg)] tabular-nums">
              {data?.stats.twoFactorCount ?? "—"}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Suspended</span>
            <span className="font-mono text-lg font-semibold text-[var(--status-danger-fg)] tabular-nums">
              {data?.stats.bannedCount ?? "—"}
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Table Card */}
      <Card>
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search users by name or email"
              placeholder="Search name or email..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-8"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={query.role}
              onValueChange={(val) => {
                void setQuery({ role: val, page: 1 });
              }}
            >
              <SelectTrigger className="w-[130px]" aria-label="Filter by role">
                <SelectValue placeholder="Role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                {APP_ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_META[r].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={query.status}
              onValueChange={(val) => {
                void setQuery({ status: val, page: 1 });
              }}
            >
              <SelectTrigger className="w-[130px]" aria-label="Filter by status">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All status</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="banned">Banned</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={query.twoFactor}
              onValueChange={(val) => {
                void setQuery({ twoFactor: val, page: 1 });
              }}
            >
              <SelectTrigger className="w-[135px]" aria-label="Filter by 2FA">
                <SelectValue placeholder="2FA" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All 2FA</SelectItem>
                <SelectItem value="enabled">2FA Enabled</SelectItem>
                <SelectItem value="disabled">2FA Off</SelectItem>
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

        {/* Bulk Action Bar */}
        {canManage && selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-subtle px-4 py-2.5">
            <span className="text-xs font-medium text-foreground">
              <span className="font-mono tabular-nums">{selectedIds.length}</span> user
              {selectedIds.length === 1 ? "" : "s"} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                disabled={bulkBusy}
                onValueChange={(val) =>
                  void runBulkAction({ action: "set_role", role: val as AppRole })
                }
              >
                <SelectTrigger className="h-8 w-[145px] text-xs">
                  <SelectValue placeholder="Set role..." />
                </SelectTrigger>
                <SelectContent>
                  {APP_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      Set as {ROLE_META[r].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={bulkBusy}
                onClick={() => void runBulkAction({ action: "unban" })}
              >
                Restore
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={bulkBusy}
                onClick={() => setBulkBanConfirmOpen(true)}
              >
                {bulkBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Suspend selected
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRowSelection({})}
                disabled={bulkBusy}
              >
                Clear
              </Button>
            </div>
          </div>
        )}

        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {loading && !data ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center text-muted-foreground"
                >
                  <span className="inline-flex items-center gap-2 text-xs">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading users...
                  </span>
                </TableCell>
              </TableRow>
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center text-muted-foreground"
                >
                  No users match the current filters.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} data-state={row.getIsSelected() ? "selected" : undefined}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        {/* Pagination Footer */}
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
            users
          </p>

          <div className="flex items-center gap-2">
            <Select
              value={String(query.pageSize)}
              onValueChange={(val) => {
                void setQuery({ pageSize: Number(val), page: 1 });
              }}
            >
              <SelectTrigger className="h-8 w-[92px] text-xs" aria-label="Rows per page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10 / page</SelectItem>
                <SelectItem value="20">20 / page</SelectItem>
                <SelectItem value="50">50 / page</SelectItem>
              </SelectContent>
            </Select>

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
        </div>
      </Card>

      <CreateUserDialog open={createOpen} onOpenChange={setCreateOpen} onSuccess={triggerRefresh} />
      <ChangeRoleDialog
        key={roleTarget?.id ?? "change-role-closed"}
        user={roleTarget}
        onOpenChange={(open) => {
          if (!open) setRoleTarget(null);
        }}
        onSuccess={triggerRefresh}
      />
      <BanUserDialog
        key={banTarget?.id ?? "ban-user-closed"}
        user={banTarget}
        onOpenChange={(open) => {
          if (!open) setBanTarget(null);
        }}
        onSuccess={triggerRefresh}
      />

      {/* Bulk Suspend Confirmation AlertDialog */}
      <AlertDialog open={bulkBanConfirmOpen} onOpenChange={setBulkBanConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Suspend {selectedIds.length} selected user{selectedIds.length === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              All selected accounts will be blocked immediately and their active database sessions
              will be revoked. This action is recorded as a critical audit event.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={bulkBusy}
              onClick={(event) => {
                event.preventDefault();
                void runBulkAction({ action: "ban" });
              }}
            >
              {bulkBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Suspend {selectedIds.length} user{selectedIds.length === 1 ? "" : "s"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Admin Impersonation Confirmation AlertDialog */}
      <AlertDialog
        open={Boolean(impersonateTarget)}
        onOpenChange={(open) => {
          if (!open) setImpersonateTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Impersonate {impersonateTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              You will temporarily view the console as{" "}
              <span className="font-mono text-foreground">{impersonateTarget?.email}</span> (
              {impersonateTarget ? ROLE_META[impersonateTarget.role].label : "User"}). A persistent
              banner lets you return to your admin session at any time, and this action is recorded
              in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={impersonateBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={impersonateBusy}
              onClick={(event) => {
                event.preventDefault();
                void confirmImpersonateUser();
              }}
            >
              {impersonateBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Start impersonation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
