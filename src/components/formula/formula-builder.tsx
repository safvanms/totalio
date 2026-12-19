"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { AlertTriangle, ArrowRight, Calculator, Check as CheckIcon, CheckCircle2, Keyboard, Palette, Plus, Save, Sigma, XCircle } from "lucide-react";
import { toast } from "sonner";
import { FormulaHelpButton } from "./formula-help";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, Input, Skeleton } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/overlays";
import { CategoryIcon, EmptyState, ErrorState, PageHeader } from "@/components/shared/common";
import { ColorPicker, IconPicker } from "@/components/shared/pickers";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { useCategories, useCreateCategory, useExpensePoints, useUpdateCategory } from "@/hooks/use-data";
import { useDateRange } from "@/hooks/use-date-range";
import { useFormat } from "@/hooks/use-settings";
import { categoryValues, toGraphNodes } from "@/lib/analytics";
import { errorMessage } from "@/lib/api-client";
import { nextCategoryColor } from "@/lib/constants";
import { describeRange } from "@/lib/dates";
import {
  detectCycle,
  evaluateAst,
  formulaToString,
  parseFormula,
  referencedCategoryIds,
  tokenizeText,
  transitiveDependents,

  type FormulaToken,
} from "@/lib/formula";
import { cn, formatPercent } from "@/lib/utils";
import { useDialogs } from "@/stores/dialog-store";
import { CategoryLibrary } from "./category-library";
import { TokenChip } from "./token-chip";
import { FormulaWorkspace, OperatorPalette, SelectionBar } from "./workspace";
import { useFormulaEditor, type NewToken } from "./use-formula-editor";
import { useTerms } from "@/hooks/use-terms";

const NEW = "__new__";

/** Prefer the pointer position (works for touch too); fall back to nearest centre. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  if (hits.length) {
    const tokenHit = hits.find((h) => h.id !== "workspace");
    return tokenHit ? [tokenHit] : hits;
  }
  return closestCenter(args);
};

type CheckState = "ok" | "error" | "warn" | "idle";

function Check({ state, label, detail }: { state: CheckState; label: string; detail?: string }) {
  const Icon = state === "ok" ? CheckCircle2 : state === "warn" ? AlertTriangle : state === "error" ? XCircle : CheckCircle2;
  return (
    <li className="flex gap-2.5">
      <Icon
        className={cn(
          "mt-0.5 h-4 w-4 shrink-0",
          state === "ok" && "text-success",
          state === "warn" && "text-warning",
          state === "error" && "text-destructive",
          state === "idle" && "text-muted-foreground/40",
        )}
        aria-label={state}
      />
      <span className="min-w-0 text-sm">
        <span className={cn("font-medium", state === "idle" && "text-muted-foreground")}>{label}</span>
        {detail && <span className={cn("block break-words text-xs", state === "error" ? "text-destructive" : "text-muted-foreground")}>{detail}</span>}
      </span>
    </li>
  );
}

export function FormulaBuilder({ initialId }: { initialId: string | null }) {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const { data: categories, isLoading, error, refetch } = useCategories();
  const { state: rangeState, range, setState: setRange } = useDateRange("builder");
  const { data: points = [] } = useExpensePoints(range);
  const { money, dateFormat } = useFormat();
  const openCategory = useDialogs((s) => s.openCategory);
  const create = useCreateCategory();
  const update = useUpdateCategory();

  const editor = useFormulaEditor();
  const [targetId, setTargetId] = useState<string>(initialId ?? NEW);
  const [meta, setMeta] = useState({ name: "", description: "", color: "#ec4647", icon: "calculator" });
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [pendingTarget, setPendingTarget] = useState<string | null>(null);
  const [activeDrag, setActiveDrag] = useState<{ token: FormulaToken } | null>(null);
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  useEffect(() => setTargetId(initialId ?? NEW), [initialId]);

  const all = useMemo(() => categories ?? [], [categories]);
  const terms = useTerms();
  const byId = useMemo(() => new Map(all.map((c) => [c.id, c])), [all]);
  const target = targetId !== NEW ? byId.get(targetId) : undefined;
  const calculated = all.filter((c) => c.type === "CALCULATED");

  // Load the target's saved formula once categories are available.
  useEffect(() => {
    if (!categories || loadedFor === targetId) return;
    if (targetId === NEW) {
      editor.set([], true);
      setMeta({ name: "", description: "", color: nextCategoryColor(categories.map((c) => c.color)), icon: "calculator" });
    } else {
      const t = categories.find((c) => c.id === targetId);
      if (!t) return;
      editor.set(t.formula ?? [], true);
      setMeta({ name: t.name, description: t.description ?? "", color: t.color, icon: t.icon });
    }
    setLoadedFor(targetId);
    setNameError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories, targetId, loadedFor]);

  /* ---------------- derived values ---------------- */

  const values = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const [id, v] of categoryValues(all, points)) m.set(id, v.value);
    return m;
  }, [all, points]);

  const library = useMemo(() => all.filter((c) => c.id !== targetId), [all, targetId]);
  const blocked = useMemo(() => {
    if (targetId === NEW) return new Set<string>();
    return new Set(transitiveDependents(toGraphNodes(all), targetId));
  }, [all, targetId]);

  const tokens = editor.tokens;
  const parsed = useMemo(() => parseFormula(tokens, (id) => byId.get(id)?.name ?? "Unknown"), [tokens, byId]);
  const refs = referencedCategoryIds(tokens);
  const missing = refs.filter((id) => !byId.has(id));
  const cycle = useMemo(() => {
    if (targetId === NEW || !tokens.length) return null;
    return detectCycle(toGraphNodes(all), targetId, tokens);
  }, [all, targetId, tokens]);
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
  const nameRef = useRef<HTMLInputElement>(null);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const codeOf = (id: string) => byId.get(id)?.code ?? "?";
  const nameOf = (id: string) => byId.get(id)?.name ?? "Unknown";
  const breakdown = refs
    .map((id) => byId.get(id))
    .filter((c): c is NonNullable<typeof c> => !!c)
    .map((c) => ({ c, v: values.get(c.id) ?? null }));
  const absSum = breakdown.reduce((s, b) => s + Math.abs(b.v ?? 0), 0);

  /* ---------------- drag and drop ---------------- */

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragStart = (e: DragStartEvent) => {
    const d = e.active.data.current as { source: string; categoryId?: string; token?: NewToken } | undefined;
    if (d?.source === "library" && d.categoryId) setActiveDrag({ token: { id: "drag", kind: "category", categoryId: d.categoryId } });
    else if (d?.source === "palette" && d.token) setActiveDrag({ token: { id: "drag", ...d.token } as FormulaToken });
    else {
      const t = tokens.find((x) => x.id === e.active.id);
      if (t) setActiveDrag({ token: t });
    }
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveDrag(null);
    const d = active.data.current as { source: string; categoryId?: string; token?: NewToken } | undefined;
    if (!d) return;
    if (d.source === "workspace") {
      const from = tokens.findIndex((t) => t.id === active.id);
      if (!over) {
        // Dropped outside the workspace: remove the block.
        editor.remove(String(active.id));
        return;
      }
      const to = tokens.findIndex((t) => t.id === over.id);
      if (from >= 0 && to >= 0) editor.reorder(from, to);
      return;
    }
    if (!over) return;
    const newToken: NewToken | null =
      d.source === "library" && d.categoryId ? { kind: "category", categoryId: d.categoryId } : d.source === "palette" && d.token ? d.token : null;
    if (!newToken) return;
    let at = tokens.length;
    const overIdx = tokens.findIndex((t) => t.id === over.id);
    if (overIdx >= 0) {
      const translated = active.rect.current.translated;
      const centerX = translated ? translated.left + translated.width / 2 : 0;
      at = centerX > over.rect.left + over.rect.width / 2 ? overIdx + 1 : overIdx;
    }
    editor.insert(newToken, at);
  };

  /* ---------------- actions ---------------- */

  const switchTarget = (id: string) => {
    if (id === targetId) return;
    if (dirty) return setPendingTarget(id);
    goTo(id);
  };
  const goTo = (id: string) => {
    setLoadedFor(null);
    setTargetId(id);
    router.replace(id === NEW ? "/formula-builder" : `/formula-builder?id=${id}`, { scroll: false });
  };

  const applyTyped = () => {
    try {
      const codeMap = new Map(library.map((c) => [c.code.toUpperCase(), c.id]));
      const t = tokenizeText(typed, (code) => codeMap.get(code));
      editor.set(t);
      setTyped("");
      setTypedError(null);
    } catch (e) {
      setTypedError(errorMessage(e));
    }
  };

  const save = async () => {
    if (!nameValid) {
      setNameError(`Give the ${terms.calculated} a name.`);
      nameRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      nameRef.current?.focus({ preventScroll: true });
      return;
    }
    if (!canSave) return;
    try {
      if (target) {
        await update.mutateAsync({
          id: target.id,
          input: { name: meta.name.trim(), description: meta.description.trim() || null, formula: tokens, type: "CALCULATED" },
        });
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
        router.replace(`/formula-builder?id=${created.id}`, { scroll: false });
      }
    } catch (e) {
      const msg = errorMessage(e);
      if (/name/i.test(msg)) setNameError(msg);
      toast.error(msg);
    }
  };

  /* ---------------- render ---------------- */

  // The first render must match the server (which never has data yet); this page
  // hydrates inside a Suspense boundary, often after the categories already arrived.
  if (isLoading || !hydrated) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-64" />
        <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)_340px]">
          <Skeleton className="h-96 rounded-2xl" />
          <Skeleton className="h-96 rounded-2xl" />
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  const normalCount = all.filter((c) => c.type === "NORMAL").length;
  if (normalCount === 0) {
    return (
      <>
        <PageHeader title={<FormulaTitle />} />
        <Card>
          <EmptyState
            icon={Sigma}
            title={`You need some ${terms.categories} first`}
            description={
              terms.business
                ? "Create ledgers (e.g. Staff A salary, Staff B salary), then add them together here as a group."
                : "Create expense categories (e.g. Train Tickets, Bus Tickets), then combine them here."
            }
            action={<Button onClick={() => openCategory({ type: "NORMAL" })}>Create {terms.category}</Button>}
          />
        </Card>
      </>
    );
  }

  const formulaCodes = formulaToString(tokens, codeOf, { pretty: true });
  const formulaNames = formulaToString(tokens, nameOf, { pretty: true });
  const displayName = meta.name.trim() || `New ${terms.calculated}`;
  const saving = create.isPending || update.isPending;
  const resultText = result === null ? "—" : money(result);

  // One plain-language line telling the user what to do next.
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
              ? { state: "warn", text: `Formula looks good — now give it a name` }
              : target && !dirty
                ? { state: "ok", text: "All changes saved" }
                : { state: "ok", text: target ? "Ready to save your changes" : `Ready to create` };

  const resultLabel = (
    <>
      <span className="min-w-0 truncate font-medium text-muted-foreground" title={displayName}>
        {displayName}
      </span>
      <span className="text-muted-foreground">=</span>
      <span className={cn("tabular truncate text-lg font-semibold", result === null ? "text-muted-foreground" : "text-foreground")}>{resultText}</span>
    </>
  );

  return (
    <>
      <PageHeader
        title={<FormulaTitle />}
        description={`Combine ${terms.categories} with + − × ÷ into one total that updates as you add expenses.`}
        actions={
          // Only useful once there is something saved to switch to.
          calculated.length > 0 && (
          <Select value={targetId} onValueChange={switchTarget}>
            <SelectTrigger className="w-full sm:w-64" aria-label={`${terms.Calculated} to edit`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value={NEW}>
                <Plus className="h-4 w-4 text-primary" /> New {terms.calculated}
              </SelectItem>
              {calculated.length > 0 && <SelectSeparator />}
              {calculated.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                  <span className="truncate">{c.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          )
        }
      />

      <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveDrag(null)}>
        {/* Step 1 — name & look: first on every screen size */}
        <Card className="mb-4 p-4 sm:mb-5 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <Step n={1} done={nameValid} title={`Name your ${terms.calculated}`} hint={target ? `${target.code} · editing a saved ${terms.calculated}` : "This is how it will appear in reports and lists."} />
            {target && (
              <Button asChild variant="ghost" size="sm" className="shrink-0">
                <Link href={`/categories/${target.id}`}>
                  Details <ArrowRight />
                </Link>
              </Button>
            )}
          </div>
          {/* One grid so the icon, Name and Description share the same label row and input height. */}
          <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-3 sm:gap-x-4 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
            <Field label="Icon">
            {target ? (
              <CategoryIcon icon={meta.icon} color={meta.color} className="h-11 w-11 sm:h-10 sm:w-10" />
            ) : (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="Choose colour and icon"
                    title="Choose colour and icon"
                    className="relative shrink-0 rounded-xl transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <CategoryIcon icon={meta.icon} color={meta.color} className="h-11 w-11 sm:h-10 sm:w-10" />
                    <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-sm">
                      <Palette className="h-3 w-3" />
                    </span>
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))] space-y-4">
                  <Field label="Colour">
                    <ColorPicker value={meta.color} onChange={(color) => setMeta((m) => ({ ...m, color }))} />
                  </Field>
                  <Field label="Icon">
                    <div className="max-h-48 overflow-y-auto pr-1 scrollbar-thin">
                      <IconPicker value={meta.icon} color={meta.color} name={meta.name} onChange={(icon) => setMeta((m) => ({ ...m, icon }))} />
                    </div>
                  </Field>
                </PopoverContent>
              </Popover>
            )}
            </Field>
              <Field label="Name" htmlFor="fb-name" error={nameError ?? undefined} required>
                <Input
                  ref={nameRef}
                  id="fb-name"
                  value={meta.name}
                  maxLength={60}
                  placeholder={terms.business ? "e.g. Total staff salary" : "e.g. Total travel"}
                  aria-invalid={!!nameError}
                  onChange={(e) => {
                    setMeta((m) => ({ ...m, name: e.target.value }));
                    setNameError(null);
                  }}
                />
              </Field>
              <Field label="Description" htmlFor="fb-desc" className="col-span-2 md:col-span-1">
                <Input id="fb-desc" maxLength={240} value={meta.description} placeholder="Optional" onChange={(e) => setMeta((m) => ({ ...m, description: e.target.value }))} />
              </Field>
          </div>
        </Card>

        <div className="grid min-w-0 items-start gap-4 sm:gap-5 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_340px] 2xl:grid-cols-[300px_minmax(0,1fr)_380px]">
          {/* Left: library */}
          <div className="min-w-0 lg:row-span-2 xl:row-span-1 lg:sticky lg:top-24">
            <CategoryLibrary categories={library} values={values} formatValue={(n) => money(n)} blockedIds={blocked} onAdd={(id) => editor.insert({ kind: "category", categoryId: id })} />
          </div>

          {/* Centre: build the formula */}
          <section aria-label="Formula workspace" className="min-w-0 space-y-4 sm:space-y-5">

            {/* Step 2 — formula */}
            <Card className="space-y-4 p-4 sm:p-5">
              <Step
                n={2}
                done={formulaOk}
                title="Build the formula"
                hint={
                  <>
                    Tap <span className="font-semibold text-foreground">+</span> on a {terms.category} (or drag it in), then add an operator between items.
                  </>
                }
              />
              <OperatorPalette editor={editor} />
              <FormulaWorkspace editor={editor} categoriesById={byId} values={values} formatValue={(n) => money(n)} errorIndex={errorIndex} resultLabel={resultLabel} />
              <SelectionBar editor={editor} categoriesById={byId} />
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="link" size="xs" className="h-auto px-0 text-muted-foreground">
                    <Keyboard /> Prefer typing? Enter the formula with {terms.category} codes
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-[min(26rem,calc(100vw-2rem))]">
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      applyTyped();
                    }}
                  >
                    <p className="text-sm font-medium">Type a formula</p>
                    <p className="text-xs text-muted-foreground">
                      Use codes like {library.slice(0, 3).map((c) => c.code).join(", ")} with + − × ÷ and parentheses. It&apos;s converted into blocks you can keep editing.
                    </p>
                    <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="(C1 + C2) - C3" className="font-mono" aria-label="Formula text" />
                    {typedError && <p className="text-xs text-destructive">{typedError}</p>}
                    <Button type="submit" size="sm" disabled={!typed.trim()}>
                      Convert to blocks
                    </Button>
                  </form>
                </PopoverContent>
              </Popover>
            </Card>
          </section>

          {/* Right: result & checks */}
          <aside aria-label="Formula preview" className="min-w-0 space-y-4 sm:space-y-5 lg:col-start-2 xl:sticky xl:top-24 xl:col-start-auto">
            <Card className="overflow-hidden">
              <div className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-violet-700 p-5 text-white">
                <div className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl" aria-hidden />
                <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-white/70">
                  <Calculator className="h-3.5 w-3.5" /> Live result
                </p>
                <p className="mt-1 truncate text-sm text-white/85" title={displayName}>
                  {displayName}
                </p>
                <p className="tabular mt-1 break-all text-3xl font-semibold tracking-tight">{resultText}</p>
                <p className="mt-3 break-words rounded-lg bg-white/10 px-3 py-2 font-mono text-[13px]">{formulaCodes || "Formula is empty"}</p>
                {formulaNames && <p className="mt-2 break-words text-xs text-white/75">{formulaNames}</p>}
              </div>
              <div className="space-y-4 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">Preview period</p>
                    <p className="truncate text-xs text-muted-foreground">{describeRange(range, dateFormat)}</p>
                  </div>
                  <DateRangeFilter variant="select" state={rangeState} range={range} onChange={setRange} className="w-auto" selectClassName="w-40" />
                </div>
                <ul className="space-y-2.5 border-t pt-4" aria-label="Validation">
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
                  <Check
                    state={!evaluation ? "idle" : evaluation.ok ? "ok" : "error"}
                    label="No division by zero"
                    detail={evaluation && !evaluation.ok ? evaluation.message : undefined}
                  />
                </ul>
              </div>
            </Card>

            {breakdown.length > 0 && (
              <Card className="p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">Breakdown</p>
                  {target && (
                    <Badge variant="secondary">
                      Used by {target.dependentIds.length} formula{target.dependentIds.length === 1 ? "" : "s"}
                    </Badge>
                  )}
                </div>
                <ul className="space-y-3">
                  {breakdown.map(({ c, v }) => {
                    const share = absSum > 0 ? (Math.abs(v ?? 0) / absSum) * 100 : 0;
                    return (
                      <li key={c.id} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="flex min-w-0 items-center gap-2">
                            <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                            <span className="truncate" title={c.name}>
                              {c.name}
                            </span>
                          </span>
                          <span className="tabular shrink-0 font-medium">{v === null ? "—" : money(v)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full transition-all" style={{ width: `${share}%`, backgroundColor: c.color }} />
                          </div>
                          <span className="tabular w-12 text-right text-[11px] text-muted-foreground">{formatPercent(share)}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}
          </aside>
        </div>

        {/* Save bar: always on screen, so the main action is never below the fold. */}
        <div className="sticky bottom-[calc(max(0.75rem,env(safe-area-inset-bottom,0px))+4.5rem)] z-30 mt-5 md:bottom-4">
          <div className="flex items-center gap-3 rounded-2xl border bg-card/95 p-2.5 pl-3.5 shadow-elevated backdrop-blur-xl sm:p-3 sm:pl-5">
            <StateIcon state={status.state} className="h-5 w-5" />
            <div className="min-w-0 flex-1">
              <p className={cn("truncate text-sm font-medium", status.state === "error" && "text-destructive")} title={status.text}>
                {status.text}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                <span className="hidden xs:inline">{displayName} = </span>
                <span className="tabular font-semibold text-foreground">{resultText}</span>
              </p>
            </div>
            {target && dirty && (
              <Button variant="ghost" size="sm" onClick={() => setLoadedFor(null)} className="shrink-0">
                Discard
              </Button>
            )}
            <Button onClick={save} disabled={!formulaOk || (!!target && !dirty)} loading={saving} className="shrink-0 sm:h-11 sm:px-5">
              <Save />
              {target ? "Save" : "Create"}
              <span className="hidden md:inline">{target ? " changes" : ` ${terms.calculated}`}</span>
            </Button>
          </div>
        </div>

        <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
          {activeDrag ? (
            <TokenChip
              token={activeDrag.token}
              category={activeDrag.token.kind === "category" ? byId.get(activeDrag.token.categoryId) : undefined}
              value={activeDrag.token.kind === "category" ? values.get(activeDrag.token.categoryId) : undefined}
              formatValue={(n) => money(n)}
              overlay
            />
          ) : null}
        </DragOverlay>
      </DndContext>

      <ConfirmDialog
        open={!!pendingTarget}
        onOpenChange={(o) => !o && setPendingTarget(null)}
        title="Discard unsaved changes?"
        description="Your changes to this formula haven't been saved."
        confirmLabel="Discard"
        onConfirm={() => {
          if (pendingTarget) goTo(pendingTarget);
          setPendingTarget(null);
        }}
      />
    </>
  );
}

function StateIcon({ state, className }: { state: CheckState; className?: string }) {
  const Icon = state === "warn" ? AlertTriangle : state === "error" ? XCircle : CheckCircle2;
  return (
    <Icon
      aria-hidden
      className={cn(
        "shrink-0",
        state === "ok" && "text-success",
        state === "warn" && "text-warning",
        state === "error" && "text-destructive",
        state === "idle" && "text-muted-foreground/50",
        className,
      )}
    />
  );
}

function Step({ n, title, hint, done }: { n: number; title: string; hint?: React.ReactNode; done?: boolean }) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1",
          done ? "bg-success/10 text-success ring-success/30" : "bg-primary/10 text-primary ring-primary/30",
        )}
        aria-label={done ? `Step ${n}, done` : `Step ${n}`}
      >
        {done ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : n}
      </span>
      <div className="min-w-0">
        <p className="font-semibold leading-7">{title}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

function FormulaTitle() {
  const terms = useTerms();
  return (
    <span className="inline-flex items-center gap-1.5">
      {terms.builder}
      <FormulaHelpButton />
    </span>
  );
}
