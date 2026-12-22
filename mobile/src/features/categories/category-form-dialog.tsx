import * as React from "react";
import { Pressable, View } from "react-native";
import { z } from "zod";
import { Calculator, ListPlus } from "lucide-react-native";
import { nextCategoryColor } from "@/lib/constants";
import { hexColor } from "@/lib/validation";
import { Button, Dialog, Field, Icon, Input, Text, Textarea, toast } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { useCategories, useCreateCategory, useUpdateCategory } from "~/hooks/use-data";
import { useTerms } from "~/hooks/use-terms";
import { useZodForm } from "~/hooks/use-form";
import { errorMessage } from "~/lib/api";
import { cn } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import { ColorPicker, IconPicker } from "./pickers";
import { openFormulaBuilder } from "./category-actions";

const formSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60, "Name must be 60 characters or fewer"),
  description: z.string().max(240, "Keep the description under 240 characters").optional(),
  color: hexColor,
  icon: z.string().min(1, "Pick an icon"),
  type: z.enum(["NORMAL", "CALCULATED"]),
});
type FormValues = z.input<typeof formSchema>;

const EMPTY: FormValues = { name: "", description: "", color: "#257de0", icon: "tag", type: "NORMAL" };

/** New / edit category (the website's CategoryFormDialog), opened through the dialog store. */
export function CategoryFormDialog() {
  const { category: state, closeCategory } = useDialogs();
  const t = useTerms();
  const editing = state.category ?? null;
  const { data: categories = [] } = useCategories();
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const form = useZodForm(formSchema, EMPTY);
  const v = form.values;

  React.useEffect(() => {
    if (!state.open) return;
    const hasNormal = categories.some((c) => c.type === "NORMAL");
    form.setValues(
      editing
        ? { name: editing.name, description: editing.description ?? "", color: editing.color, icon: editing.icon, type: editing.type }
        : {
            name: "",
            description: "",
            color: nextCategoryColor(categories.map((c) => c.color)),
            icon: state.type === "CALCULATED" && hasNormal ? "calculator" : "tag",
            type: hasNormal ? (state.type ?? "NORMAL") : "NORMAL",
          },
    );
    form.setError("root", undefined);
    form.setError("name", undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.open, editing?.id]);

  const typeLocked = !!editing && editing.type === "NORMAL" && editing.expenseCount > 0;
  // A calculated category combines normal ones, so the first category is always normal.
  // Opened from Add expense: only a normal one can hold the expense, so no type choice either.
  const firstCategory = (!editing && !categories.some((c) => c.type === "NORMAL")) || !!state.onCreated;

  /** Shows a problem on the field and as a toast. */
  const fail = (msg: string, field: "name" | "root" = /name/i.test(msg) ? "name" : "root") => {
    form.setError(field, msg);
    toast.error(msg);
  };

  const onSubmit = form.handleSubmit(async (data) => {
    // Never two with the same name (case and spaces ignored); the server checks it too.
    const key = data.name.trim().toLowerCase();
    const clash = categories.find((c) => c.id !== editing?.id && c.name.trim().toLowerCase() === key);
    if (clash) return fail(`A ${t.category} named "${clash.name}" already exists.`, "name");
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, input: { ...data, description: data.description || null } });
        closeCategory();
      } else {
        const created = await create.mutateAsync({ ...data, description: data.description || null, formula: null });
        state.onCreated?.(created);
        closeCategory();
        if (created.type === "CALCULATED" && !state.onCreated) setTimeout(() => openFormulaBuilder(created.id), 250);
      }
    } catch (e) {
      fail(errorMessage(e));
    }
  }, (errors) => {
    // Field rules (empty name, too long…): the first one as a toast too.
    const first = Object.values(errors).find(Boolean);
    if (first) toast.error(first);
  });

  const types = [
    { v: "NORMAL", title: t.business ? "Ledger" : "Normal", desc: t.business ? "Record entries in it directly" : "Add expense entries manually", icon: ListPlus },
    { v: "CALCULATED", title: "Grouped", desc: t.business ? "Adds up other ledgers with a formula" : "Total derived from a formula", icon: Calculator },
  ] as const;

  return (
    <Dialog
      open={state.open}
      onOpenChange={(o) => !o && closeCategory()}
      size="lg"
      title={editing ? `Edit ${t.category}` : `New ${t.category}`}
      bodyClassName="gap-5 pb-5"
      footer={
        <>
          <Button variant="outline" onPress={closeCategory}>
            Cancel
          </Button>
          <Button loading={form.submitting} onPress={onSubmit}>
            {editing ? "Save changes" : v.type === "CALCULATED" ? "Create & build formula" : `Create ${t.category}`}
          </Button>
        </>
      }
    >
      <View className="flex-row items-center gap-3 rounded-xl border border-border bg-muted/30 p-3">
        <CategoryIcon icon={v.icon} color={v.color} size="lg" />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="font-semibold">
            {v.name || `${t.Category} name`}
          </Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            {v.type === "CALCULATED" ? "Adds up others with a formula" : "Holds expense entries"}
          </Text>
        </View>
      </View>

      <Field label="Name" error={form.errors.name} required>
        <Input {...form.field("name")} placeholder={`Add ${t.category} name`} maxLength={60} autoCorrect={false} autoComplete="off" returnKeyType="done" />
      </Field>
      <Field label="Description" error={form.errors.description}>
        <Textarea value={v.description ?? ""} onChangeText={(s) => form.set("description", s)} placeholder="Optional" maxLength={240} numberOfLines={2} />
      </Field>

      {!firstCategory && (
        <Field
          label={`${t.Category} type`}
          hint={typeLocked ? `This ${t.category} already has entries, so it can't become ${t.business ? "a group" : "calculated"}.` : undefined}
        >
          <View className="gap-2" accessibilityRole="radiogroup">
            {types.map((o) => {
              const active = v.type === o.v;
              const disabled = typeLocked && o.v === "CALCULATED";
              return (
                <Pressable
                  key={o.v}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active, disabled }}
                  disabled={disabled}
                  onPress={() => form.set("type", o.v)}
                  className={cn("flex-row items-start gap-3 rounded-xl border border-border p-3 active:bg-accent/50", active && "border-primary bg-primary/5", disabled && "opacity-50")}
                >
                  <Icon as={o.icon} size={20} className={cn("mt-0.5", active ? "text-primary" : "text-muted-foreground")} />
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm font-medium">{o.title}</Text>
                    <Text className="text-xs text-muted-foreground">{o.desc}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Field>
      )}

      <Field label="Colour" error={form.errors.color}>
        <ColorPicker value={v.color} onChange={(c) => form.set("color", c)} />
      </Field>
      <Field label="Icon" error={form.errors.icon}>
        <IconPicker value={v.icon} color={v.color} name={v.name} onChange={(i) => form.set("icon", i)} />
      </Field>

      {form.errors.root ? (
        <View accessibilityRole="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
          <Text className="text-sm text-destructive">{form.errors.root}</Text>
        </View>
      ) : null}
    </Dialog>
  );
}
