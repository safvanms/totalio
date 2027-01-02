import * as React from "react";
import { Linking, Pressable, View } from "react-native";
import { router } from "expo-router";
import { ArrowDownLeft, ArrowUpRight, BookOpen, Building2, Crown, Download, History, Lock, MessageCircle, MoreHorizontal, Pencil, Phone, Plus, Search, Trash2, UserPlus, Users, Wallet, type LucideIcon } from "lucide-react-native";
import { Button, Card, CardDescription, CardTitle, Dialog, Field, Icon, Input, Skeleton, Text, Textarea, confirm, toast } from "~/components/ui";
import { useAddPartyEntry, useBusinessProfile, useCategories, useDeleteParty, useDeletePartyEntry, useParties, useSaveBusinessProfile, useSaveParty, useTakeInvoiceNumber } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { errorMessage } from "~/lib/api";
import { PAYMENTS } from "~/lib/config";
import { isLocalId } from "~/lib/outbox";
import { isOnline } from "~/lib/query-client";
import { kv, KEYS } from "~/lib/storage";
import { cn, pluralize } from "~/lib/utils";
import { useUser } from "~/stores/auth-store";
import { CategorySelect, ExpenseDateInput } from "~/features/expenses/parts";
import { ActionSheet, FormAlert, cleanAmount, useOpenSession } from "./kit";
import { shareInvoice } from "./invoice";
import { SourceIcon } from "./source-fields";
import { useMoneySources } from "./source-style";
import { todayKey } from "@/lib/dates";
import { BOOK_WORDS, bookTotals, duplicateMessage, duplicateParty, partyBalance, phoneDigits, sortParties } from "@/lib/party";
import { invoiceText, invoiceWhatsAppUrl, partyInvoice } from "@/lib/party-invoice";
import { formatMoneyFixed } from "@/lib/money";
import { sourceLabel, toOption, type MoneySource } from "@/lib/sources";
import type { BusinessProfile, Party, PartyBook, PartyEntry, PartyEntryKind } from "@/lib/types";
import { Motion } from "~/components/ui/motion";

/*
 * Credit Book (Totalio Business), on the Account tab, as on the
 * website (src/components/cash/money-book.tsx). Built for people who don't use
 * apps much: two big tabs ("To collect" / "To pay"), big numbers, one big button per action, plain
 * words, and green for money coming to you / red for money you have to pay,
 * always with words too.
 */

const TONE: Record<PartyBook, { text: string; bg: string; border: string; icon: LucideIcon }> = {
  IN: { text: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500", icon: ArrowDownLeft },
  OUT: { text: "text-rose-600 dark:text-rose-400", bg: "bg-rose-500/10", border: "border-rose-500", icon: ArrowUpRight },
};
const ADVANCE_TONE = "text-sky-600 dark:text-sky-400";

const AVATAR = ["bg-sky-500", "bg-violet-500", "bg-amber-500", "bg-emerald-500", "bg-rose-500", "bg-indigo-500", "bg-teal-500", "bg-orange-500"];
const avatarColor = (name: string) => AVATAR[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR.length];

function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  return (
    <View className={cn("items-center justify-center rounded-full", avatarColor(name))} style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text className="font-bold text-white" style={{ fontSize: Math.round(size * 0.42) }}>
        {name.trim().charAt(0).toUpperCase() || "?"}
      </Text>
    </View>
  );
}

/** What a balance means, in words: "₹450 to collect", "₹200 paid extra (advance)", "All paid". */
function useBalanceWords() {
  const { money } = useFormat();
  return (book: PartyBook, balance: number) => {
    const w = BOOK_WORDS[book];
    if (balance > 0) return { amount: money(balance), words: w.owed, tone: TONE[book].text };
    if (balance < 0) return { amount: money(-balance), words: w.advance, tone: ADVANCE_TONE };
    return { amount: "", words: w.settled, tone: "text-muted-foreground" };
  };
}

/* General plan: greyed out, with what it does and how to get it ------------------ */

export function MoneyBookLocked({ className }: { className?: string }) {
  const user = useUser();
  return (
    <Card accessibilityLabel="Credit Book (Totalio Business)" className={cn("overflow-hidden", className)}>
      <View className="items-center gap-2.5 px-5 pb-5 pt-8">
        <View className="h-12 w-12 items-center justify-center rounded-full bg-primary">
          <Icon as={BookOpen} size={22} className="text-primary-foreground" />
          <View className="absolute -bottom-0.5 -right-0.5 h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-muted">
            <Icon as={Lock} size={10} className="text-muted-foreground" />
          </View>
        </View>
        <CardTitle className="text-center">Credit Book</CardTitle>
        <CardDescription className="text-center">
          Write down who buys from you on credit and which suppliers you owe. See at a glance how much you have to collect and how much you have to pay, and send an invoice on WhatsApp.
        </CardDescription>
        {user.isDemo || !PAYMENTS ? (
          <Text className="mt-1 text-xs font-medium text-muted-foreground">Available on Totalio Business.</Text>
        ) : (
          <Button variant="outline" icon={Crown} className="mt-1 border-violet-300 dark:border-violet-400/40" textClassName="text-violet-700 dark:text-violet-300" onPress={() => router.push("/plans")}>
            Upgrade to Business
          </Button>
        )}
      </View>
      {/* A faded look at what it is like */}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="gap-2 px-4 pb-6 opacity-40">
        <View className="flex-row gap-2">
          {(["IN", "OUT"] as const).map((b) => (
            <View key={b} className="flex-1 rounded-xl border border-border px-3 py-3">
              <Text className="text-sm font-semibold">{BOOK_WORDS[b].title}</Text>
              <Text className="text-xs text-muted-foreground">{BOOK_WORDS[b].who}</Text>
            </View>
          ))}
        </View>
        {["Ramesh", "Lakshmi Stores"].map((n) => (
          <View key={n} className="flex-row items-center gap-3 rounded-xl border border-border p-2.5">
            <View className="h-9 w-9 items-center justify-center rounded-full bg-muted-foreground/40">
              <Text className="font-bold text-white">{n.charAt(0)}</Text>
            </View>
            <Text className="flex-1 text-sm font-medium">{n}</Text>
            <View className="h-3 w-16 rounded bg-muted" />
          </View>
        ))}
      </View>
    </Card>
  );
}

/* Business: the book --------------------------------------------------------------- */

/** Show the search box when a list has more than this many lines. */
const SEARCH_FROM = 10;

export function MoneyBookSection({ className }: { className?: string }) {
  const { data, isLoading, error } = useParties();
  const { money } = useFormat();
  const words = useBalanceWords();
  const [book, setBook] = React.useState<PartyBook>("IN");
  const [query, setQuery] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [view, setView] = React.useState<"people" | "history">("people");
  const [shown, setShown] = React.useState(HISTORY_PAGE);
  const { date } = useFormat();

  const all = React.useMemo(() => data ?? [], [data]);
  const inBook = all.filter((p) => p.book === book);
  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\s/g, "");
  const matches = (p: Party) => !q || p.name.toLowerCase().includes(q) || (!!qDigits && (p.phone ?? "").replace(/\s/g, "").includes(qDigits));
  const list = sortParties(inBook.filter(matches));
  // Every line written in this book, newest first (a note can match the search too).
  const history = inBook
    .flatMap((p) => p.entries.map((e) => ({ p, e })))
    .filter(({ p, e }) => matches(p) || (!!q && (e.note ?? "").toLowerCase().includes(q)))
    .sort((a, b) => b.e.date.localeCompare(a.e.date) || b.e.id.localeCompare(a.e.id));
  const totals = { IN: bookTotals(all.filter((p) => p.book === "IN")), OUT: bookTotals(all.filter((p) => p.book === "OUT")) };
  const t = totals[book];
  // Search only once a list is long enough to need it (or while a search is typed).
  const entryCount = inBook.reduce((n, p) => n + p.entries.length, 0);
  const searchable = !!query || (view === "people" ? inBook.length : entryCount) > SEARCH_FROM;
  const open = all.find((p) => p.id === openId) ?? null;

  return (
    <Card accessibilityLabel="Credit Book" className={cn("overflow-hidden", className)}>
      {/* Who is keeping this book: shown in reminders and on invoices */}
      <CompanyDetails className="px-3 pt-3" />

      {isLoading ? (
        // Tabs and the add button wait for the data, so no ₹0 totals flash first
        <View className="gap-3 p-3" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View className="flex-row gap-2">
            <Skeleton className="h-[104px] flex-1 rounded-2xl" />
            <Skeleton className="h-[104px] flex-1 rounded-2xl" />
          </View>
          <Skeleton className="h-14 rounded-xl" />
        </View>
      ) : (
        <>
      {/* Two big tabs */}
      <View accessibilityRole="tablist" accessibilityLabel="Customers or suppliers" className="flex-row gap-2 p-3">
        {(["IN", "OUT"] as const).map((b) => {
          const T = TONE[b];
          const active = book === b;
          return (
            <Pressable
              key={b}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${BOOK_WORDS[b].title}: ${money(totals[b].owed)}`}
              onPress={() => {
                setBook(b);
                setQuery("");
              }}
              className={cn("min-w-0 flex-1 rounded-2xl border-2 px-3 py-3", active ? cn(T.border, T.bg) : "border-transparent bg-muted/60")}
            >
              <View className="flex-row items-center gap-1.5">
                <Icon as={T.icon} size={20} className={active ? T.text : "text-foreground"} />
                <Text className={cn("text-base font-bold", active ? T.text : "text-foreground")}>{BOOK_WORDS[b].title}</Text>
              </View>
              <Text className="mt-0.5 text-xs text-muted-foreground">{BOOK_WORDS[b].who}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit className={cn("mt-1.5 text-xl font-bold", T.text)}>
                {money(totals[b].owed)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View className="gap-2 px-3 pb-3">
        <Button size="lg" icon={UserPlus} className="h-14 rounded-xl" textClassName="text-base font-semibold" onPress={() => setAdding(true)}>
          {`Add ${BOOK_WORDS[book].role}`}
        </Button>
        {searchable && (
          <View className="justify-center">
            <View className="absolute left-3 z-10" pointerEvents="none">
              <Icon as={Search} size={18} className="text-muted-foreground" />
            </View>
            <Input
              value={query}
              onChangeText={(v) => {
                setQuery(v);
                setShown(HISTORY_PAGE);
              }}
              placeholder={view === "people" ? "Search name or phone" : "Search name, phone or note"}
              accessibilityLabel={view === "people" ? "Search people" : "Search history"}
              autoCorrect={false}
              clearButtonMode="while-editing"
              className="h-12 rounded-xl pl-10 text-base"
            />
          </View>
        )}
        {inBook.length > 0 && (
          <View accessibilityRole="tablist" className="flex-row gap-1 rounded-xl bg-muted p-1">
            {(
              [
                ["people", book === "IN" ? "Customers" : "Suppliers", Users],
                ["history", "History", History],
              ] as const
            ).map(([v, label, I]) => (
              <Pressable
                key={v}
                accessibilityRole="tab"
                accessibilityState={{ selected: view === v }}
                onPress={() => setView(v)}
                className={cn("h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg", view === v && "bg-card")}
                style={view === v ? { shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 } : undefined}
              >
                <Icon as={I} size={16} className={view === v ? "text-foreground" : "text-muted-foreground"} />
                <Text className={cn("text-sm font-semibold", view === v ? "text-foreground" : "text-muted-foreground")}>{label}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
        </>
      )}

      {error ? (
        <Text className="px-4 pb-6 text-sm text-destructive">{errorMessage(error)}</Text>
      ) : isLoading ? (
        <View className="gap-2 px-4 pb-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </View>
      ) : !inBook.length ? (
        <View className="items-center gap-2 px-6 pb-8 pt-4">
          <Icon as={BookOpen} size={36} className="text-muted-foreground/60" />
          <Text className="font-medium">No one here yet</Text>
          <Text className="text-center text-sm text-muted-foreground">
            {book === "IN" ? "Add a customer who buys on credit. Then write down what they take and what they pay." : "Add a supplier or wholesaler you buy from on credit. Then write down what you take and what you pay."}
          </Text>
        </View>
      ) : view === "history" ? (
        <HistoryList rows={history.slice(0, shown)} more={history.length - shown} onMore={() => setShown((n) => n + HISTORY_PAGE)} onOpen={setOpenId} query={query} date={date} money={money} />
      ) : (
        <>
          {t.open > 0 && (
            <Text className="px-4 pb-2 text-xs text-muted-foreground">
              {pluralize(t.open, "person", "people")} {book === "IN" ? "still have to pay" : "still to be paid"}
              {t.advance > 0 ? ` · ${money(t.advance)} held as advance` : ""}
            </Text>
          )}
          <View className="gap-2 px-3 pb-4">
            {list.map((p) => {
              const b = partyBalance(p.entries);
              const w = words(p.book, b.balance);
              return (
                <Motion key={p.id}><Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${p.name}, ${w.amount ? `${w.amount} ${w.words}` : w.words}`}
                  onPress={() => setOpenId(p.id)}
                  className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-3 active:bg-muted/40"
                >
                  <Avatar name={p.name} />
                  <View className="min-w-0 flex-1">
                    <Text numberOfLines={1} className="text-base font-semibold">
                      {p.name}
                    </Text>
                    {p.phone ? (
                      <Text numberOfLines={1} className="text-xs text-muted-foreground">
                        {p.phone}
                      </Text>
                    ) : null}
                  </View>
                  <View className="max-w-[45%] items-end">
                    {w.amount ? (
                      <Text numberOfLines={1} adjustsFontSizeToFit className={cn("text-lg font-bold leading-tight", w.tone)}>
                        {w.amount}
                      </Text>
                    ) : null}
                    <Text numberOfLines={2} className={cn("text-right text-xs", w.amount ? "text-muted-foreground" : w.tone)}>
                      {w.words}
                    </Text>
                  </View>
                </Pressable></Motion>
              );
            })}
            {!list.length && <Text className="py-6 text-center text-sm text-muted-foreground">No one matches “{query}”.</Text>}
          </View>
        </>
      )}

      <PartyDialog
        open={adding}
        book={book}
        party={null}
        onClose={() => setAdding(false)}
        // Let the form slide away before the person's page opens.
        onCreated={(p) => setTimeout(() => setOpenId(p.id), 350)}
      />
      <PartySheet party={open} onClose={() => setOpenId(null)} />
    </Card>
  );
}

const HISTORY_PAGE = 30;

/** Every line written in a book, newest first, with whose it is. Tapping a line opens that person. */
function HistoryList({
  rows,
  more,
  onMore,
  onOpen,
  query,
  date,
  money,
}: {
  rows: { p: Party; e: PartyEntry }[];
  more: number;
  onMore: () => void;
  onOpen: (id: string) => void;
  query: string;
  date: (d: string) => string;
  money: (n: number) => string;
}) {
  if (!rows.length) return <Text className="px-6 pb-6 pt-2 text-center text-sm text-muted-foreground">{query.trim() ? `Nothing matches “${query}”.` : "Nothing written yet."}</Text>;
  return (
    <View className="px-3 pb-4">
      <View className="overflow-hidden rounded-2xl border border-border">
        {rows.map(({ p, e }, i) => {
          const credit = e.kind === "CREDIT";
          const label = BOOK_WORDS[p.book].kinds[e.kind].label;
          return (
            <Motion key={e.id}><Pressable
              accessibilityRole="button"
              accessibilityLabel={`${p.name}, ${label}, ${money(e.amount)}, ${date(e.date)}`}
              onPress={() => onOpen(p.id)}
              className={cn("flex-row items-center gap-3 px-3 py-2.5 active:bg-muted/50", i > 0 && "border-t border-border")}
            >
              <Avatar name={p.name} size={36} />
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-sm font-semibold">
                  {p.name}
                </Text>
                <Text numberOfLines={1} className="text-xs text-muted-foreground">
                  {label} · {date(e.date)}
                  {e.note ? ` · ${e.note}` : ""}
                </Text>
              </View>
              <Text className={cn("text-base font-bold", credit ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
                {credit ? "+" : "−"}
                {money(e.amount)}
              </Text>
            </Pressable></Motion>
          );
        })}
      </View>
      {more > 0 && (
        <Button variant="ghost" className="mt-2" onPress={onMore}>
          {`Show ${Math.min(more, HISTORY_PAGE)} more`}
        </Button>
      )}
    </View>
  );
}

/* One person ------------------------------------------------------------------------ */

function PartySheet({ party, onClose }: { party: Party | null; onClose: () => void }) {
  // Keep showing the last person while the sheet slides away.
  const [last, setLast] = React.useState(party);
  if (party && party !== last) setLast(party);
  const p = party ?? last;
  if (!p) return null;
  return <PartySheetBody key={p.id} open={!!party} p={p} onClose={onClose} />;
}

function PartySheetBody({ open, p, onClose }: { open: boolean; p: Party; onClose: () => void }) {
  const { money, date, currency } = useFormat();
  const { data: company } = useBusinessProfile();
  const words = useBalanceWords();
  const [entry, setEntry] = React.useState<PartyEntryKind | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [menu, setMenu] = React.useState(false);
  const [undoable, setUndoable] = React.useState<{ id: string; text: string } | null>(null);
  const delParty = useDeleteParty();
  const delEntry = useDeletePartyEntry();
  const b = partyBalance(p.entries);
  const w = words(p.book, b.balance);
  const W = BOOK_WORDS[p.book];
  const digits = phoneDigits(p.phone);
  const entries = [...p.entries].reverse();
  const kind = p.book === "IN" ? "invoice" : "statement";
  const takeNumber = useTakeInvoiceNumber();
  const [making, setMaking] = React.useState<"send" | "save" | null>(null);
  /**
   * Every invoice gets a new unique number; its PDF ("INV-0007-Name.pdf") opens in the
   * share sheet to save. Sending then opens this person's WhatsApp chat with the
   * invoice written out as the message (WhatsApp links can't carry the file itself).
   */
  const makeInvoice = async (how: "send" | "save") => {
    if (making) return;
    setMaking(how);
    try {
      const { number } = await takeNumber.mutateAsync();
      const invoice = partyInvoice(p, company, number);
      await shareInvoice(invoice, (n) => formatMoneyFixed(n, currency.code), date, `Save ${kind} ${number}`);
      const url = how === "send" ? invoiceWhatsAppUrl(p, invoiceText(p, invoice, money, date)) : null;
      if (url) await Linking.openURL(url);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setMaking(null);
    }
  };
  const waiting = isLocalId(p.id);

  // The "Undo" line after saving stays for a few seconds (toasts would sit behind this sheet).
  React.useEffect(() => {
    if (!undoable) return;
    const t = setTimeout(() => setUndoable(null), 8000);
    return () => clearTimeout(t);
  }, [undoable]);

  const open_ = (url: string) => void Linking.openURL(url).catch(() => toast.error("Couldn't open that on this phone."));

  const removeParty = async () => {
    const ok = await confirm({
      title: `Remove ${p.name}?`,
      message: `${p.name} and all ${pluralize(p.entries.length, "line")} of their history will be removed. Money already added to your accounts stays there.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    try {
      await delParty.mutateAsync(p.id);
      toast.success(`${p.name} removed`);
      onClose();
    } catch {
      /* the hook shows the error */
    }
  };

  const removeEntry = async (e: PartyEntry) => {
    const ok = await confirm({
      title: "Delete this line?",
      message: `${W.kinds[e.kind].label} · ${money(e.amount)} on ${date(e.date)}.${e.cashEntryId ? " It is also taken out of your money in." : e.expenseId ? " Its expense is also deleted." : ""}`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await delEntry.mutateAsync({ id: e.id });
      if (undoable?.id === e.id) setUndoable(null);
    } catch {
      /* the hook shows the error */
    }
  };

  const undo = async () => {
    if (!undoable) return;
    const id = undoable.id;
    setUndoable(null);
    try {
      await delEntry.mutateAsync({ id });
    } catch {
      /* the hook shows the error */
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="full"
      titleAlign="start"
      title={
        <View className="flex-row items-center gap-3">
          <Avatar name={p.name} size={56} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-2xl font-bold">
              {p.name}
            </Text>
            <Text numberOfLines={1} className="text-sm text-muted-foreground">
              {p.phone || (p.book === "IN" ? "Customer" : "Supplier")}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`More for ${p.name}`} hitSlop={8} onPress={() => setMenu(true)} className="h-10 w-10 items-center justify-center rounded-lg active:bg-accent">
            <Icon as={MoreHorizontal} size={20} className="text-muted-foreground" />
          </Pressable>
        </View>
      }
      bodyClassName="gap-5 pb-6"
    >
      {waiting ? (
        <View className="rounded-xl border border-warning/40 bg-warning/10 p-3">
          <Text className="text-sm">Waiting to sync. You can write down credit and payments once you&apos;re back online.</Text>
        </View>
      ) : null}

      {digits ? (
        <View className="flex-row gap-2">
          <Button variant="outline" icon={Phone} className="h-12 flex-1 rounded-xl" onPress={() => open_(`tel:+${digits}`)}>
            Call
          </Button>
          <Button variant="outline" icon={MessageCircle} className="h-12 flex-1 rounded-xl" loading={making === "send"} onPress={() => void makeInvoice("send")}>
            {`Send ${kind}`}
          </Button>
        </View>
      ) : null}
      {p.entries.length ? (
        <Button variant="ghost" size="sm" icon={Download} className="-mt-2" loading={making === "save"} onPress={() => void makeInvoice("save")}>
          {`Download ${kind} (PDF)`}
        </Button>
      ) : null}

      <View accessibilityRole="summary" className={cn("items-center rounded-2xl px-5 py-4", b.balance > 0 ? TONE[p.book].bg : "bg-muted/60")}>
        {w.amount ? (
          <>
            <Text numberOfLines={1} adjustsFontSizeToFit className={cn("text-4xl font-bold tracking-tight", w.tone)}>
              {w.amount}
            </Text>
            <Text className="mt-1 text-base text-muted-foreground">{w.words}</Text>
          </>
        ) : (
          <Text className="text-2xl font-bold text-muted-foreground">{w.words}</Text>
        )}
      </View>

      <View className="flex-row gap-3">
        {(["CREDIT", "PAYMENT"] as const).map((k) => {
          const K = W.kinds[k];
          const raise = k === "CREDIT";
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityHint={K.hint}
              onPress={() => setEntry(k)}
              className={cn("min-w-0 flex-1 items-start gap-2 rounded-2xl p-3.5 active:opacity-85", raise ? "bg-rose-600" : "bg-emerald-600")}
            >
              <View className="h-9 w-9 items-center justify-center rounded-full bg-white/20">
                <Icon as={raise ? Plus : Wallet} size={20} className="text-white" />
              </View>
              <Text className="text-[15px] font-bold leading-tight text-white">{K.label}</Text>
              <Text className="text-xs leading-snug text-white/85">{K.hint}</Text>
            </Pressable>
          );
        })}
      </View>

      {undoable ? (
        <View accessibilityRole="alert" className="flex-row items-center gap-3 rounded-xl border border-border bg-muted/50 px-3 py-2.5">
          <Text className="flex-1 text-sm">{undoable.text}</Text>
          <Button size="sm" variant="outline" loading={delEntry.isPending} onPress={() => void undo()}>
            Undo
          </Button>
        </View>
      ) : null}

      <View>
        <Text className="mb-2 text-sm font-semibold">History</Text>
        {!entries.length ? (
          <View className="rounded-xl bg-muted/50 px-4 py-6">
            <Text className="text-center text-sm text-muted-foreground">Nothing written yet. Use the buttons above.</Text>
          </View>
        ) : (
          <View className="rounded-2xl border border-border">
            {entries.map((e, i) => {
              const credit = e.kind === "CREDIT";
              return (
                <Motion key={e.id}><View className={cn("flex-row items-center gap-3 px-3.5 py-3", i > 0 && "border-t border-border")}>
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm font-medium">{W.kinds[e.kind].label}</Text>
                    <Text numberOfLines={2} className="text-xs text-muted-foreground">
                      {date(e.date)}
                      {e.note ? ` · ${e.note}` : ""}
                      {e.cashEntryId ? " · added to money in" : e.expenseId ? " · added to expenses" : ""}
                    </Text>
                  </View>
                  <Text className={cn("text-base font-bold", credit ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
                    {credit ? "+" : "−"}
                    {money(e.amount)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${W.kinds[e.kind].label} of ${money(e.amount)} on ${date(e.date)}`}
                    hitSlop={8}
                    onPress={() => void removeEntry(e)}
                    className="-mr-1 h-9 w-9 items-center justify-center rounded-lg active:bg-accent"
                  >
                    <Icon as={Trash2} size={18} className="text-muted-foreground" />
                  </Pressable>
                </View></Motion>
              );
            })}
          </View>
        )}
        <Text className="mt-2 text-[12px] text-muted-foreground">To fix a mistake, delete the line and add it again.</Text>
      </View>

      <ActionSheet
        open={menu}
        onOpenChange={setMenu}
        title={p.name}
        actions={[
          { label: "Edit name or phone", icon: Pencil, onPress: () => setEditing(true) },
          { label: `Remove ${p.name}`, icon: Trash2, destructive: true, onPress: () => void removeParty() },
        ]}
      />
      <EntryDialog party={p} kind={entry} onClose={() => setEntry(null)} onSaved={(id, text) => setUndoable(id ? { id, text } : null)} />
      <PartyDialog open={editing} book={p.book} party={p} onClose={() => setEditing(false)} />
    </Dialog>
  );
}

/* Add / edit a person ------------------------------------------------------------------ */

function PartyDialog(props: { open: boolean; book: PartyBook; party: Party | null; onClose: () => void; onCreated?: (p: Party) => void }) {
  const session = useOpenSession(props.open);
  return <PartyDialogBody key={session} {...props} />;
}

function PartyDialogBody({ open, book, party, onClose, onCreated }: { open: boolean; book: PartyBook; party: Party | null; onClose: () => void; onCreated?: (p: Party) => void }) {
  const save = useSaveParty();
  const add = useAddPartyEntry();
  const { data: parties } = useParties();
  const [name, setName] = React.useState(party?.name ?? "");
  const [phone, setPhone] = React.useState(party?.phone ?? "");
  const [note, setNote] = React.useState(party?.note ?? "");
  const [opening, setOpening] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    if (!name.trim()) return setError("Enter a name.");
    // A phone number is one person: never twice in the same book (it may be in both).
    const dup = duplicateParty(parties ?? [], { id: party?.id, book, name, phone });
    if (dup) return setError(duplicateMessage(dup, book));
    const n = Number(opening);
    if (!party && n > 0 && !isOnline()) return setError("You are offline. Leave the old balance empty for now, or connect to the internet.");
    setError(null);
    setBusy(true);
    try {
      const saved = await save.mutateAsync({ id: party?.id, book, name, phone, note });
      if (!party && n > 0) await add.mutateAsync({ party: saved, input: { kind: "CREDIT", amount: n, date: todayKey(), note: "Old balance" } });
      toast.success(party ? "Saved" : `${saved.name} added`);
      onClose();
      if (!party) onCreated?.(saved);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      popup
      title={party ? `Edit ${party.name}` : book === "IN" ? "Add a customer" : "Add a supplier"}
      footer={
        <>
          <Button variant="outline" size="lg" onPress={onClose}>
            Cancel
          </Button>
          <Button size="lg" loading={busy} onPress={() => void submit()}>
            {party ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <Field label="Name" required>
        <Input className="h-12 text-base" placeholder="e.g. Ramesh, Kumar Traders" maxLength={60} autoComplete="off" autoCapitalize="words" value={name} onChangeText={setName} />
      </Field>
      <Field label="Phone number">
        <Input className="h-12 text-base" keyboardType="phone-pad" inputMode="tel" autoComplete="tel" placeholder="98470 12345" maxLength={20} value={phone} onChangeText={setPhone} />
      </Field>
      {!party && (
        <Field label={book === "IN" ? "They already owe you (optional)" : "You already owe them (optional)"}>
          <Input className="h-12 text-base" keyboardType="decimal-pad" inputMode="decimal" placeholder="0" value={opening} onChangeText={(x) => setOpening(cleanAmount(x))} />
        </Field>
      )}
      <Field label="Note">
        <Textarea placeholder="Optional, e.g. place or shop" maxLength={300} value={note} onChangeText={setNote} />
      </Field>
      <FormAlert message={error} />
    </Dialog>
  );
}

/* Company details ------------------------------------------------------------------------ */

/** The shop or company keeping this book, with its biller and phone. A button until it is filled in. */
function CompanyDetails({ className }: { className?: string }) {
  const { data: profile, isLoading } = useBusinessProfile();
  const [editing, setEditing] = React.useState(false);
  if (isLoading)
    return (
      <View className={className}>
        <Skeleton className="h-14 rounded-2xl" />
      </View>
    );
  return (
    <View className={className}>
      {profile ? (
        <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-muted/30 px-3 py-2.5">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <Icon as={Building2} size={20} className="text-primary" />
          </View>
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="font-semibold leading-tight">
              {profile.name}
            </Text>
            <Text numberOfLines={1} className="text-xs text-muted-foreground">
              {[profile.biller, profile.phone].filter(Boolean).join(" · ") || "Company details"}
            </Text>
          </View>
          <Pressable onPress={() => setEditing(true)} accessibilityRole="button" accessibilityLabel="Edit company details" hitSlop={8} className="h-9 w-9 items-center justify-center rounded-full active:bg-muted">
            <Icon as={Pencil} size={18} className="text-muted-foreground" />
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={() => setEditing(true)} accessibilityRole="button" className="flex-row items-center gap-3 rounded-2xl border border-dashed border-border px-3 py-2.5 active:opacity-80">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <Icon as={Building2} size={20} className="text-primary" />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="font-semibold leading-tight">Add company details</Text>
            <Text className="text-xs text-muted-foreground">Your shop name, address and phone, for invoices</Text>
          </View>
          <Icon as={Plus} size={20} className="text-primary" />
        </Pressable>
      )}
      <CompanyDialog open={editing} profile={profile ?? null} onClose={() => setEditing(false)} />
    </View>
  );
}

function CompanyDialog(props: { open: boolean; profile: BusinessProfile | null; onClose: () => void }) {
  const session = useOpenSession(props.open);
  return <CompanyDialogBody key={session} {...props} />;
}

function CompanyDialogBody({ open, profile, onClose }: { open: boolean; profile: BusinessProfile | null; onClose: () => void }) {
  const save = useSaveBusinessProfile();
  const [name, setName] = React.useState(profile?.name ?? "");
  const [biller, setBiller] = React.useState(profile?.biller ?? "");
  const [address, setAddress] = React.useState(profile?.address ?? "");
  const [phone, setPhone] = React.useState(profile?.phone ?? "");
  const [email, setEmail] = React.useState(profile?.email ?? "");
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    if (!name.trim()) return setError("Enter your shop or company name.");
    if (!address.trim()) return setError("Enter your address.");
    if (!phone.trim()) return setError("Enter a phone number.");
    setError(null);
    try {
      await save.mutateAsync({ name, biller, address, phone, email });
      toast.success("Company details saved");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      popup
      title="Company details"
      footer={
        <>
          <Button variant="outline" size="lg" onPress={onClose}>
            Cancel
          </Button>
          <Button size="lg" loading={save.isPending} onPress={() => void submit()}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Concern / company / shop name" required>
        <Input className="h-12 text-base" placeholder="e.g. Kumar Traders" maxLength={80} autoCapitalize="words" value={name} onChangeText={setName} />
      </Field>
      <Field label="Biller name">
        <Input className="h-12 text-base" placeholder="e.g. Ramesh Kumar" maxLength={60} autoCapitalize="words" autoComplete="name" value={biller} onChangeText={setBiller} />
      </Field>
      <Field label="Address" required>
        <Textarea placeholder="e.g. MG Road, Kochi 682016" maxLength={200} autoComplete="street-address" value={address} onChangeText={setAddress} />
      </Field>
      <Field label="Phone" required>
        <Input className="h-12 text-base" keyboardType="phone-pad" inputMode="tel" autoComplete="tel" placeholder="98470 12345" maxLength={20} value={phone} onChangeText={setPhone} />
      </Field>
      <Field label="Email">
        <Input className="h-12 text-base" keyboardType="email-address" inputMode="email" autoCapitalize="none" autoComplete="email" placeholder="Optional" maxLength={254} value={email} onChangeText={setEmail} />
      </Field>
      <FormAlert message={error} />
    </Dialog>
  );
}

/* Add credit or a payment ------------------------------------------------------------------- */

const LEDGER_KEY = `${KEYS.prefs}.book-ledger`;

function EntryDialog(props: { party: Party; kind: PartyEntryKind | null; onClose: () => void; onSaved: (id: string, text: string) => void }) {
  // Keep the last kind while the sheet slides away.
  const [last, setLast] = React.useState(props.kind);
  if (props.kind && props.kind !== last) setLast(props.kind);
  const session = useOpenSession(!!props.kind);
  const kind = props.kind ?? last;
  if (!kind) return null;
  return <EntryDialogBody key={session} {...props} open={!!props.kind} kind={kind} />;
}

function EntryDialogBody({ open, party, kind, onClose, onSaved }: { open: boolean; party: Party; kind: PartyEntryKind; onClose: () => void; onSaved: (id: string, text: string) => void }) {
  const add = useAddPartyEntry();
  const { money } = useFormat();
  const t = useTerms();
  const { options, fallback } = useMoneySources();
  const { data: categories } = useCategories();
  const normal = (categories ?? []).filter((c) => c.type === "NORMAL");
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState(todayKey());
  const [note, setNote] = React.useState("");
  const [toAccount, setToAccount] = React.useState(false);
  const [source, setSource] = React.useState<MoneySource>({ sourceType: fallback.sourceType, bankName: fallback.bankName });
  const [ledger, setLedger] = React.useState<string | null>(() => kv.get(LEDGER_KEY));
  const [error, setError] = React.useState<string | null>(null);

  const W = BOOK_WORDS[party.book];
  const K = W.kinds[kind];
  const n = Number(amount);
  const before = partyBalance(party.entries).balance;
  const after = before + (kind === "CREDIT" ? n : -n);
  const payment = kind === "PAYMENT";
  // A remembered ledger that was deleted since doesn't count.
  const ledgerId = ledger && normal.some((c) => c.id === ledger) ? ledger : null;
  const accounts = options.length ? options : [toOption(null)];
  const preview =
    party.book === "IN"
      ? after > 0
        ? `${party.name} will owe you ${money(after)}`
        : after < 0
          ? `${party.name} will have ${money(-after)} extra (advance)`
          : `${party.name} will be all paid`
      : after > 0
        ? `You will owe ${party.name} ${money(after)}`
        : after < 0
          ? `You will have paid ${party.name} ${money(-after)} extra (advance)`
          : `You will be all paid with ${party.name}`;

  const submit = async () => {
    if (!(n > 0)) return setError("Enter the amount.");
    if (payment && toAccount && party.book === "OUT" && !ledgerId) return setError(`Pick the ${t.category} to record this payment in.`);
    setError(null);
    try {
      if (ledgerId) kv.set(LEDGER_KEY, ledgerId);
      const id = await add.mutateAsync({
        party,
        input: { kind, amount: n, date, note, addTo: payment && toAccount ? { sourceType: source.sourceType, bankName: source.bankName, categoryId: party.book === "OUT" ? ledgerId : null } : null },
      });
      onSaved(id, `${K.label}: ${money(n)} saved.`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      popup
      title={`${K.label} · ${party.name}`}
      description={K.hint}
      footer={
        <>
          <Button variant="outline" size="lg" onPress={onClose}>
            Cancel
          </Button>
          <Button size="lg" loading={add.isPending} className={kind === "CREDIT" ? "bg-rose-600" : "bg-emerald-600"} onPress={() => void submit()}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Amount" required>
        <Input autoFocus className="h-14 text-2xl font-bold" keyboardType="decimal-pad" inputMode="decimal" placeholder="0" value={amount} onChangeText={(x) => setAmount(cleanAmount(x))} />
      </Field>
      <Field label="Date">
        <ExpenseDateInput value={date} onChange={setDate} />
      </Field>
      <Field label="Description" hint="Optional">
        <Textarea
          placeholder={payment ? "e.g. Paid by GPay, part payment" : party.book === "IN" ? "What did they take? e.g. 5 kg rice, 2 bags cement" : "What did you take? e.g. 10 boxes of tea"}
          maxLength={300}
          value={note}
          onChangeText={setNote}
        />
      </Field>

      {payment && (
        <View className="gap-2.5 rounded-2xl border border-border p-3">
          <Text className="text-[15px] font-semibold">{party.book === "IN" ? "Add this money to your account?" : "Take this money from your account?"}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Add to an account" className="flex-row gap-2">
            {[
              { v: true, label: "Yes" },
              { v: false, label: "No, only note it" },
            ].map((o) => {
              const on = toAccount === o.v;
              return (
                <Pressable
                  key={String(o.v)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => setToAccount(o.v)}
                  className={cn("h-12 flex-1 items-center justify-center rounded-xl border border-border active:bg-accent", on && "border-primary bg-primary/10")}
                >
                  <Text className={cn("text-[15px] font-semibold", on && "text-primary")}>{o.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {toAccount && (
            <View className="gap-2.5">
              <View accessibilityRole="radiogroup" accessibilityLabel="Which account" className="flex-row flex-wrap gap-2">
                {accounts.map((o) => {
                  const active = toOption(source).key === o.key;
                  return (
                    <Pressable
                      key={o.key}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      onPress={() => setSource({ sourceType: o.sourceType, bankName: o.bankName })}
                      className={cn("h-11 flex-row items-center gap-2 rounded-full border border-border px-4 active:bg-accent", active && "border-primary bg-primary/10")}
                    >
                      <SourceIcon source={o} className={active ? "text-primary" : "text-foreground"} />
                      <Text className={cn("text-sm font-medium", active && "text-primary")}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {party.book === "OUT" && (
                <Field label={`Record as an expense in (${t.category})`}>
                  <CategorySelect categories={normal} value={ledgerId} onChange={setLedger} placeholder="e.g. Purchases" />
                </Field>
              )}
              <Text className="text-xs text-muted-foreground">
                {party.book === "IN" ? `${money(n || 0)} will be added to ${sourceLabel(source)}.` : `${money(n || 0)} will be taken from ${sourceLabel(source)} as an expense.`}
              </Text>
            </View>
          )}
        </View>
      )}

      {n > 0 && (
        <View accessibilityLiveRegion="polite" className="rounded-xl bg-muted/60 px-3 py-2.5">
          <Text className="text-sm font-medium">{preview}.</Text>
        </View>
      )}
      <FormAlert message={error} />
    </Dialog>
  );
}
