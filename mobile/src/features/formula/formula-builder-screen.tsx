import * as React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router, useLocalSearchParams, usePreventRemove } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calculator,
  Check as CheckIcon,
  CheckCircle2,
  ChevronDown,
  Delete,
  Eraser,
  Hash,
  Keyboard,
  Lock,
  MousePointerClick,
  Palette,
  Plus,
  Redo2,
  Save,
  Search,
  Sigma,
  Trash2,
  Undo2,
  XCircle,
  type LucideIcon,
} from "lucide-react-native";
import { categoryValues, toGraphNodes } from "@/lib/analytics";
import { nextCategoryColor } from "@/lib/constants";
import { describeRange } from "@/lib/dates";
import {
  OPERATOR_GLYPHS,
  OPERATOR_LABELS,
  OPERATORS,
  detectCycle,
  evaluateAst,
  formulaToString,
  parseFormula,
  referencedCategoryIds,
  tokenizeText,
  transitiveDependents,
  type FormulaToken,
} from "@/lib/formula";
import type { Category } from "@/lib/types";
import { Badge, Button, Card, Dialog, Field, Icon, Input, Select, Skeleton, Text, toast, type SelectOption } from "~/components/ui";
import { confirm } from "~/components/ui/confirm";
import { CategoryIcon, EmptyState, ErrorState } from "~/components/shared/common";
import { DateRangeFilter } from "~/components/shared/date-range-filter";
import { useCategories, useCreateCategory, useExpensePoints, useUpdateCategory } from "~/hooks/use-data";
import { useDateRange } from "~/hooks/use-date-range";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { errorMessage } from "~/lib/api";
import { cn, formatPercent } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import { ColorPicker, IconPicker } from "~/features/categories/pickers";
import { FormulaHelpButton } from "./formula-help";
import { TokenChip } from "./token-chip";
import { useFormulaEditor, type FormulaEditor } from "./use-formula-editor";

const NEW = "__new__";
type CheckState = "ok" | "error" | "warn" | "idle";
const DISCARD = { title: "Discard unsaved changes?", message: "Your changes to this formula haven't been saved.", confirmLabel: "Discard", destructive: true };

/**
 * The website's Formula Builder, tap-first for phones: tap a category or an
 * operator to insert it at the blinking bar, tap a gap to move the bar, tap a
 * block to move / change / remove it. Live result and checks as you build.
 */
export function FormulaBuilderScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const initialId = typeof params.id === "string" && params.id ? params.id : null;
  const insets = useSafeAreaInsets();
  const { data: categories, isLoading, error, refetch } = useCategories();
  const { state: rangeState, range, setState: setRange } = useDateRange("builder");
  const { data: points = [] } = useExpensePoints(range);
  const { money, dateFormat } = useFormat();
  const openCategory = useDialogs((s) => s.openCategory);
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const terms = useTerms();

  const editor = useFormulaEditor();
  const [targetId, setTargetId] = React.useState<string>(initialId ?? NEW);
  const [meta, setMeta] = React.useState({ name: "", description: "", color: "#ec4647", icon: "calculator" });
  const [loadedFor, setLoadedFor] = React.useState<string | null>(null);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [lookOpen, setLookOpen] = React.useState(false);
  const [numberOpen, setNumberOpen] = React.useState(false);
  const [typedOpen, setTypedOpen] = React.useState(false);
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);

  React.useEffect(() => setTargetId(initialId ?? NEW), [initialId]);

  const all = React.useMemo(() => categories ?? [], [categories]);
  const byId = React.useMemo(() => new Map(all.map((c) => [c.id, c])), [all]);
  const target = targetId !== NEW ? byId.get(targetId) : undefined;
  const calculated = all.filter((c) => c.type === "CALCULATED");

  // Load the target's saved formula once categories are available.
  React.useEffect(() => {
    if (!categories || loadedFor === targetId) return;
    if (targetId === NEW) {
      editor.set([], true);
      setMeta({ name: "", description: "", color: nextCategoryColor(categories.map((c) => c.color)), icon: "calculator" });
    } else {
      const tg = categories.find((c) => c.id === targetId);
      if (!tg) return;
      editor.set(tg.formula ?? [], true);
      setMeta({ name: tg.name, description: tg.description ?? "", color: tg.color, icon: tg.icon });
    }
    setLoadedFor(targetId);
    setNameError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories, targetId, loadedFor]);

  /* ---------------- derived values ---------------- */

  const values = React.useMemo(() => {
    const m = new Map<string, number | null>();
    for (const [id, v] of categoryValues(all, points)) m.set(id, v.value);
    return m;
  }, [all, points]);

  const library = React.useMemo(() => all.filter((c) => c.id !== targetId), [all, targetId]);
  const blocked = React.useMemo(() => (targetId === NEW ? new Set<string>() : new Set(transitiveDependents(toGraphNodes(all), targetId))), [all, targetId]);

  const tokens = editor.tokens;
  const parsed = React.useMemo(() => parseFormula(tokens, (id) => byId.get(id)?.name ?? "Unknown"), [tokens, byId]);
  const refs = referencedCategoryIds(tokens);
  const missing = refs.filter((id) => !byId.has(id));
  const cycle = React.useMemo(() => (targetId === NEW || !tokens.length ? null : detectCycle(toGraphNodes(all), targetId, tokens)), [all, targetId, tokens]);
  const evaluation = parsed.ok && !cycle && !missing.length ? evaluateAst(parsed.ast, (id) => values.get(id) ?? null) : null;
  const result = evaluation?.ok ? evaluation.value : null;
  const errorIndex = !parsed.ok ? parsed.error.tokenIndex : evaluation && !evaluation.ok ? evaluation.tokenIndex : null;

  // Structural comparison (token ids don't matter).
  const shape = (ts: FormulaToken[]) => formulaToString(ts, (id) => `#${id}`);
  const dirty =
    loadedFor === targetId &&
    (shape(tokens) !== shape(target?.formula ?? []) ||
      (target ? meta.name !== target.name || meta.description !== (target.description ?? "") : tokens.length > 0 || meta.name.trim() !== ""));
  const nameValid = meta.name.trim().length > 0 && meta.name.trim().length <= 60;
  const divByZero = !!evaluation && !evaluation.ok && evaluation.reason === "division-by-zero";
  const formulaOk = tokens.length > 0 && parsed.ok && !cycle && !missing.length && !divByZero;
  const canSave = formulaOk && nameValid;
  const saving = create.isPending || update.isPending;

  // Ask before leaving with unsaved changes (the website's beforeunload).
  const [leaving, setLeaving] = React.useState(false);
  usePreventRemove(dirty && !saving && !leaving, ({ repeat }) => {
    void confirm(DISCARD).then((ok) => {
      if (!ok) return;
      setLeaving(true);
      repeat();
    });
  });

  const codeOf = (id: string) => byId.get(id)?.code ?? "?";
  const nameOf = (id: string) => byId.get(id)?.name ?? "Unknown";
  const breakdown = refs
    .map((id) => byId.get(id))
    .filter((c): c is Category => !!c)
    .map((c) => ({ c, v: values.get(c.id) ?? null }));
  const absSum = breakdown.reduce((s, b) => s + Math.abs(b.v ?? 0), 0);

  /* ---------------- actions ---------------- */

  const goTo = (id: string) => {
    setLoadedFor(null);
    setTargetId(id);
    router.setParams({ id: id === NEW ? "" : id });
  };
  const switchTarget = async (id: string) => {
    if (id === targetId) return;
    if (dirty && !(await confirm(DISCARD))) return;
    goTo(id);
  };

  const save = async () => {
    if (!nameValid) {
      setNameError(`Give the ${terms.calculated} a name.`);
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (!canSave) return;
    try {
      if (target) {
        await update.mutateAsync({ id: target.id, input: { name: meta.name.trim(), description: meta.description.trim() || null, formula: tokens, type: "CALCULATED" } });
      } else {
        const created = await create.mutateAsync({
          name: meta.name.trim(),
          description: meta.description.trim() || null,
          color: meta.color,
          icon: meta.icon,
          type: "CALCULATED",
          formula: tokens,
        });
        setTargetId(created.id);
        router.setParams({ id: created.id });
      }
    } catch (e) {
      const msg = errorMessage(e);
      if (/name/i.test(msg)) setNameError(msg);
      toast.error(msg);
    }
  };

  /* ---------------- render ---------------- */

  if (isLoading) {
    return (
      <View className="flex-1 gap-4 px-4 pt-5">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </View>
    );
  }
  if (error) {
    return (
      <View className="flex-1 px-4 pt-5">
        <ErrorState error={error} onRetry={() => refetch()} />
      </View>
    );
  }

  const title = (
    <View className="mb-5 gap-1.5">
      <View className="flex-row items-center gap-1.5">
        <Text accessibilityRole="header" className="text-2xl font-semibold tracking-tight">
          {terms.builder}
        </Text>
        <FormulaHelpButton />
      </View>
      <Text className="text-sm text-muted-foreground">{`Combine ${terms.categories} with + − × ÷ into one total that updates as you add expenses.`}</Text>
    </View>
  );

  const normalCount = all.filter((c) => c.type === "NORMAL").length;
  if (normalCount === 0) {
    return (
      <ScrollView contentContainerClassName="px-4 pt-5 pb-16">
        {title}
        <Card>
          <EmptyState
            icon={Sigma}
            title={`You need some ${terms.categories} first`}
            description={
              terms.business
                ? "Create ledgers (e.g. Staff A salary, Staff B salary), then add them together here as a group."
                : "Create expense categories (e.g. Train Tickets, Bus Tickets), then combine them here."
            }
            action={<Button onPress={() => openCategory({ type: "NORMAL" })}>{`Create ${terms.category}`}</Button>}
          />
        </Card>
      </ScrollView>
    );
  }

  const formulaCodes = formulaToString(tokens, codeOf, { pretty: true });
  const formulaNames = formulaToString(tokens, nameOf, { pretty: true });
  const displayName = meta.name.trim() || `New ${terms.calculated}`;
  const resultText = result === null ? "—" : money(result);

  // One plain-language line telling the person what to do next.
  const status: { state: CheckState; text: string } = !tokens.length
    ? { state: "idle", text: `Add ${terms.categories} to start your formula` }
    : !parsed.ok
      ? { state: "error", text: parsed.error.message }
      : missing.length
        ? { state: "error", text: `Remove blocks for deleted ${terms.categories}` }
        : cycle
          ? { state: "error", text: "This formula would create a circular dependency" }
          : divByZero && evaluation && !evaluation.ok
            ? { state: "error", text: evaluation.message }
            : !nameValid
              ? { state: "warn", text: "Formula looks good — now give it a name" }
              : target && !dirty
                ? { state: "ok", text: "All changes saved" }
                : { state: "ok", text: target ? "Ready to save your changes" : "Ready to create" };

  const targetOptions: SelectOption[] = [
    { value: NEW, label: `New ${terms.calculated}`, left: <Icon as={Plus} size={16} className="text-primary" /> },
    ...calculated.map((c) => ({ value: c.id, label: c.name, left: <CategoryIcon icon={c.icon} color={c.color} size="xs" /> })),
  ];

  return (
    <View className="flex-1">
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerClassName="px-4 pt-5" contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}>
        {title}
        {calculated.length > 0 && <Select value={targetId} onChange={(v) => void switchTarget(v)} options={targetOptions} title={`${terms.Calculated} to edit`} className="mb-4" />}

        {/* Step 1 — name & look */}
        <Card className="mb-4 p-4">
          <View className="flex-row items-start justify-between gap-3">
            <Step n={1} done={nameValid} title={`Name your ${terms.calculated}`} hint={target ? `${target.code} · editing a saved ${terms.calculated}` : "This is how it will appear in reports and lists."} />
            {target && (
              <Button variant="ghost" size="sm" iconRight={ArrowRight} onPress={() => router.push({ pathname: "/categories/[id]", params: { id: target.id } })}>
                Details
              </Button>
            )}
          </View>
          <View className="mt-4 flex-row gap-3">
            <Field label="Icon">
              {target ? (
                <CategoryIcon icon={meta.icon} color={meta.color} className="h-11 w-11" />
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel="Choose colour and icon" onPress={() => setLookOpen(true)}>
                  <CategoryIcon icon={meta.icon} color={meta.color} className="h-11 w-11" />
                  <View className="absolute -bottom-1 -right-1 h-5 w-5 items-center justify-center rounded-full border border-border bg-card">
                    <Icon as={Palette} size={12} className="text-muted-foreground" />
                  </View>
                </Pressable>
              )}
            </Field>
            <Field label="Name" error={nameError ?? undefined} required className="flex-1">
              <Input
                value={meta.name}
                maxLength={60}
                placeholder={terms.business ? "e.g. Total staff salary" : "e.g. Total travel"}
                invalid={!!nameError}
                onChangeText={(name) => {
                  setMeta((m) => ({ ...m, name }));
                  setNameError(null);
                }}
              />
            </Field>
          </View>
          <Field label="Description" className="mt-3">
            <Input maxLength={240} value={meta.description} placeholder="Optional" onChangeText={(description) => setMeta((m) => ({ ...m, description }))} />
          </Field>
        </Card>

        {/* Step 2 — formula */}
        <Card className="mb-4 gap-4 p-4">
          <Step n={2} done={formulaOk} title="Build the formula" hint={`Tap a ${terms.category} below to add it, then add an operator between items.`} />
          <OperatorPalette editor={editor} onNumber={() => setNumberOpen(true)} />
          <Workspace editor={editor} byId={byId} values={values} money={money} errorIndex={errorIndex} displayName={displayName} resultText={resultText} hasResult={result !== null} />
          <SelectionBar editor={editor} byId={byId} />
          <Pressable onPress={() => setTypedOpen(true)} className="flex-row items-center gap-1.5 self-start" hitSlop={6}>
            <Icon as={Keyboard} size={14} className="text-muted-foreground" />
            <Text className="text-xs font-medium text-muted-foreground">{`Prefer typing? Enter the formula with ${terms.category} codes`}</Text>
          </Pressable>
        </Card>

        <Library categories={library} values={values} money={money} blockedIds={blocked} onAdd={(id) => editor.insert({ kind: "category", categoryId: id })} />

        {/* Live result & checks */}
        <Card className="mb-4 overflow-hidden">
          <LinearGradient colors={["#4f46e5", "#7c3aed", "#6d28d9"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 20 }}>
            <View className="flex-row items-center gap-1.5">
              <Icon as={Calculator} size={14} className="text-white/70" />
              <Text className="text-xs font-medium uppercase tracking-wide text-white/70">Live result</Text>
            </View>
            <Text numberOfLines={1} className="mt-1 text-sm text-white/85">
              {displayName}
            </Text>
            <Text adjustsFontSizeToFit numberOfLines={1} className="mt-1 text-3xl font-semibold tracking-tight text-white">
              {resultText}
            </Text>
            <Text className="mt-3 rounded-lg bg-white/10 px-3 py-2 font-mono text-[13px] text-white">{formulaCodes || "Formula is empty"}</Text>
            {formulaNames ? <Text className="mt-2 text-xs text-white/75">{formulaNames}</Text> : null}
          </LinearGradient>
          <View className="gap-4 p-4">
            <View className="gap-2">
              <View>
                <Text className="text-sm font-medium">Preview period</Text>
                <Text numberOfLines={1} className="text-xs text-muted-foreground">
                  {describeRange(range, dateFormat)}
                </Text>
              </View>
              <DateRangeFilter state={rangeState} range={range} onChange={setRange} />
            </View>
            <View className="gap-2.5 border-t border-border pt-4" accessibilityLabel="Validation">
              <Check
                state={!tokens.length ? "idle" : parsed.ok ? "ok" : "error"}
                label="Valid expression"
                detail={!tokens.length ? `Add ${terms.categories} and operators` : parsed.ok ? undefined : parsed.error.message}
              />
              <Check
                state={!tokens.length ? "idle" : missing.length ? "error" : "ok"}
                label={`All referenced ${terms.categories} exist`}
                detail={missing.length ? `Remove blocks for deleted ${terms.categories}.` : undefined}
              />
              <Check
                state={!tokens.length ? "idle" : cycle ? "error" : "ok"}
                label="No circular dependencies"
                detail={cycle ? `Cycle: ${cycle.map((id) => (id === targetId ? displayName : nameOf(id))).join(" → ")}` : undefined}
              />
              <Check state={!evaluation ? "idle" : evaluation.ok ? "ok" : "error"} label="No division by zero" detail={evaluation && !evaluation.ok ? evaluation.message : undefined} />
            </View>
          </View>
        </Card>

        {breakdown.length > 0 && (
          <Card className="mb-4 p-4">
            <View className="mb-3 flex-row items-center justify-between gap-2">
              <Text className="text-sm font-semibold">Breakdown</Text>
              {target && <Badge variant="secondary">{`Used by ${target.dependentIds.length} formula${target.dependentIds.length === 1 ? "" : "s"}`}</Badge>}
            </View>
            <View className="gap-3">
              {breakdown.map(({ c, v }) => {
                const share = absSum > 0 ? (Math.abs(v ?? 0) / absSum) * 100 : 0;
                return (
                  <View key={c.id} className="gap-1.5">
                    <View className="flex-row items-center justify-between gap-3">
                      <View className="min-w-0 flex-1 flex-row items-center gap-2">
                        <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                        <Text numberOfLines={1} className="shrink text-sm">
                          {c.name}
                        </Text>
                      </View>
                      <Text className="text-sm font-medium">{v === null ? "—" : money(v)}</Text>
                    </View>
                    <View className="flex-row items-center gap-2">
                      <View className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <View className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: c.color }} />
                      </View>
                      <Text className="w-12 text-right text-[11px] text-muted-foreground">{formatPercent(share)}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </Card>
        )}
      </ScrollView>

      {/* Save bar: always on screen, so the main action is never below the fold. */}
      <View className="absolute inset-x-0 bottom-0 px-4" style={{ paddingBottom: Math.max(12, insets.bottom + 4) }} pointerEvents="box-none">
        <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-2.5 pl-3.5" style={{ shadowColor: "#0f172a", shadowOpacity: 0.15, shadowRadius: 16, elevation: 8 }}>
          <StateIcon state={status.state} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className={cn("text-sm font-medium", status.state === "error" && "text-destructive")}>
              {status.text}
            </Text>
            <Text numberOfLines={1} className="text-xs text-muted-foreground">
              {displayName} = <Text className="text-xs font-semibold text-foreground">{resultText}</Text>
            </Text>
          </View>
          {target && dirty && (
            <Button variant="ghost" size="sm" onPress={() => setLoadedFor(null)}>
              Discard
            </Button>
          )}
          <Button icon={Save} onPress={save} disabled={!formulaOk || (!!target && !dirty)} loading={saving}>
            {target ? "Save" : "Create"}
          </Button>
        </View>
      </View>

      <Dialog open={lookOpen} onOpenChange={setLookOpen} title="Colour and icon" bodyClassName="gap-4 pb-5" footer={<Button onPress={() => setLookOpen(false)}>Done</Button>}>
        <Field label="Colour">
          <ColorPicker value={meta.color} onChange={(color) => setMeta((m) => ({ ...m, color }))} />
        </Field>
        <Field label="Icon">
          <IconPicker value={meta.icon} color={meta.color} name={meta.name} onChange={(icon) => setMeta((m) => ({ ...m, icon }))} />
        </Field>
      </Dialog>

      <NumberDialog
        open={numberOpen}
        onOpenChange={setNumberOpen}
        title="Add a constant"
        description="e.g. multiply by 1.18 for tax, or divide by 12."
        submitLabel="Add number"
        onSubmit={(value) => editor.insert({ kind: "number", value })}
      />

      <TypedFormulaDialog
        open={typedOpen}
        onOpenChange={setTypedOpen}
        examples={library.slice(0, 3).map((c) => c.code)}
        onApply={(text) => {
          const codeMap = new Map(library.map((c) => [c.code.toUpperCase(), c.id]));
          editor.set(tokenizeText(text, (code) => codeMap.get(code)));
        }}
      />
    </View>
  );
}

/* Pieces ------------------------------------------------------------------- */

function StateIcon({ state }: { state: CheckState }) {
  const I = state === "warn" ? AlertTriangle : state === "error" ? XCircle : CheckCircle2;
  return (
    <Icon
      as={I}
      size={20}
      className={cn(state === "ok" && "text-success", state === "warn" && "text-warning", state === "error" && "text-destructive", state === "idle" && "text-muted-foreground/50")}
    />
  );
}

function Check({ state, label, detail }: { state: CheckState; label: string; detail?: string }) {
  return (
    <View className="flex-row gap-2.5">
      <View className="mt-0.5">
        <StateIcon state={state} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className={cn("text-sm font-medium", state === "idle" && "text-muted-foreground")}>{label}</Text>
        {detail ? <Text className={cn("text-xs", state === "error" ? "text-destructive" : "text-muted-foreground")}>{detail}</Text> : null}
      </View>
    </View>
  );
}

function Step({ n, title, hint, done }: { n: number; title: string; hint?: string; done?: boolean }) {
  return (
    <View className="min-w-0 flex-1 flex-row items-start gap-3">
      <View
        accessibilityLabel={done ? `Step ${n}, done` : `Step ${n}`}
        className={cn("h-7 w-7 items-center justify-center rounded-full border", done ? "border-success/30 bg-success/10" : "border-primary/30 bg-primary/10")}
      >
        {done ? <Icon as={CheckIcon} size={14} strokeWidth={3} className="text-success" /> : <Text className="text-xs font-semibold text-primary">{n}</Text>}
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-semibold leading-7">{title}</Text>
        {hint ? <Text className="text-xs text-muted-foreground">{hint}</Text> : null}
      </View>
    </View>
  );
}

function PaletteKey({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-11 min-w-11 items-center justify-center rounded-xl border border-border bg-card px-3 active:border-primary/50 active:bg-primary/5"
    >
      {children}
    </Pressable>
  );
}

function ToolKey({ icon, label, onPress, disabled }: { icon: LucideIcon; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn("h-11 w-11 items-center justify-center rounded-lg active:bg-accent", disabled && "opacity-40")}
    >
      <Icon as={icon} size={18} className="text-foreground" />
    </Pressable>
  );
}

function OperatorPalette({ editor, onNumber }: { editor: FormulaEditor; onNumber: () => void }) {
  const canBackspace = !!editor.selectedId || editor.caret > 0;
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center gap-2" accessibilityLabel="Operators">
        {OPERATORS.map((op) => (
          <PaletteKey key={op} label={OPERATOR_LABELS[op]} onPress={() => editor.insert({ kind: "operator", op })}>
            <Text className="text-lg font-semibold">{OPERATOR_GLYPHS[op]}</Text>
          </PaletteKey>
        ))}
        <PaletteKey label="Open parenthesis" onPress={() => editor.insert({ kind: "lparen" })}>
          <Text className="text-lg font-semibold">(</Text>
        </PaletteKey>
        <PaletteKey label="Close parenthesis" onPress={() => editor.insert({ kind: "rparen" })}>
          <Text className="text-lg font-semibold">)</Text>
        </PaletteKey>
        <PaletteKey label="Add a number" onPress={onNumber}>
          <View className="flex-row items-center gap-1">
            <Icon as={Hash} size={16} className="text-foreground" />
            <Text className="text-sm font-medium">Number</Text>
          </View>
        </PaletteKey>
      </View>
      <View className="flex-row items-center justify-end gap-1">
        <ToolKey icon={Delete} label="Backspace" onPress={() => editor.dispatch({ type: "backspace" })} disabled={!canBackspace} />
        <ToolKey icon={Undo2} label="Undo" onPress={editor.undo} disabled={!editor.canUndo} />
        <ToolKey icon={Redo2} label="Redo" onPress={editor.redo} disabled={!editor.canRedo} />
        <ToolKey icon={Eraser} label="Clear formula" onPress={editor.clear} disabled={!editor.tokens.length} />
      </View>
    </View>
  );
}

function CaretSlot({ index, editor, active }: { index: number; editor: FormulaEditor; active: boolean }) {
  return (
    <Pressable accessibilityLabel={`Insert at position ${index}`} hitSlop={{ top: 6, bottom: 6 }} onPress={() => editor.setCaret(index)} className="h-12 w-4 items-center justify-center">
      <View className={cn("h-8 w-[3px] rounded-full", active ? "bg-primary" : "bg-transparent")} />
    </Pressable>
  );
}

function Workspace({
  editor,
  byId,
  values,
  money,
  errorIndex,
  displayName,
  resultText,
  hasResult,
}: {
  editor: FormulaEditor;
  byId: Map<string, Category>;
  values: Map<string, number | null>;
  money: (n: number | null | undefined) => string;
  errorIndex: number | null;
  displayName: string;
  resultText: string;
  hasResult: boolean;
}) {
  const terms = useTerms();
  return (
    <Pressable accessibilityLabel="Formula workspace" onPress={() => editor.setCaret(editor.tokens.length)} className="min-h-[9.5rem] rounded-2xl border-2 border-dashed border-border bg-muted/20 p-3">
      {editor.tokens.length === 0 ? (
        <View className="min-h-[7.5rem] items-center justify-center gap-2">
          <Icon as={MousePointerClick} size={24} className="text-primary/70" />
          <Text className="text-center text-sm font-medium">{`Tap ${terms.categories} to add them`}</Text>
          <Text className="max-w-xs text-center text-xs text-muted-foreground">{`Pick a ${terms.category} from the list below. Add operators from the toolbar to combine them.`}</Text>
        </View>
      ) : (
        <View className="flex-row flex-wrap items-center gap-y-3">
          {editor.tokens.map((tk, i) => (
            <View key={tk.id} className="max-w-full flex-row items-center">
              <CaretSlot index={i} editor={editor} active={editor.caret === i && !editor.selectedId} />
              <TokenChip
                token={tk}
                category={tk.kind === "category" ? byId.get(tk.categoryId) : undefined}
                value={tk.kind === "category" ? values.get(tk.categoryId) : undefined}
                formatValue={money}
                selected={editor.selectedId === tk.id}
                invalid={errorIndex === i}
                onPress={() => editor.select(tk.id)}
              />
            </View>
          ))}
          <CaretSlot index={editor.tokens.length} editor={editor} active={editor.caret === editor.tokens.length && !editor.selectedId} />
        </View>
      )}
      <View className="mt-4 flex-row items-center gap-2 border-t border-dashed border-border pt-3">
        <Text numberOfLines={1} className="shrink font-medium text-muted-foreground">
          {displayName}
        </Text>
        <Text className="text-muted-foreground">=</Text>
        <Text numberOfLines={1} className={cn("shrink text-lg font-semibold", !hasResult && "text-muted-foreground")}>
          {resultText}
        </Text>
      </View>
    </Pressable>
  );
}

function SelectionBar({ editor, byId }: { editor: FormulaEditor; byId: Map<string, Category> }) {
  const terms = useTerms();
  const [numOpen, setNumOpen] = React.useState(false);
  const idx = editor.tokens.findIndex((tk) => tk.id === editor.selectedId);
  const token = idx >= 0 ? editor.tokens[idx] : null;
  if (!token) {
    return <Text className="text-xs text-muted-foreground">Tap a block to move, replace or remove it. The blinking bar marks where new items are inserted; tap a gap to move it.</Text>;
  }
  const name =
    token.kind === "category"
      ? byId.get(token.categoryId)?.name ?? terms.Category
      : token.kind === "operator"
        ? OPERATOR_LABELS[token.op]
        : token.kind === "number"
          ? `Number ${token.value}`
          : token.kind === "lparen"
            ? "Opening parenthesis"
            : "Closing parenthesis";
  return (
    <View className="gap-2 rounded-xl border border-border bg-muted/40 p-2">
      <Text numberOfLines={1} className="px-1 text-sm">
        <Text className="text-sm text-muted-foreground">Selected: </Text>
        <Text className="text-sm font-medium">{name}</Text>
      </Text>
      <View className="flex-row flex-wrap items-center gap-1">
        {token.kind === "operator" &&
          OPERATORS.map((op) => (
            <Button
              key={op}
              size="icon-sm"
              variant={token.op === op ? "default" : "outline"}
              accessibilityLabel={`Change to ${OPERATOR_LABELS[op]}`}
              onPress={() => editor.replace(token.id, { kind: "operator", op })}
            >
              <Text className={cn("text-base font-semibold", token.op === op ? "text-primary-foreground" : "text-foreground")}>{OPERATOR_GLYPHS[op]}</Text>
            </Button>
          ))}
        {token.kind === "number" && (
          <Button size="sm" variant="outline" icon={Hash} onPress={() => setNumOpen(true)}>
            Change
          </Button>
        )}
        <View className="ml-auto flex-row gap-1">
          <Button size="icon-sm" variant="outline" icon={ArrowLeft} accessibilityLabel="Move left" disabled={idx === 0} onPress={() => editor.move(token.id, -1)} />
          <Button size="icon-sm" variant="outline" icon={ArrowRight} accessibilityLabel="Move right" disabled={idx === editor.tokens.length - 1} onPress={() => editor.move(token.id, 1)} />
          <Button size="icon-sm" variant="outline" icon={Trash2} accessibilityLabel="Remove" onPress={() => editor.remove(token.id)} />
        </View>
      </View>
      {token.kind === "number" && (
        <NumberDialog
          open={numOpen}
          onOpenChange={setNumOpen}
          title="Change the number"
          initial={String(token.value)}
          submitLabel="Set"
          onSubmit={(value) => editor.replace(token.id, { kind: "number", value })}
        />
      )}
    </View>
  );
}

function NumberDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  initial = "",
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  submitLabel: string;
  initial?: string;
  onSubmit: (n: number) => void;
}) {
  const [v, setV] = React.useState(initial);
  React.useEffect(() => {
    if (open) setV(initial);
  }, [open, initial]);
  const n = Number(v.replace(",", "."));
  const valid = v.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 1e12;
  const submit = () => {
    if (!valid) return;
    onSubmit(Math.round(n * 1e6) / 1e6);
    onOpenChange(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onPress={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!valid} onPress={submit}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <Input autoFocus keyboardType="decimal-pad" value={v} onChangeText={setV} placeholder="0" accessibilityLabel="Number value" returnKeyType="done" onSubmitEditing={submit} />
    </Dialog>
  );
}

function TypedFormulaDialog({ open, onOpenChange, examples, onApply }: { open: boolean; onOpenChange: (o: boolean) => void; examples: string[]; onApply: (text: string) => void }) {
  const [typed, setTyped] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const apply = () => {
    if (!typed.trim()) return;
    try {
      onApply(typed);
      setTyped("");
      setErr(null);
      onOpenChange(false);
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Type a formula"
      description={`Use codes like ${examples.join(", ") || "C1, C2"} with + - * / and parentheses. It's converted into blocks you can keep editing.`}
      footer={
        <>
          <Button variant="outline" onPress={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!typed.trim()} onPress={apply}>
            Convert to blocks
          </Button>
        </>
      }
    >
      <Input
        autoFocus
        value={typed}
        onChangeText={(s) => {
          setTyped(s);
          setErr(null);
        }}
        placeholder="(C1 + C2) - C3"
        autoCapitalize="characters"
        autoCorrect={false}
        className="font-mono"
        accessibilityLabel="Formula text"
        invalid={!!err}
        returnKeyType="done"
        onSubmitEditing={apply}
      />
      {err ? <Text className="text-xs text-destructive">{err}</Text> : null}
    </Dialog>
  );
}

/** The website's CategoryLibrary: every other category with its value; tap to add. */
function Library({
  categories,
  values,
  money,
  blockedIds,
  onAdd,
}: {
  categories: Category[];
  values: Map<string, number | null>;
  money: (n: number | null | undefined) => string;
  blockedIds: Set<string>;
  onAdd: (categoryId: string) => void;
}) {
  const terms = useTerms();
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState(true);
  const filtered = React.useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? categories.filter((c) => c.name.toLowerCase().includes(s) || c.code.toLowerCase().includes(s)) : categories;
  }, [categories, q]);
  const normal = filtered.filter((c) => c.type === "NORMAL");
  const calc = filtered.filter((c) => c.type === "CALCULATED");

  const item = (c: Category) => {
    const blocked = blockedIds.has(c.id);
    const value = values.get(c.id);
    return (
      <Pressable
        key={c.id}
        accessibilityRole="button"
        accessibilityLabel={blocked ? `${c.name} (would create a circular dependency)` : `Add ${c.name} to the formula`}
        accessibilityState={{ disabled: blocked }}
        disabled={blocked}
        onPress={() => onAdd(c.id)}
        className={cn("flex-row items-center gap-2.5 rounded-xl border border-border bg-card p-1.5 pr-1 active:border-primary/50 active:bg-primary/5", blocked && "opacity-50")}
      >
        <CategoryIcon icon={c.icon} color={c.color} size="sm" />
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-1">
            <Text numberOfLines={1} className="shrink text-[13px] font-medium">
              {c.name}
            </Text>
            {c.type === "CALCULATED" && <Icon as={Calculator} size={12} className="text-primary" />}
          </View>
          <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
            <Text className="font-mono text-[11px] text-muted-foreground">{c.code}</Text> · {value === null ? "error" : money(value)}
          </Text>
        </View>
        <View className="h-10 w-10 items-center justify-center rounded-lg">
          <Icon as={blocked ? Lock : Plus} size={16} className={blocked ? "text-muted-foreground" : "text-primary"} />
        </View>
      </Pressable>
    );
  };

  return (
    <Card className="mb-4">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} className="flex-row items-center justify-between gap-2 px-4 pb-2 pt-4">
        <View className="flex-1">
          <Text className="text-[15px] font-semibold">{terms.Categories}</Text>
          <Text className="text-xs text-muted-foreground">Tap one to add it at the blinking bar</Text>
        </View>
        <View style={open ? { transform: [{ rotate: "180deg" }] } : undefined}>
          <Icon as={ChevronDown} size={16} className="text-muted-foreground" />
        </View>
      </Pressable>
      {open && (
        <View className="gap-4 px-3 pb-4">
          <View className="justify-center px-1">
            <View className="absolute left-4 z-10">
              <Icon as={Search} size={16} className="text-muted-foreground" />
            </View>
            <Input value={q} onChangeText={setQ} placeholder={`Search ${terms.categories}`} className="pl-9" autoCorrect={false} autoCapitalize="none" accessibilityLabel={`Search ${terms.categories}`} />
          </View>
          {filtered.length === 0 && <Text className="px-2 py-6 text-center text-sm text-muted-foreground">{`No ${terms.categories} match “${q}”.`}</Text>}
          {normal.length > 0 && (
            <View className="gap-1.5">
              <Text className="px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{terms.business ? "Ledgers" : "Expense categories"}</Text>
              {normal.map(item)}
            </View>
          )}
          {calc.length > 0 && (
            <View className="gap-1.5">
              <Text className="px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{terms.CalculatedPlural}</Text>
              {calc.map(item)}
            </View>
          )}
        </View>
      )}
    </Card>
  );
}
