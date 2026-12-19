"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  createProjectSchema,
  OWNER_FILTER_UNASSIGNED,
  PROJECT_STATUS_META,
  PROJECT_STATUSES,
  toFieldErrors,
  updateProjectSchema,
  type ProjectOwnerOption,
  type ProjectRow,
  type ProjectStatus,
} from "@/lib/projects";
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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface ProjectFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pass `null` to create a new project, or an existing `ProjectRow` to edit it. */
  project: ProjectRow | null;
  owners: ProjectOwnerOption[];
  defaultOwnerId: string;
  onSuccess: () => void;
}

export function ProjectFormDialog({
  open,
  onOpenChange,
  project,
  owners,
  defaultOwnerId,
  onSuccess,
}: ProjectFormDialogProps) {
  const isEdit = Boolean(project);
  const [name, setName] = React.useState(project?.name ?? "");
  const [description, setDescription] = React.useState(project?.description ?? "");
  const [status, setStatus] = React.useState<ProjectStatus>(project?.status ?? "active");
  const [ownerSelect, setOwnerSelect] = React.useState<string>(() => {
    if (project) {
      return project.ownerId ?? OWNER_FILTER_UNASSIGNED;
    }
    return defaultOwnerId || OWNER_FILTER_UNASSIGNED;
  });
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const payload = {
      name,
      description: description.trim() ? description : null,
      status,
      ownerId: ownerSelect === OWNER_FILTER_UNASSIGNED ? null : ownerSelect,
    };

    const validation = isEdit
      ? updateProjectSchema.safeParse(payload)
      : createProjectSchema.safeParse(payload);

    if (!validation.success) {
      setFieldErrors(toFieldErrors(validation.error));
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(
        isEdit && project ? `/api/projects/${project.id}` : "/api/projects",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(validation.data),
        }
      );
      const data = (await response.json()) as {
        error?: string;
        details?: { fieldErrors?: Record<string, string[] | undefined> };
      };

      if (!response.ok) {
        if (data.details?.fieldErrors) {
          const nextErrors: Record<string, string> = {};
          for (const [key, messages] of Object.entries(data.details.fieldErrors)) {
            if (messages?.[0]) {
              nextErrors[key] = messages[0];
            }
          }
          if (Object.keys(nextErrors).length > 0) {
            setFieldErrors(nextErrors);
          }
        }
        setFormError(
          data.error ?? (isEdit ? "Failed to update project." : "Failed to create project.")
        );
        return;
      }

      toast.success(
        isEdit
          ? `Updated project "${validation.data.name ?? project?.name ?? ""}".`
          : `Created project "${validation.data.name}".`
      );
      onOpenChange(false);
      onSuccess();
    } catch {
      setFormError("Network error while saving project.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit project" : "New project"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update project metadata, lifecycle status, or assigned owner. Changes are recorded in the audit log."
              : "Create a new tracked project. Every mutation is validated with Zod and audited."}
          </DialogDescription>
        </DialogHeader>

        {formError && (
          <div
            role="alert"
            className="rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
          >
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="project-name">Project name</Label>
            <Input
              id="project-name"
              placeholder="e.g., SOC 2 Type II Automation"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={submitting}
              required
            />
            {fieldErrors.name && (
              <p className="text-xs text-[var(--status-danger-fg)]">{fieldErrors.name}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="project-description">Description</Label>
            <Textarea
              id="project-description"
              placeholder="Concise scope, milestones, or operational notes (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={submitting}
              rows={3}
            />
            {fieldErrors.description && (
              <p className="text-xs text-[var(--status-danger-fg)]">{fieldErrors.description}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="project-status">Status</Label>
              <Select
                value={status}
                onValueChange={(value) => setStatus(value as ProjectStatus)}
                disabled={submitting}
              >
                <SelectTrigger id="project-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROJECT_STATUSES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {PROJECT_STATUS_META[item].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.status && (
                <p className="text-xs text-[var(--status-danger-fg)]">{fieldErrors.status}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-owner">Owner</Label>
              <Select value={ownerSelect} onValueChange={setOwnerSelect} disabled={submitting}>
                <SelectTrigger id="project-owner">
                  <SelectValue placeholder="Select owner" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={OWNER_FILTER_UNASSIGNED}>Unassigned</SelectItem>
                  {owners.map((owner) => (
                    <SelectItem key={owner.id} value={owner.id}>
                      {owner.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.ownerId && (
                <p className="text-xs text-[var(--status-danger-fg)]">{fieldErrors.ownerId}</p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? "Save changes" : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface DeleteProjectDialogProps {
  project: ProjectRow | null;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function DeleteProjectDialog({
  project,
  onOpenChange,
  onSuccess,
}: DeleteProjectDialogProps) {
  const [submitting, setSubmitting] = React.useState(false);

  async function handleDelete() {
    if (!project) return;
    setSubmitting(true);
    try {
      const response = await fetch(`/api/projects/${project.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Failed to delete project.");
        return;
      }
      toast.success(`Deleted project "${project.name}".`);
      onOpenChange(false);
      onSuccess();
    } catch {
      toast.error("Network error while deleting project.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AlertDialog open={Boolean(project)} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete project &ldquo;{project?.name}&rdquo;?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes the project record from the database and logs a warning audit
            event. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={submitting}
            onClick={(event) => {
              event.preventDefault();
              void handleDelete();
            }}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete project
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
