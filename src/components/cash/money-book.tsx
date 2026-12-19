"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, BookOpen, Building2, Crown, Download, History, Lock, MessageCircle, MoreHorizontal, Pencil, Phone, Plus, Search, Trash2, UserPlus, Users, Wallet } from "lucide-react";
import { DateField } from "@/components/shared/date-field";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/overlays";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CategorySelect } from "@/components/shared/pickers";
import { SourceIcon, useMoneySources } from "@/components/cash/source-fields";
import { useAddPartyEntry, useBusinessProfile, useCategories, useDeleteParty, useDeletePartyEntry, useParties, useSaveBusinessProfile, useSaveParty, useTakeInvoiceNumber } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { useTerms } from "@/hooks/use-terms";
import { useUser } from "@/components/auth/user-context";
import { errorMessage } from "@/lib/api-client";
import { todayKey } from "@/lib/dates";
import { BOOK_WORDS, bookTotals, duplicateMessage, duplicateParty, partyBalance, phoneDigits, sortParties } from "@/lib/party";
import { invoiceText, invoiceWhatsAppUrl, partyInvoice } from "@/lib/party-invoice";
import { formatMoneyFixed } from "@/lib/money";
import { sourceLabel, toOption, type MoneySource } from "@/lib/sources";
import type { BusinessProfile, Party, PartyBook, PartyEntryKind } from "@/lib/types";
import { cn, pluralize } from "@/lib/utils";

/*
 * Credit Book (Totalio Business), on the Account page. Built for
 * people who don't use apps much: two big tabs, big numbers, one big button
 * per action, plain words, and green for money coming to you / red for money
 * you have to pay, always with words too.
 */

const TONE: Record<PartyBook, { text: string; bg: string; icon: typeof ArrowDownLeft }> = {
  IN: { text: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-500/10", icon: ArrowDownLeft },
  OUT: { text: "text-rose-600 dark:text-rose-400", bg: "bg-rose-500/10", icon: ArrowUpRight },
};

const AVATAR = ["bg-sky-500", "bg-violet-500", "bg-amber-500", "bg-emerald-500", "bg-rose-500", "bg-indigo-500", "bg-teal-500", "bg-orange-500"];
const avatarColor = (name: string) => AVATAR[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR.length];

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold text-white", avatarColor(name), className)}>
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** What a balance means, in words: "₹450 to collect", "₹200 paid in advance", "All settled". */
function useBalanceWords() {
  const { money } = useFormat();
  return (book: PartyBook, balance: number) => {
    const w = BOOK_WORDS[book];
    if (balance > 0) return { amount: money(balance), words: w.owed, tone: TONE[book].text };
    if (balance < 0) return { amount: money(-balance), words: w.advance, tone: "text-sky-600 dark:text-sky-400" };
    return { amount: "", words: w.settled, tone: "text-muted-foreground" };
  };
}

/* General plan: greyed-out, with what it does and how to get it ------------------ */

export function MoneyBookLocked({ className }: { className?: string }) {
  const user = useUser();
  return (
    <Card role="region" aria-label="Credit Book (Totalio Business)" className={cn("relative min-h-[24rem] overflow-hidden sm:min-h-[20rem]", className)}>
      <div aria-hidden className="pointer-events-none select-none p-4 opacity-45 grayscale sm:p-6">
        <div className="grid grid-cols-2 gap-2">
          {(["IN", "OUT"] as const).map((b) => (
            <div key={b} className="rounded-xl border px-3 py-3">
              <p className="text-sm font-semibold">{BOOK_WORDS[b].title}</p>
              <p className="text-xs text-muted-foreground">{BOOK_WORDS[b].who}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 space-y-2">
          {["Ramesh", "Lakshmi Stores"].map((n) => (
            <div key={n} className="flex items-center gap-3 rounded-xl border p-2.5">
              <Avatar name={n} className="h-9 w-9 text-base" />
              <span className="flex-1 text-sm font-medium">{n}</span>
              <span className="h-3 w-16 rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-card/70 px-6 text-center backdrop-blur-[1px]">
        <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
          <BookOpen className="h-6 w-6" aria-hidden />
          <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-muted text-muted-foreground">
            <Lock className="h-2.5 w-2.5" aria-hidden />
          </span>
        </span>
        <CardTitle className="text-base">Credit Book</CardTitle>
        <CardDescription className="max-w-md">
          Write down who buys from you on credit and which suppliers you owe. See at a glance how much you have to collect and how much you have to pay, and send an invoice on WhatsApp.
        </CardDescription>
        {user.isDemo ? (
          <p className="text-xs font-medium text-muted-foreground">Available on Totalio Business.</p>
        ) : (
          <Button asChild variant="outline" className="mt-1 border-violet-300 text-violet-700 hover:bg-violet-50 dark:border-violet-400/40 dark:text-violet-300 dark:hover:bg-violet-500/10">
            <Link href="/pricing">
              <Crown /> Upgrade to Business
            </Link>
          </Button>
        )}
      </div>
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
  const [book, setBook] = useState<PartyBook>("IN");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<"people" | "history">("people");
  const [shown, setShown] = useState(HISTORY_PAGE);
  const { date } = useFormat();

  const all = useMemo(() => data ?? [], [data]);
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
    <Card role="region" aria-label="Credit Book" id="money-book" className={cn("min-w-0 overflow-hidden", className)}>
      {/* Who is keeping this book: shown in reminders and on invoices */}
      <CompanyDetails className="px-3 pt-3 sm:px-4 sm:pt-4" />

      {isLoading ? (
        // Tabs and the add button wait for the data, so no ₹0 totals flash first
        <div className="space-y-3 p-3 sm:p-4" aria-hidden>
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-[104px] rounded-2xl" />
            <Skeleton className="h-[104px] rounded-2xl" />
          </div>
          <Skeleton className="h-12 rounded-xl" />
        </div>
      ) : (
        <>
      {/* Two big tabs */}
      <div className="grid grid-cols-2 gap-2 p-3 sm:p-4" role="tablist" aria-label="Customers or suppliers">
        {(["IN", "OUT"] as const).map((b) => {
          const T = TONE[b];
          const active = book === b;
          return (
            <button
              key={b}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setBook(b)}
              className={cn(
                "rounded-2xl border-2 px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4",
                active ? (b === "IN" ? "border-emerald-500 bg-emerald-500/[0.07]" : "border-rose-500 bg-rose-500/[0.07]") : "border-transparent bg-muted/60 hover:bg-muted",
              )}
            >
              <span className={cn("flex items-center gap-1.5 text-base font-bold", active ? T.text : "text-foreground")}>
                <T.icon className="h-5 w-5" aria-hidden /> {BOOK_WORDS[b].title}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{BOOK_WORDS[b].who}</span>
              <span className={cn("tabular mt-1.5 block truncate text-xl font-bold", T.text)}>{money(totals[b].owed)}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 px-3 pb-3 sm:px-4">
        <Button size="lg" className="h-12 flex-1 rounded-xl text-base sm:flex-none" onClick={() => setAdding(true)}>
          <UserPlus className="!h-5 !w-5" /> Add {book === "IN" ? "customer" : "supplier"}
        </Button>
        {searchable && (
          <div className="relative min-w-[12rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShown(HISTORY_PAGE);
              }}
              placeholder={view === "people" ? "Search name or phone" : "Search name, phone or note"}
              aria-label={view === "people" ? "Search people" : "Search history"}
              className="h-12 rounded-xl pl-9 text-base"
            />
          </div>
        )}
      </div>
        </>
      )}

      {inBook.length > 0 && (
        <div role="tablist" aria-label="Show" className="mx-3 mb-3 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:mx-4">
          {(
            [
              ["people", book === "IN" ? "Customers" : "Suppliers"],
              ["history", "History"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn(
                "flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                view === v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {v === "people" ? <Users className="h-4 w-4" aria-hidden /> : <History className="h-4 w-4" aria-hidden />} {label}
            </button>
          ))}
        </div>
      )}

      {error ? (
        <p className="px-6 pb-6 text-sm text-destructive">{errorMessage(error)}</p>
      ) : isLoading ? (
        <div className="space-y-2 px-4 pb-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : !inBook.length ? (
        <div className="flex flex-col items-center gap-2 px-6 pb-8 pt-4 text-center">
          <BookOpen className="h-9 w-9 text-muted-foreground/60" />
          <p className="font-medium">No one here yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {book === "IN" ? "Add a customer who buys on credit. Then write down what they take and what they pay." : "Add a supplier or wholesaler you buy from on credit. Then write down what you take and what you pay."}
          </p>
        </div>
      ) : view === "history" ? (
        <HistoryList rows={history.slice(0, shown)} more={history.length - shown} onMore={() => setShown((n) => n + HISTORY_PAGE)} onOpen={setOpenId} query={query} date={date} money={money} />
      ) : (
        <>
          {t.open > 0 && (
            <p className="px-4 pb-2 text-xs text-muted-foreground sm:px-6">
              {pluralize(t.open, "person", "people")} {book === "IN" ? "still have to pay" : "still to be paid"}
              {t.advance > 0 ? ` · ${money(t.advance)} held as advance` : ""}
            </p>
          )}
          <ul className="space-y-2 px-3 pb-4 sm:px-4">
            {list.map((p) => {
              const b = partyBalance(p.entries);
              const w = words(p.book, b.balance);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(p.id)}
                    className="flex w-full min-w-0 items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Avatar name={p.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-semibold">{p.name}</span>
                      {p.phone && <span className="block truncate text-xs text-muted-foreground">{p.phone}</span>}
                    </span>
                    <span className="shrink-0 text-right">
                      {w.amount && <span className={cn("tabular block text-lg font-bold leading-tight", w.tone)}>{w.amount}</span>}
                      <span className={cn("block text-xs", w.amount ? "text-muted-foreground" : w.tone)}>{w.words}</span>
                    </span>
                  </button>
                </li>
              );
            })}
            {!list.length && <li className="py-6 text-center text-sm text-muted-foreground">No one matches “{query}”.</li>}
          </ul>
        </>
      )}

      <PartyDialog open={adding} book={book} party={null} onClose={() => setAdding(false)} onCreated={(p) => setOpenId(p.id)} />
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
  rows: { p: Party; e: Party["entries"][number] }[];
  more: number;
  onMore: () => void;
  onOpen: (id: string) => void;
  query: string;
  date: (d: string) => string;
  money: (n: number) => string;
}) {
  if (!rows.length)
    return <p className="px-6 pb-6 pt-2 text-center text-sm text-muted-foreground">{query.trim() ? `Nothing matches “${query}”.` : "Nothing written yet."}</p>;
  return (
    <div className="px-3 pb-4 sm:px-4">
      <ul className="divide-y rounded-2xl border">
        {rows.map(({ p, e }) => {
          const credit = e.kind === "CREDIT";
          return (
            <li key={e.id}>
              <button type="button" onClick={() => onOpen(p.id)} className="flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none">
                <Avatar name={p.name} className="h-9 w-9 text-base" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{p.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {BOOK_WORDS[p.book].kinds[e.kind].label} · {date(e.date)}
                    {e.note ? ` · ${e.note}` : ""}
                  </span>
                </span>
                <span className={cn("tabular shrink-0 text-base font-bold", credit ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
                  {credit ? "+" : "−"}
                  {money(e.amount)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {more > 0 && (
        <Button variant="ghost" className="mt-2 w-full" onClick={onMore}>
          Show {Math.min(more, HISTORY_PAGE)} more
        </Button>
      )}
    </div>
  );
}

/* One person ------------------------------------------------------------------------ */

function PartySheet({ party, onClose }: { party: Party | null; onClose: () => void }) {
  const { money, date, currency } = useFormat();
  const { data: company } = useBusinessProfile();
  const words = useBalanceWords();
  const [entry, setEntry] = useState<PartyEntryKind | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletingEntry, setDeletingEntry] = useState<Party["entries"][number] | null>(null);
  const [making, setMaking] = useState(false);
  const delParty = useDeleteParty();
  const delEntry = useDeletePartyEntry();
  const takeNumber = useTakeInvoiceNumber();
  // Keep showing the last person while the sheet slides away.
  const [last, setLast] = useState(party);
  if (party && party !== last) setLast(party);
  const p = party ?? last;
  if (!p) return null;
  const b = partyBalance(p.entries);
  const w = words(p.book, b.balance);
  const W = BOOK_WORDS[p.book];
  const digits = phoneDigits(p.phone);
  const entries = [...p.entries].reverse();
  const kind = p.book === "IN" ? "invoice" : "statement";
  /**
   * Every invoice gets a new unique number and downloads as "INV-0007-Name.pdf".
   * Sending also opens this person's WhatsApp chat with the invoice written out
   * as the message (WhatsApp links can't carry the file itself).
   */
  const makeInvoice = async (send: boolean) => {
    if (making) return;
    // Open the tab during the click (pop-up blockers), then point it at WhatsApp once the number is in.
    const tab = send ? window.open("", "_blank") : null;
    if (tab) tab.opener = null;
    setMaking(true);
    try {
      const { number } = await takeNumber.mutateAsync();
      const invoice = partyInvoice(p, company, number);
      const { invoicePdf, downloadBlob } = await import("@/lib/party-invoice-pdf");
      downloadBlob(await invoicePdf(invoice, (n) => formatMoneyFixed(n, currency.code), date), `${invoice.fileName}.pdf`);
      const url = send ? invoiceWhatsAppUrl(p, invoiceText(p, invoice, money, date)) : null;
      if (tab && url) tab.location.href = url;
      else tab?.close();
      toast.success(`${invoice.kind} ${invoice.number} downloaded`);
    } catch (err) {
      tab?.close();
      toast.error(`Couldn't make the ${kind}`, { description: errorMessage(err) });
    } finally {
      setMaking(false);
    }
  };

  return (
    <Sheet open={!!party} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="sm:w-[min(100vw-3rem,520px)]">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-6 pt-6 scrollbar-thin sm:px-6">
            <div className="flex items-start gap-3 pr-8">
              <Avatar name={p.name} className="h-14 w-14 text-2xl" />
              <div className="min-w-0 flex-1">
                <SheetTitle className="truncate text-2xl font-bold">{p.name}</SheetTitle>
                <SheetDescription>{p.phone || (p.book === "IN" ? "Customer" : "Supplier")}</SheetDescription>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`More for ${p.name}`}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setEditing(true)}>
                    <Pencil /> Edit name or phone
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setDeleting(true)} className="text-destructive focus:text-destructive">
                    <Trash2 /> Remove {p.name}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="space-y-2">
              {digits && (
                <div className="grid grid-cols-2 gap-2">
                  <Button asChild variant="outline" className="h-11 rounded-xl">
                    <a href={`tel:+${digits}`}>
                      <Phone /> Call
                    </a>
                  </Button>
                  <Button variant="outline" className="h-11 rounded-xl" onClick={() => void makeInvoice(true)} disabled={making}>
                    <MessageCircle /> Send {kind}
                  </Button>
                </div>
              )}
              {!!p.entries.length && (
                <Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={() => void makeInvoice(false)} loading={making}>
                  {!making && <Download />} Download {kind} (PDF)
                </Button>
              )}
            </div>

            <div className={cn("rounded-2xl px-5 py-4 text-center", b.balance > 0 ? TONE[p.book].bg : "bg-muted/60")} role="status">
              {w.amount ? (
                <>
                  <p className={cn("tabular text-4xl font-bold tracking-tight", w.tone)}>{w.amount}</p>
                  <p className="mt-1 text-base text-muted-foreground">{w.words}</p>
                </>
              ) : (
                <p className="text-2xl font-bold text-muted-foreground">{w.words}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(["CREDIT", "PAYMENT"] as const).map((k) => {
                const K = W.kinds[k];
                const raise = k === "CREDIT";
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setEntry(k)}
                    className={cn(
                      "flex min-w-0 flex-col items-start gap-2 rounded-2xl p-3.5 text-left text-white shadow-sm transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                      raise ? "bg-rose-600 hover:bg-rose-600/90" : "bg-emerald-600 hover:bg-emerald-600/90",
                    )}
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20" aria-hidden>
                      {raise ? <Plus className="h-5 w-5" /> : <Wallet className="h-5 w-5" />}
                    </span>
                    <span className="text-[15px] font-bold leading-tight">{K.label}</span>
                    <span className="text-xs leading-snug text-white/85">{K.hint}</span>
                  </button>
                );
              })}
            </div>

            <section>
              <h3 className="mb-2 text-sm font-semibold">History</h3>
              {!entries.length ? (
                <p className="rounded-xl bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">Nothing written yet. Use the buttons above.</p>
              ) : (
                <ul className="divide-y rounded-2xl border">
                  {entries.map((e) => {
                    const credit = e.kind === "CREDIT";
                    return (
                      <li key={e.id} className="flex items-center gap-3 px-3.5 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{W.kinds[e.kind].label}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {date(e.date)}
                            {e.note ? ` · ${e.note}` : ""}
                            {e.cashEntryId ? " · added to money in" : e.expenseId ? " · added to expenses" : ""}
                          </p>
                        </div>
                        <span className={cn("tabular shrink-0 text-base font-bold", credit ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
                          {credit ? "+" : "−"}
                          {money(e.amount)}
                        </span>
                        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${W.kinds[e.kind].label} of ${money(e.amount)} on ${date(e.date)}`} className="-mr-1 text-muted-foreground" onClick={() => setDeletingEntry(e)}>
                          <Trash2 />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-2 text-[11px] text-muted-foreground">To fix a mistake, delete the line and add it again.</p>
            </section>
          </div>
        </div>
        <EntryDialog party={p} kind={entry} onClose={() => setEntry(null)} />
        <PartyDialog open={editing} book={p.book} party={p} onClose={() => setEditing(false)} />
        <ConfirmDialog
          open={deleting}
          onOpenChange={setDeleting}
          title={`Remove ${p.name}?`}
          description={`${p.name} and all ${pluralize(p.entries.length, "line")} of their history will be removed. Money already added to your accounts stays there.`}
          confirmLabel="Remove"
          loading={delParty.isPending}
          onConfirm={async () => {
            await delParty.mutateAsync(p.id);
            toast.success(`${p.name} removed`);
            setDeleting(false);
            onClose();
          }}
        />
        <ConfirmDialog
          open={!!deletingEntry}
          onOpenChange={(o) => !o && setDeletingEntry(null)}
          title="Delete this line?"
          description={
            deletingEntry
              ? `${W.kinds[deletingEntry.kind].label} · ${money(deletingEntry.amount)} on ${date(deletingEntry.date)}.${
                  deletingEntry.cashEntryId ? " It is also taken out of your money in." : deletingEntry.expenseId ? " Its expense is also deleted." : ""
                }`
              : ""
          }
          loading={delEntry.isPending}
          onConfirm={async () => {
            if (!deletingEntry) return;
            await delEntry.mutateAsync({ id: deletingEntry.id });
            toast.success("Deleted");
            setDeletingEntry(null);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

/* Company details ------------------------------------------------------------------------ */

/** The shop or company keeping this book, with its biller and phone. A button until it is filled in. */
function CompanyDetails({ className }: { className?: string }) {
  const { data: profile, isLoading } = useBusinessProfile();
  const [editing, setEditing] = useState(false);
  if (isLoading) return <div className={className}><Skeleton className="h-14 rounded-2xl" /></div>;
  return (
    <div className={className}>
      {profile ? (
        <div className="flex items-center gap-3 rounded-2xl border bg-muted/30 px-3 py-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Building2 className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold leading-tight">{profile.name}</p>
            <p className="truncate text-xs text-muted-foreground">{[profile.biller, profile.phone].filter(Boolean).join(" · ") || "Company details"}</p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => setEditing(true)} aria-label="Edit company details" title="Edit company details">
            <Pencil />
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="flex w-full items-center gap-3 rounded-2xl border border-dashed px-3 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Building2 className="h-5 w-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold leading-tight">Add company details</span>
            <span className="block text-xs text-muted-foreground">Your shop name, address and phone, for invoices</span>
          </span>
          <Plus className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        </button>
      )}
      <CompanyDialog open={editing} profile={profile ?? null} onClose={() => setEditing(false)} />
    </div>
  );
}

function CompanyDialog({ open, profile, onClose }: { open: boolean; profile: BusinessProfile | null; onClose: () => void }) {
  const save = useSaveBusinessProfile();
  const [name, setName] = useState("");
  const [biller, setBiller] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(profile?.name ?? "");
    setBiller(profile?.biller ?? "");
    setAddress(profile?.address ?? "");
    setPhone(profile?.phone ?? "");
    setEmail(profile?.email ?? "");
    setError(null);
  }, [open, profile]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Enter your shop or company name.");
    if (!address.trim()) return setError("Enter your address.");
    if (!phone.trim()) return setError("Enter a phone number.");
    try {
      await save.mutateAsync({ name, biller, address, phone, email });
      toast.success("Company details saved");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm" popup>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>Company details</DialogTitle>
            <DialogDescription className="sr-only">Shown in your reminders and on invoices.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4 pb-5">
            <Field label="Concern / company / shop name" htmlFor="company-name" required>
              <Input id="company-name" className="h-12 text-base" placeholder="e.g. Kumar Traders" maxLength={80} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Biller name" htmlFor="company-biller">
              <Input id="company-biller" className="h-12 text-base" placeholder="e.g. Ramesh Kumar" maxLength={60} autoComplete="name" value={biller} onChange={(e) => setBiller(e.target.value)} />
            </Field>
            <Field label="Address" htmlFor="company-address" required>
              <Textarea id="company-address" className="min-h-[4.5rem] text-base" rows={2} placeholder="e.g. MG Road, Kochi 682016" maxLength={200} autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} />
            </Field>
            <Field label="Phone" htmlFor="company-phone" required>
              <Input id="company-phone" className="h-12 text-base" type="tel" inputMode="tel" placeholder="98470 12345" maxLength={20} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <Field label="Email" htmlFor="company-email">
              <Input id="company-email" className="h-12 text-base" type="email" inputMode="email" placeholder="Optional" maxLength={254} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {error && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg" loading={save.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* Add / edit a person ------------------------------------------------------------------ */

function PartyDialog({ open, book, party, onClose, onCreated }: { open: boolean; book: PartyBook; party: Party | null; onClose: () => void; onCreated?: (p: Party) => void }) {
  const save = useSaveParty();
  const add = useAddPartyEntry();
  const { data: parties } = useParties();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [opening, setOpening] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(party?.name ?? "");
    setPhone(party?.phone ?? "");
    setNote(party?.note ?? "");
    setOpening("");
    setError(null);
  }, [open, party]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Enter a name.");
    // A phone number is one person: never twice in the same book (it may be in both).
    const dup = duplicateParty(parties ?? [], { id: party?.id, book, name, phone });
    if (dup) return setError(duplicateMessage(dup, book));
    try {
      const saved = await save.mutateAsync({ id: party?.id, book, name, phone, note });
      const n = Number(opening);
      if (!party && n > 0) await add.mutateAsync({ party: saved, input: { kind: "CREDIT", amount: n, date: todayKey(), note: "Old balance" } });
      toast.success(party ? "Saved" : `${saved.name} added`);
      onClose();
      if (!party) onCreated?.(saved);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm" popup>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{party ? `Edit ${party.name}` : book === "IN" ? "Add a customer" : "Add a supplier"}</DialogTitle>
            <DialogDescription className="sr-only">{BOOK_WORDS[book].who}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4 pb-5">
            <Field label="Name" htmlFor="party-name" required>
              <Input id="party-name" className="h-12 text-base" placeholder="e.g. Ramesh, Kumar Traders" maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Phone number" htmlFor="party-phone">
              <Input id="party-phone" className="h-12 text-base" type="tel" inputMode="tel" placeholder="98470 12345" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            {!party && (
              <Field label={book === "IN" ? "They already owe you (optional)" : "You already owe them (optional)"} htmlFor="party-open">
                <Input id="party-open" inputMode="decimal" type="number" step="0.01" min="0" className="tabular h-12 text-base" placeholder="0" value={opening} onChange={(e) => setOpening(e.target.value)} />
              </Field>
            )}
            <Field label="Note" htmlFor="party-note">
              <Textarea id="party-note" rows={2} placeholder="Optional, e.g. place or shop" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {error && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg" loading={save.isPending || add.isPending}>
              {party ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* Add credit or a payment ------------------------------------------------------------------- */

const LEDGER_KEY = "totalio.book-ledger";

function EntryDialog({ party, kind, onClose }: { party: Party; kind: PartyEntryKind | null; onClose: () => void }) {
  const add = useAddPartyEntry();
  const del = useDeletePartyEntry();
  const { money } = useFormat();
  const t = useTerms();
  const { options, fallback } = useMoneySources();
  const { data: categories } = useCategories();
  const normal = (categories ?? []).filter((c) => c.type === "NORMAL");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayKey());
  const [note, setNote] = useState("");
  const [toAccount, setToAccount] = useState(false);
  const [source, setSource] = useState<MoneySource>({ sourceType: "CASH", bankName: null });
  const [ledger, setLedger] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!kind) return;
    setAmount("");
    setDate(todayKey());
    setNote("");
    setToAccount(false);
    setSource({ sourceType: fallback.sourceType, bankName: fallback.bankName });
    setLedger(localStorage.getItem(LEDGER_KEY));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  if (!kind) return null;
  const W = BOOK_WORDS[party.book];
  const K = W.kinds[kind];
  const n = Number(amount);
  const before = partyBalance(party.entries).balance;
  const after = before + (kind === "CREDIT" ? n : -n);
  const payment = kind === "PAYMENT";
  const accounts = options.length ? options : [toOption(null)];
  const pastTense = party.book === "IN" ? (after > 0 ? `${party.name} will owe you ${money(after)}` : after < 0 ? `${party.name} will have ${money(-after)} extra (advance)` : `${party.name} will be all paid`) : after > 0 ? `You will owe ${party.name} ${money(after)}` : after < 0 ? `You will have paid ${party.name} ${money(-after)} extra (advance)` : `You will be all paid with ${party.name}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(n > 0)) return setError("Enter the amount.");
    if (payment && toAccount && party.book === "OUT" && !ledger) return setError(`Pick the ${t.category} to record this payment in.`);
    try {
      if (ledger) localStorage.setItem(LEDGER_KEY, ledger);
      const id = await add.mutateAsync({
        party,
        input: { kind, amount: n, date, note, addTo: payment && toAccount ? { sourceType: source.sourceType, bankName: source.bankName, categoryId: party.book === "OUT" ? ledger : null } : null },
      });
      toast.success(`${K.label}: ${money(n)} · ${party.name}`, {
        duration: 8000,
        action: id
          ? {
              label: "Undo",
              onClick: () =>
                void del.mutateAsync({ id }).then(
                  () => toast.success("Undone"),
                  () => {},
                ),
            }
          : undefined,
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm" popup>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>
              {K.label} · {party.name}
            </DialogTitle>
            <DialogDescription>{K.hint}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4 pb-5">
            <Field label="Amount" htmlFor="entry-amount" required>
              <Input id="entry-amount" autoFocus inputMode="decimal" type="number" step="0.01" min="0" className="tabular h-14 text-2xl font-bold" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Date" htmlFor="entry-date">
              <DateField id="entry-date" max={todayKey()} value={date} onChange={setDate} />
            </Field>
            <Field label="Description" htmlFor="entry-note" hint="Optional">
              <Textarea
                id="entry-note"
                rows={2}
                placeholder={payment ? "e.g. Paid by GPay, part payment" : party.book === "IN" ? "What did they take? e.g. 5 kg rice, 2 bags cement" : "What did you take? e.g. 10 boxes of tea"}
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>

            {payment && (
              <fieldset className="space-y-2.5 rounded-2xl border p-3">
                <legend className="px-1 text-sm font-semibold">{party.book === "IN" ? "Add this money to your account?" : "Take this money from your account?"}</legend>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Add to an account">
                  {[
                    { v: true, label: "Yes" },
                    { v: false, label: "No, only note it" },
                  ].map((o) => (
                    <button
                      key={String(o.v)}
                      type="button"
                      role="radio"
                      aria-checked={toAccount === o.v}
                      onClick={() => setToAccount(o.v)}
                      className={cn(
                        "h-11 rounded-xl border text-sm font-semibold transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        toAccount === o.v && "border-primary bg-primary/10 text-primary hover:bg-primary/10",
                      )}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                {toAccount && (
                  <div className="space-y-2.5 animate-fade-in">
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Which account">
                      {accounts.map((o) => {
                        const active = toOption(source).key === o.key;
                        return (
                          <button
                            key={o.key}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setSource({ sourceType: o.sourceType, bankName: o.bankName })}
                            className={cn(
                              "flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              active && "border-primary bg-primary/10 text-primary hover:bg-primary/10",
                            )}
                          >
                            <SourceIcon source={o} className="h-4 w-4" /> {o.label}
                          </button>
                        );
                      })}
                    </div>
                    {party.book === "OUT" && (
                      <Field label={`Record as an expense in (${t.category})`} htmlFor="entry-ledger">
                        <CategorySelect id="entry-ledger" categories={normal} value={ledger} onChange={setLedger} placeholder={`e.g. Purchases`} />
                      </Field>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {party.book === "IN" ? `${money(n || 0)} will be added to ${sourceLabel(source)}.` : `${money(n || 0)} will be taken from ${sourceLabel(source)} as an expense.`}
                    </p>
                  </div>
                )}
              </fieldset>
            )}

            {n > 0 && (
              <p className="rounded-xl bg-muted/60 px-3 py-2.5 text-sm font-medium" aria-live="polite">
                {pastTense}.
              </p>
            )}
            {error && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg" loading={add.isPending} className={kind === "CREDIT" ? "bg-rose-600 hover:bg-rose-600/90" : "bg-emerald-600 hover:bg-emerald-600/90"}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
