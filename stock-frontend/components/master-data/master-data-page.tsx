"use client";

import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { DataCardTable } from "@/components/shared/data-card-table";
import { PageLoading } from "@/components/shared/page-loading";
import { PermissionGate } from "@/components/permission-gate";
import {
  FrappeFilterBar,
  FrappeListToolbar,
  FrappeButtonPrimary,
  FrappeField,
  FrappeFormGrid,
  FrappeDocument,
  FrappeSection,
} from "@/components/frappe";
import { ListSearchField } from "@/components/shared/list-search-field";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  FormDialogChrome,
  formDialogContentClassName,
} from "@/components/shared/form-dialog-shell";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  deleteActionLabel,
  deleteConfirmDescription,
  isSuperAdmin,
} from "@/lib/permissions";
import { buildListPath, type ListQueryParams } from "@/lib/list-query";
import { errorMessage } from "@/lib/format";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import { toast } from "sonner";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export interface MasterField {
  name: string;
  label: string;
  type?: "text" | "email" | "textarea" | "select" | "number";
  required?: boolean;
  options?: { value: string; label: string }[];
}

export function MasterDataPage<
  T extends { id: string; name: string; isActive?: boolean },
>({
  title,
  endpoint,
  readPermission,
  writePermission,
  fields,
  columns,
  emptyDescription,
  subtitle,
  supportsActive = false,
  supportsDelete = false,
  listParams,
  filterExtras,
}: {
  title: string;
  endpoint: string;
  readPermission: string;
  writePermission: string;
  fields: MasterField[];
  columns: { key: string; header: string; cell: (row: T) => React.ReactNode }[];
  emptyDescription?: string;
  subtitle?: string;
  supportsActive?: boolean;
  supportsDelete?: boolean;
  listParams?: ListQueryParams;
  filterExtras?: React.ReactNode;
}) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const listParamsKey = JSON.stringify(listParams ?? {});

  const { rows, meta, setPage, setLimit, loading, reload } = usePaginatedList<T>(
    (page, limit) =>
      buildListPath(endpoint, {
        params: {
          ...listParams,
          search: debouncedSearch || undefined,
        },
        page,
        limit,
      }),
    [endpoint, debouncedSearch, listParamsKey]
  );

  const tableColumns = [
    ...columns,
    {
      key: "actions",
      header: "",
      className: "w-24 text-right",
      cell: (row: T) => (
        <PermissionGate permission={writePermission}>
          <div className="flex items-center justify-end gap-0.5">
            <EditDialog
              title={title}
              endpoint={endpoint}
              fields={fields}
              row={row}
              supportsActive={supportsActive}
              onSuccess={reload}
            />
            {supportsDelete ? (
              <DeleteButton
                title={title}
                endpoint={endpoint}
                row={row}
                onSuccess={reload}
              />
            ) : null}
          </div>
        </PermissionGate>
      ),
    },
  ];

  return (
    <AppShell
      title={title}
      subtitle={subtitle ?? `Manage ${title.toLowerCase()}`}
      breadcrumbs={[
        { label: "Stock", href: "/dashboard" },
        { label: title },
      ]}
      actions={
        <PermissionGate permission={writePermission}>
          <CreateDialog
            title={title}
            endpoint={endpoint}
            fields={fields}
            onSuccess={reload}
          />
        </PermissionGate>
      }
    >
      <PermissionGate permission={readPermission}>
        <FrappeFilterBar>
          <ListSearchField
            value={search}
            onChange={setSearch}
            placeholder={`Search ${title.toLowerCase()}...`}
          />
          {filterExtras}
        </FrappeFilterBar>
        <FrappeListToolbar>
          <span className="text-[var(--frappe-text-muted)]">
            {meta.total} record{meta.total === 1 ? "" : "s"}
          </span>
        </FrappeListToolbar>
        {loading ? (
          <PageLoading />
        ) : (
          <DataCardTable
            rows={rows}
            emptyTitle="Nothing to show"
            emptyDescription={emptyDescription}
            pagination={{
              meta,
              onPageChange: setPage,
              onLimitChange: setLimit,
              disabled: loading,
            }}
            columns={tableColumns}
          />
        )}
      </PermissionGate>
    </AppShell>
  );
}

function MasterFieldsForm({
  fields,
  values,
  setValues,
  supportsActive,
  isEdit,
}: {
  fields: MasterField[];
  values: Record<string, string | boolean>;
  setValues: React.Dispatch<
    React.SetStateAction<Record<string, string | boolean>>
  >;
  supportsActive?: boolean;
  isEdit?: boolean;
}) {
  return (
    <FrappeFormGrid columns={1}>
      {fields.map((f) => (
        <FrappeField key={f.name} label={f.label} required={f.required}>
          {f.type === "textarea" ? (
            <Textarea
              id={f.name}
              value={(values[f.name] as string) ?? ""}
              onChange={(e) =>
                setValues((v) => ({ ...v, [f.name]: e.target.value }))
              }
            />
          ) : f.type === "select" && f.options ? (
            <Select
              value={(values[f.name] as string) ?? ""}
              onValueChange={(v) => setValues((prev) => ({ ...prev, [f.name]: v }))}
            >
              <SelectTrigger>
                <SelectValue placeholder={`Select ${f.label}`} />
              </SelectTrigger>
              <SelectContent>
                {f.options.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              id={f.name}
              type={
                f.type === "email"
                  ? "email"
                  : f.type === "number"
                    ? "number"
                    : "text"
              }
              step={f.type === "number" ? "any" : undefined}
              min={f.type === "number" ? "0" : undefined}
              required={f.required}
              value={(values[f.name] as string) ?? ""}
              onChange={(e) =>
                setValues((v) => ({ ...v, [f.name]: e.target.value }))
              }
            />
          )}
        </FrappeField>
      ))}
      {supportsActive && isEdit ? (
        <div className="flex items-center gap-2">
          <Switch
            id="isActive"
            checked={values.isActive !== false}
            onCheckedChange={(checked) =>
              setValues((v) => ({ ...v, isActive: checked }))
            }
          />
          <Label htmlFor="isActive">Active</Label>
        </div>
      ) : null}
    </FrappeFormGrid>
  );
}

function buildBody(
  fields: MasterField[],
  values: Record<string, string | boolean>,
  supportsActive: boolean,
  isEdit: boolean
) {
  const body: Record<string, unknown> = {};
  for (const f of fields) {
    const v = values[f.name];
    if (typeof v === "string" && v) {
      body[f.name] = f.type === "number" ? Number(v) : v;
    }
  }
  if (supportsActive && isEdit) {
    body.isActive = values.isActive !== false;
  }
  return body;
}

function rowToValues<T extends { id: string; isActive?: boolean }>(
  row: T,
  fields: MasterField[]
) {
  const values: Record<string, string | boolean> = {};
  for (const f of fields) {
    const v = (row as Record<string, unknown>)[f.name];
    if (v != null) values[f.name] = String(v);
  }
  if ("isActive" in row) values.isActive = row.isActive !== false;
  return values;
}

function DeleteButton<T extends { id: string; name: string; isActive?: boolean }>({
  title,
  endpoint,
  row,
  onSuccess,
}: {
  title: string;
  endpoint: string;
  row: T;
  onSuccess: () => void;
}) {
  const { user } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const singular = title.endsWith("s") ? title.slice(0, -1) : title;
  const hard = isSuperAdmin(user);

  async function handleDelete() {
    setDeleting(true);
    try {
      await api(`${endpoint}/${row.id}`, { method: "DELETE" });
      toast.success(
        hard
          ? `${row.name} permanently deleted`
          : `${row.name} deactivated`
      );
      onSuccess();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 text-destructive"
          disabled={deleting || row.isActive === false}
          onClick={(e) => e.stopPropagation()}
        >
          <Trash2Icon className="size-4" />
          <span className="sr-only">{deleteActionLabel(user)}</span>
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent onClick={(e) => e.stopPropagation()}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {deleteActionLabel(user)} {singular.toLowerCase()}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            “{row.name}”.{" "}
            {deleteConfirmDescription(user, `This ${singular.toLowerCase()}`)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleting}
            onClick={() => void handleDelete()}
          >
            {deleting ? "Deleting…" : deleteActionLabel(user)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function CreateDialog({
  title,
  endpoint,
  fields,
  onSuccess,
}: {
  title: string;
  endpoint: string;
  fields: MasterField[];
  onSuccess: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api(endpoint, {
        method: "POST",
        body: buildBody(fields, values, false, false),
      });
      toast.success("Created");
      setOpen(false);
      setValues({});
      onSuccess();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <FrappeButtonPrimary type="button">
          <PlusIcon className="size-3.5" />
          New
        </FrappeButtonPrimary>
      </DialogTrigger>
      <DialogContent
        className={`${formDialogContentClassName} sm:max-w-lg`}
      >
        <FormDialogChrome
          title={`New ${title}`}
          asForm
          onSubmit={(event) => void handleSubmit(event)}
          bodyClassName="p-4"
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <FrappeButtonPrimary type="submit" disabled={saving}>
                Save
              </FrappeButtonPrimary>
            </>
          }
        >
          <FrappeDocument>
            <FrappeSection title="Details">
              <MasterFieldsForm
                fields={fields}
                values={values}
                setValues={setValues}
              />
            </FrappeSection>
          </FrappeDocument>
        </FormDialogChrome>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog<T extends { id: string; name: string; isActive?: boolean }>({
  title,
  endpoint,
  fields,
  row,
  supportsActive,
  onSuccess,
}: {
  title: string;
  endpoint: string;
  fields: MasterField[];
  row: T;
  supportsActive?: boolean;
  onSuccess: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string | boolean>>(() =>
    rowToValues(row, fields)
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api(`${endpoint}/${row.id}`, {
        method: "PATCH",
        body: buildBody(fields, values, !!supportsActive, true),
      });
      toast.success("Updated");
      setOpen(false);
      onSuccess();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setValues(rowToValues(row, fields));
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-8">
          <PencilIcon className="size-4" />
          <span className="sr-only">Edit</span>
        </Button>
      </DialogTrigger>
      <DialogContent
        className={`${formDialogContentClassName} sm:max-w-lg`}
      >
        <FormDialogChrome
          title={`Edit ${row.name}`}
          asForm
          onSubmit={(event) => void handleSubmit(event)}
          bodyClassName="p-4"
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <FrappeButtonPrimary type="submit" disabled={saving}>
                Save
              </FrappeButtonPrimary>
            </>
          }
        >
          <FrappeDocument>
            <FrappeSection title="Details">
              <MasterFieldsForm
                fields={fields}
                values={values}
                setValues={setValues}
                supportsActive={supportsActive}
                isEdit
              />
            </FrappeSection>
          </FrappeDocument>
        </FormDialogChrome>
      </DialogContent>
    </Dialog>
  );
}
