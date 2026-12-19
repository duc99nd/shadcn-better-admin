"use client";

import * as React from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  OWNER_FILTER_ALL,
  OWNER_FILTER_UNASSIGNED,
  PROJECT_STATUS_META,
  PROJECT_STATUSES,
  type ProjectOwnerOption,
  type ProjectRow,
  type ProjectStatus,
} from "@/lib/projects";
import { formatRelativeTime, getInitials } from "@/lib/utils";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { DeleteProjectDialog, ProjectFormDialog } from "@/components/projects/project-dialogs";

interface ProjectsApiResponse {
  projects: ProjectRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  stats: Record<"total" | ProjectStatus, number>;
  owners: ProjectOwnerOption[];
}

interface ProjectsTableViewProps {
  currentUserId: string;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export function ProjectsTableView({
  currentUserId,
  canCreate,
  canEdit,
  canDelete,
}: ProjectsTableViewProps) {
  const [query, setQuery] = useQueryStates(
    {
      search: parseAsString.withDefault(""),
      status: parseAsString.withDefault("all"),
      owner: parseAsString.withDefault(OWNER_FILTER_ALL),
      sortBy: parseAsString.withDefault("updatedAt"),
      sortDir: parseAsString.withDefault("desc"),
      page: parseAsInteger.withDefault(1),
      pageSize: parseAsInteger.withDefault(10),
    },
    { history: "replace" }
  );

  const [searchInput, setSearchInput] = React.useState(query.search);
  const [data, setData] = React.useState<ProjectsApiResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [exporting, setExporting] = React.useState(false);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editTarget, setEditTarget] = React.useState<ProjectRow | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<ProjectRow | null>(null);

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

    async function loadProjects() {
      try {
        const params = new URLSearchParams({
          search: query.search,
          status: query.status,
          owner: query.owner,
          sortBy: query.sortBy,
          sortDir: query.sortDir,
          page: String(query.page),
          pageSize: String(query.pageSize),
        });
        const response = await fetch(`/api/projects?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          toast.error("Failed to load projects.");
          return;
        }
        const json = (await response.json()) as ProjectsApiResponse;
        if (!controller.signal.aborted) {
          setData(json);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        toast.error("Network error while loading projects.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadProjects();
    return () => controller.abort();
  }, [
    query.search,
    query.status,
    query.owner,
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

  const projects = React.useMemo(() => data?.projects ?? [], [data]);
  const owners = React.useMemo(() => data?.owners ?? [], [data]);

  async function handleExportCsv() {
    setExporting(true);
    try {
      const params = new URLSearchParams({
        search: query.search,
        status: query.status,
        owner: query.owner,
        sortBy: query.sortBy,
        sortDir: query.sortDir,
      });
      const response = await fetch(`/api/projects/export?${params.toString()}`);
      if (!response.ok) {
        toast.error("Failed to export projects CSV.");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `projects-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success("Exported projects CSV.");
    } catch {
      toast.error("Network error while exporting CSV.");
    } finally {
      setExporting(false);
    }
  }

  const columns = React.useMemo<ColumnDef<ProjectRow>[]>(() => {
    const cols: ColumnDef<ProjectRow>[] = [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <button
            type="button"
            className="inline-flex items-center gap-1 uppercase hover:text-foreground"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            Project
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
          return (
            <div className="max-w-[340px] min-w-0">
              <p className="truncate font-medium text-foreground">{item.name}</p>
              {item.description ? (
                <p className="truncate text-xs text-muted-foreground">{item.description}</p>
              ) : (
                <p className="text-xs text-muted-foreground/60 italic">No description</p>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "status",
        header: ({ column }) => (
          <button
            type="button"
            className="inline-flex items-center gap-1 uppercase hover:text-foreground"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            Status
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
          const meta = PROJECT_STATUS_META[row.original.status];
          return <Badge variant={meta.badgeVariant}>{meta.label}</Badge>;
        },
      },
      {
        id: "owner",
        header: "Owner",
        cell: ({ row }) => {
          const item = row.original;
          if (!item.ownerId || !item.ownerName) {
            return <span className="text-xs text-muted-foreground">Unassigned</span>;
          }
          return (
            <div className="flex items-center gap-2">
              <Avatar className="h-6 w-6 border border-border">
                <AvatarFallback className="text-[10px]">
                  {getInitials(item.ownerName, item.ownerEmail)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-foreground">{item.ownerName}</p>
                {item.ownerEmail && (
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {item.ownerEmail}
                  </p>
                )}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "updatedAt",
        header: ({ column }) => (
          <button
            type="button"
            className="inline-flex items-center gap-1 uppercase hover:text-foreground"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          >
            Updated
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
            {formatRelativeTime(row.original.updatedAt)}
          </span>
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
            Created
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
      },
    ];

    if (canEdit || canDelete) {
      cols.push({
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => {
          const item = row.original;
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
                  {canEdit && (
                    <DropdownMenuItem onClick={() => setEditTarget(item)}>
                      <Pencil className="h-4 w-4 text-muted-foreground" />
                      <span>Edit project</span>
                    </DropdownMenuItem>
                  )}
                  {canEdit && canDelete && <DropdownMenuSeparator />}
                  {canDelete && (
                    <DropdownMenuItem
                      onClick={() => setDeleteTarget(item)}
                      className="text-[var(--status-danger-fg)] focus:text-[var(--status-danger-fg)]"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Delete project</span>
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      });
    }

    return cols;
  }, [canEdit, canDelete]);

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table v8 returns unmemoizable table methods by design
  const table = useReactTable({
    data: projects,
    columns,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    pageCount: data?.totalPages ?? 1,
    state: {
      sorting,
    },
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      const first = next[0];
      void setQuery({
        sortBy: first?.id ?? "updatedAt",
        sortDir: first?.desc === false ? "asc" : "desc",
        page: 1,
      });
    },
  });

  const hasFilters =
    Boolean(searchInput) || query.status !== "all" || query.owner !== OWNER_FILTER_ALL;

  function resetFilters() {
    setSearchInput("");
    void setQuery({
      search: "",
      status: "all",
      owner: OWNER_FILTER_ALL,
      page: 1,
    });
  }

  const startIndex = data && data.total > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const endIndex = data ? Math.min(data.page * data.pageSize, data.total) : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Projects"
        description="Reference CRUD module with role-based permissions (viewer read, editor create/edit, admin delete), URL-synced filters, and CSV export."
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
            {canCreate ? (
              <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                New project
              </Button>
            ) : (
              <Badge variant="secondary">Read-only view</Badge>
            )}
          </>
        }
      />

      {/* Compact Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Total Projects</span>
            <span className="font-mono text-lg font-semibold tabular-nums">
              {data?.stats.total ?? "—"}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Active</span>
            <span className="font-mono text-lg font-semibold text-[var(--status-success-fg)] tabular-nums">
              {data?.stats.active ?? "—"}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Paused</span>
            <span className="font-mono text-lg font-semibold text-[var(--status-warning-fg)] tabular-nums">
              {data?.stats.paused ?? "—"}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="density-card flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Archived</span>
            <span className="font-mono text-lg font-semibold text-muted-foreground tabular-nums">
              {data?.stats.archived ?? "—"}
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Filter & Table Card */}
      <Card>
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search projects by name or description"
              placeholder="Search name or description..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-8"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={query.status}
              onValueChange={(val) => {
                void setQuery({ status: val, page: 1 });
              }}
            >
              <SelectTrigger className="w-[135px]" aria-label="Filter by status">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All status</SelectItem>
                {PROJECT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {PROJECT_STATUS_META[s].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={query.owner}
              onValueChange={(val) => {
                void setQuery({ owner: val, page: 1 });
              }}
            >
              <SelectTrigger className="w-[175px]" aria-label="Filter by owner">
                <SelectValue placeholder="Owner" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={OWNER_FILTER_ALL}>All owners</SelectItem>
                <SelectItem value={OWNER_FILTER_UNASSIGNED}>Unassigned</SelectItem>
                {owners.map((owner) => (
                  <SelectItem key={owner.id} value={owner.id}>
                    {owner.name}
                  </SelectItem>
                ))}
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
                    Loading projects...
                  </span>
                </TableCell>
              </TableRow>
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center text-muted-foreground"
                >
                  No projects match the current filters.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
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
            projects
          </p>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Rows</span>
              <Select
                value={String(query.pageSize)}
                onValueChange={(val) => {
                  void setQuery({ pageSize: Number(val), page: 1 });
                }}
              >
                <SelectTrigger className="h-8 w-[68px] text-xs" aria-label="Rows per page">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="20">20</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                </SelectContent>
              </Select>
            </div>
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

      {/* Dialogs */}
      <ProjectFormDialog
        key={createOpen ? "create-open" : "create-closed"}
        open={createOpen}
        onOpenChange={setCreateOpen}
        project={null}
        owners={owners}
        defaultOwnerId={currentUserId}
        onSuccess={triggerRefresh}
      />

      <ProjectFormDialog
        key={editTarget ? `edit-${editTarget.id}-${editTarget.updatedAt}` : "edit-closed"}
        open={Boolean(editTarget)}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
        project={editTarget}
        owners={owners}
        defaultOwnerId={currentUserId}
        onSuccess={triggerRefresh}
      />

      <DeleteProjectDialog
        project={deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        onSuccess={triggerRefresh}
      />
    </div>
  );
}
