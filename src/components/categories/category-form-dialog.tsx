"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Calculator, ListPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/overlays";
import { Field, Input, Textarea } from "@/components/ui/primitives";
import { CategoryIcon } from "@/components/shared/common";
import { ColorPicker, IconPicker } from "@/components/shared/pickers";
import {
  useCategories,
  useCreateCategory,
  useUpdateCategory,
} from "@/hooks/use-data";
import { nextCategoryColor } from "@/lib/constants";
import { errorMessage } from "@/lib/api-client";
import { hexColor } from "@/lib/validation";
import { cn } from "@/lib/utils";
import { useDialogs } from "@/stores/dialog-store";
import { useTerms } from "@/hooks/use-terms";

const formSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(60, "Name must be 60 characters or fewer"),
  description: z
    .string()
    .max(240, "Keep the description under 240 characters")
    .optional(),
  color: hexColor,
  icon: z.string().min(1, "Pick an icon"),
  type: z.enum(["NORMAL", "CALCULATED"]),
});
type FormValues = z.infer<typeof formSchema>;

export function CategoryFormDialog() {
  const router = useRouter();
  const { category: state, closeCategory } = useDialogs();
  const t = useTerms();
  const editing = state.category ?? null;
  const { data: categories = [] } = useCategories();
  const create = useCreateCategory();
  const update = useUpdateCategory();

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      description: "",
      color: "#257de0",
      icon: "tag",
      type: "NORMAL",
    },
  });

  useEffect(() => {
    if (!state.open) return;
    form.reset(
      editing
        ? {
            name: editing.name,
            description: editing.description ?? "",
            color: editing.color,
            icon: editing.icon,
            type: editing.type,
          }
        : {
            name: "",
            description: "",
            color: nextCategoryColor(categories.map((c) => c.color)),
            icon:
              state.type === "CALCULATED" &&
              categories.some((c) => c.type === "NORMAL")
                ? "calculator"
                : "tag",
            type: categories.some((c) => c.type === "NORMAL")
              ? (state.type ?? "NORMAL")
              : "NORMAL",
          },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.open, editing?.id]);

  const values = form.watch();
  const typeLocked =
    !!editing && editing.type === "NORMAL" && editing.expenseCount > 0;
  // A calculated category combines normal ones, so the first category is always normal (no type choice yet).
  // Opened from Add expense: only a normal one can hold the expense, so no type choice either.
  const firstCategory =
    (!editing && !categories.some((c) => c.type === "NORMAL")) || !!state.onCreated;

  /** Shows a problem on the field and as a toast. */
  const fail = (msg: string, field: "name" | "root" = /name/i.test(msg) ? "name" : "root") => {
    form.setError(field, { message: msg });
    toast.error(msg);
  };

  const onSubmit = form.handleSubmit(async (v) => {
    // Never two with the same name (case and spaces ignored); the server checks it too.
    const key = v.name.trim().toLowerCase();
    const clash = categories.find((c) => c.id !== editing?.id && c.name.trim().toLowerCase() === key);
    if (clash) return fail(`A ${t.category} named "${clash.name}" already exists.`, "name");
    try {
      if (editing) {
        await update.mutateAsync({
          id: editing.id,
          input: { ...v, description: v.description || null },
        });
        closeCategory();
      } else {
        const created = await create.mutateAsync({
          ...v,
          description: v.description || null,
          formula: null,
        });
        state.onCreated?.(created);
        closeCategory();
        if (created.type === "CALCULATED" && !state.onCreated)
          router.push(`/formula-builder?id=${created.id}`);
      }
    } catch (e) {
      fail(errorMessage(e));
    }
  }, (errors) => {
    // Field rules (empty name, too long…): the first one as a toast too.
    const first = Object.values(errors).find((x) => x?.message)?.message;
    if (first) toast.error(String(first));
  });

  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && closeCategory()}>
      <DialogContent size="lg">
        <form
          onSubmit={onSubmit}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit ${t.category}` : `New ${t.category}`}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {editing
                ? `${editing.code} · Update how this ${t.category} looks and behaves.`
                : t.business
                  ? "A ledger records one kind of income or expense; a group adds ledgers together with a formula."
                  : "Group related expenses, or combine categories with a formula."}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5 pb-5">
            <div className="flex items-center gap-3 rounded-xl border bg-muted/30 p-3">
              <CategoryIcon icon={values.icon} color={values.color} size="lg" />
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  {values.name || `${t.Category} name`}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {values.type === "CALCULATED"
                    ? "Adds up others with a formula"
                    : "Holds expense entries"}
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Name"
                htmlFor="cat-name"
                error={form.formState.errors.name?.message}
                required
                className="sm:col-span-2"
              >
                {/* Not registered as "name": browsers would treat it as a person's name and offer autofill. */}
                <Controller
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <Input
                      id="cat-name"
                      name="category-title"
                      ref={field.ref}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      autoFocus
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      data-1p-ignore
                      data-lpignore="true"
                      data-form-type="other"
                      placeholder={`Add ${t.category} name`}
                      maxLength={60}
                      aria-invalid={!!form.formState.errors.name}
                    />
                  )}
                />
              </Field>
              <Field
                label="Description"
                htmlFor="cat-desc"
                error={form.formState.errors.description?.message}
                className="sm:col-span-2"
              >
                <Textarea
                  id="cat-desc"
                  rows={2}
                  placeholder="Optional"
                  maxLength={240}
                  {...form.register("description")}
                />
              </Field>
            </div>

            {!firstCategory && (
              <Field
                label={`${t.Category} type`}
                hint={
                  typeLocked
                    ? `This ${t.category} already has entries, so it can't become ${t.business ? "a group" : "calculated"}.`
                    : undefined
                }
              >
                <Controller
                  control={form.control}
                  name="type"
                  render={({ field }) => (
                    <div
                      className="grid gap-2 sm:grid-cols-2"
                      role="radiogroup"
                    >
                      {(
                        [
                          {
                            v: "NORMAL",
                            title: t.business ? "Ledger" : "Normal",
                            desc: t.business ? "Record entries in it directly" : "Add expense entries manually",
                            icon: ListPlus,
                          },
                          {
                            v: "CALCULATED",
                            title: "Grouped",
                            desc: t.business ? "Adds up other ledgers with a formula" : "Total derived from a formula",
                            icon: Calculator,
                          },
                        ] as const
                      ).map((o) => (
                        <button
                          key={o.v}
                          type="button"
                          role="radio"
                          aria-checked={field.value === o.v}
                          disabled={typeLocked && o.v === "CALCULATED"}
                          onClick={() => field.onChange(o.v)}
                          className={cn(
                            "flex items-start gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                            field.value === o.v &&
                              "border-primary bg-primary/5 ring-1 ring-primary",
                          )}
                        >
                          <o.icon
                            className={cn(
                              "mt-0.5 h-5 w-5 shrink-0",
                              field.value === o.v
                                ? "text-primary"
                                : "text-muted-foreground",
                            )}
                          />
                          <span>
                            <span className="block text-sm font-medium">
                              {o.title}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {o.desc}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                />
              </Field>
            )}

            <Field label="Colour">
              <Controller
                control={form.control}
                name="color"
                render={({ field }) => (
                  <ColorPicker value={field.value} onChange={field.onChange} />
                )}
              />
            </Field>
            <Field label="Icon">
              <Controller
                control={form.control}
                name="icon"
                render={({ field }) => (
                  <IconPicker
                    value={field.value}
                    onChange={field.onChange}
                    color={values.color}
                    name={values.name}
                  />
                )}
              />
            </Field>

            {form.formState.errors.root && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {form.formState.errors.root.message}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeCategory}>
              Cancel
            </Button>
            <Button type="submit" loading={form.formState.isSubmitting}>
              {editing
                ? "Save changes"
                : values.type === "CALCULATED"
                  ? "Create & build formula"
                  : `Create ${t.category}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
