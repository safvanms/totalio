"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import {
  Briefcase,
  ArrowLeft,
  Ban,
  CalendarClock,
  Check,
  Copy,
  Download,
  KeyRound,
  Layers,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  MonitorSmartphone,
  Pencil,
  Receipt,
  Shapes,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/primitives";
import { EncryptedMark } from "@/components/vault/encrypted-mark";
import {
  CategoryIcon,
  EmptyState,
  ErrorState,
  StatCard,
} from "@/components/shared/common";
import { PasswordInput } from "@/components/auth/auth-forms";
import { CategoryStatsSkeleton } from "@/components/categories/category-detail-skeleton";
import { errorMessage } from "@/lib/api-client";
import { formatDateKey } from "@/lib/dates";
import { emailSchema, nameSchema, newPasswordSchema } from "@/lib/validation";
import { cn, pluralize } from "@/lib/utils";
import type { AdminPlace, AdminUserDetail } from "@/lib/admin-types";

const countryNames = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return null;
  }
})();

/** "Kochi, KL, India" from the IP lookup; null when nothing is known (older sign-ins, localhost). */
function placeLabel(p: AdminPlace): string | null {
  let country = p.country;
  if (country && /^[A-Z]{2}$/.test(country)) {
    try {
      country = countryNames?.of(country) ?? country;
    } catch {}
  }
  return [p.city, p.region, country].filter(Boolean).join(", ") || null;
}

/** Place and IP on one line, e.g. "Kochi, KL, India · 103.21.4.7". */
function PlaceLine({ place, ip, className }: { place: AdminPlace; ip: string | null; className?: string }) {
  const where = placeLabel(place);
  if (!where && !ip) return null;
  return (
    <span className={cn("flex min-w-0 items-center gap-1", className)}>
      <MapPin className="h-3 w-3 shrink-0" />
      <span className="min-w-0 break-all">
        {where ?? "Place unknown"}
        {ip && <span className="font-mono"> · {ip}</span>}
      </span>
    </span>
  );
}
import {
  Avatar,
  DeleteUserDialog,
  describeDevice,
  fullDate,
  money,
  relativeTime,
  SuspendDialog,
  useAdminAction,
  useAdminUser,
  UserBadges,
} from "./admin-shared";
import { openAccount } from "./open-account";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/overlays";
import { AuditLogCard } from "./admin-audit-log";

export function AdminUserDetailView({ id }: { id: string }) {
  const router = useRouter();
  const { data: user, isLoading, error, refetch } = useAdminUser(id);
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  if (isLoading) return <AdminUserDetailSkeleton />;
  if (error || !user) {
    const missing = error && /not found/i.test(errorMessage(error));
    return missing ? (
      <Card>
        <EmptyState
          title="User not found"
          description="This account may have been deleted."
          action={
            <Button asChild variant="outline">
              <Link href="/admin">
                <ArrowLeft /> All users
              </Link>
            </Button>
          }
        />
      </Card>
    ) : (
      <ErrorState error={error} onRetry={() => refetch()} />
    );
  }

  return (
    <>
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="-ml-2 mb-3 text-muted-foreground"
      >
        <Link href="/admin">
          <ArrowLeft /> All users
        </Link>
      </Button>

      <div className="mb-6 flex flex-col gap-4 sm:mb-8 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <Avatar name={user.name} email={user.email} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight sm:text-[28px]">
                {user.name}
              </h1>
              <UserBadges user={user} />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setEditOpen(true)}
                aria-label="Edit name and email"
                title="Edit name and email"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
              >
                <Pencil className="h-4 w-4" />
              </Button>
            </div>
            <p className="mt-1 break-all text-sm text-muted-foreground">
              {user.email}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Joined {fullDate(user.createdAt)} · last sign-in{" "}
              {relativeTime(user.lastLoginAt).toLowerCase()}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 lg:justify-end">
          <Button
            size="sm"
            disabled={user.suspended}
            title={
              user.suspended ? "Reactivate the account to open it" : undefined
            }
            loading={opening}
            onClick={async () => {
              setOpening(true);
              await openAccount(user.id);
              setOpening(false);
            }}
          >
            {!opening && <LogIn />} Open their account
          </Button>
          {!user.encrypted && (
            <Button asChild variant="outline" size="sm">
              <a href={`/api/admin/users/${user.id}/backup`} download>
                <Download /> Download data
              </a>
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSuspendOpen(true)}
            className={cn(
              !user.suspended &&
                "hover:border-destructive/40 hover:text-destructive",
            )}
          >
            {user.suspended ? <UserCheck /> : <Ban />}{" "}
            {user.suspended ? "Reactivate" : "Suspend"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDeleteOpen(true)}
            className="hover:border-destructive/40 hover:text-destructive"
          >
            <Trash2 /> Delete
          </Button>
        </div>
      </div>

      {user.suspended && (
        <div
          className="mb-5 flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
          role="status"
        >
          <Ban className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <p>
            This account is suspended. {user.name} can&apos;t sign in until you
            reactivate it. Their data is kept.
          </p>
        </div>
      )}

      {user.encrypted && (
        <div
          className="mb-5 flex gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm"
          role="status"
        >
          <EncryptedMark iconOnly className="mt-0.5 [&>svg]:h-4 [&>svg]:w-4" />
          <p>
            <strong>End-to-end encrypted.</strong> This Totalio Business
            account&apos;s names, amounts and notes are encrypted on {user.name}
            &apos;s device. You can see counts and dates and manage the account,
            but not the data itself, and it can&apos;t be downloaded here.
          </p>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
        <StatCard
          label="Expenses"
          value={user.expenseCount.toLocaleString()}
          sub={
            user.lastExpenseAt
              ? `Latest ${fullDate(user.lastExpenseAt)}`
              : "None yet"
          }
          icon={Receipt}
        />
        <StatCard
          label="Total spent"
          value={
            user.encrypted ? (
              <EncryptedMark />
            ) : (
              money(user.totalSpent, user.currency)
            )
          }
          sub={`All time · ${user.currency}`}
          icon={Wallet}
          tone="violet"
        />
        <StatCard
          label="This month"
          value={
            user.encrypted ? (
              <EncryptedMark />
            ) : (
              money(user.spentThisMonth, user.currency)
            )
          }
          sub={new Date().toLocaleString("en-GB", {
            month: "long",
            year: "numeric",
          })}
          icon={CalendarClock}
          tone="sky"
        />
        <StatCard
          label="Categories"
          value={user.categoryCount.toLocaleString()}
          sub={`${user.normalCategories} normal · ${user.calculatedCategories} calculated`}
          icon={Layers}
          tone="success"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="min-w-0 space-y-5">
          <PlanCard user={user} />
          <PasswordCard user={user} />
          <SessionsCard user={user} />
          <CategoriesCard user={user} />
          <RecentExpensesCard user={user} />
        </div>
        <div className="min-w-0 space-y-5">
          <DetailsCard user={user} />
        </div>
      </div>

      <div className="mt-5">
        <AuditLogCard user={user} />
      </div>

      <EditProfileDialog
        user={user}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
      <SuspendDialog
        user={user}
        open={suspendOpen}
        onOpenChange={setSuspendOpen}
      />
      <DeleteUserDialog
        user={user}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={() => router.replace("/admin")}
      />
    </>
  );
}

function CardIconTitle({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <CardTitle className="flex items-center gap-2">
      <Icon className="h-[18px] w-[18px] text-primary" /> {children}
    </CardTitle>
  );
}

/* Profile: name, email ----------------------------------------------------- */

const profileSchema = z.object({ name: nameSchema, email: emailSchema });

/** Opened from the pencil next to the user's name: edit name and email. */
function EditProfileDialog({
  user,
  open,
  onOpenChange,
}: {
  user: AdminUserDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const act = useAdminAction();
  const form = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    values: { name: user.name, email: user.email },
  });
  const err = form.formState.errors;
  const busy = form.formState.isSubmitting;

  // Start from the saved values each time it opens.
  useEffect(() => {
    if (open) form.reset({ name: user.name, email: user.email });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = form.handleSubmit(async (v) => {
    try {
      await act.mutateAsync({
        id: user.id,
        action: "update",
        name: v.name,
        email: v.email,
      });
      toast.success("Profile saved");
      onOpenChange(false);
    } catch (e) {
      const msg = errorMessage(e);
      if (/email/i.test(msg)) form.setError("email", { message: msg });
      else toast.error(msg);
    }
  });

  return (
    <AlertDialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <AlertDialogContent>
        <div className="flex gap-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <UserRound className="h-5 w-5" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <AlertDialogTitle>Edit profile</AlertDialogTitle>
            <AlertDialogDescription>
              Changing the email changes what they sign in with.
            </AlertDialogDescription>
          </div>
        </div>
        <form onSubmit={save} noValidate className="grid gap-4">
          <Field label="Name" htmlFor="adm-name" error={err.name?.message}>
            <Input
              id="adm-name"
              maxLength={60}
              autoFocus
              aria-invalid={!!err.name}
              {...form.register("name")}
            />
          </Field>
          <Field label="Email" htmlFor="adm-email" error={err.email?.message}>
            <Input
              id="adm-email"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!!err.email}
              {...form.register("email")}
            />
          </Field>
          <div className="flex flex-row flex-wrap justify-end gap-2 [&>*]:min-w-fit [&>*]:flex-1 sm:[&>*]:flex-none">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!form.formState.isDirty}
              loading={busy}
            >
              Save changes
            </Button>
          </div>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/* Password + lock ------------------------------------------------------------ */

/** A random password that meets the rules (letters + digits, no look-alike characters). */
function generatePassword(length = 12): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = letters + digits;
  const rand = (n: number) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % n;
  };
  const chars = [letters[rand(letters.length)], digits[rand(digits.length)]];
  while (chars.length < length) chars.push(all[rand(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function PasswordCard({ user }: { user: AdminUserDetail }) {
  const act = useAdminAction();
  const form = useForm<{ newPassword: string }>({
    resolver: zodResolver(z.object({ newPassword: newPasswordSchema })),
    defaultValues: { newPassword: "" },
  });
  const err = form.formState.errors;
  const value = form.watch("newPassword");
  const [unlocking, setUnlocking] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [copied, setCopied] = useState(false);
  // The reset form stays hidden until the admin asks for it.
  const [resetOpen, setResetOpen] = useState(false);

  const clear = () => {
    form.reset({ newPassword: "" });
    setGenerated(false);
    setCopied(false);
  };
  const closeReset = () => {
    clear();
    setResetOpen(false);
  };
  // Start clean when switching users.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(closeReset, [user.id]);

  const generate = () => {
    form.setValue("newPassword", generatePassword(), {
      shouldValidate: true,
      shouldDirty: true,
    });
    setGenerated(true);
    setCopied(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("Password copied");
    } catch {
      toast.error("Couldn't copy. Select the text instead.");
    }
  };

  const submit = form.handleSubmit(async (v) => {
    try {
      await act.mutateAsync({
        id: user.id,
        action: "password",
        newPassword: v.newPassword,
      });
      closeReset();
      toast.success(
        `New password set. ${user.name} was signed out everywhere.`,
      );
    } catch (e) {
      toast.error(errorMessage(e));
    }
  });

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div className="min-w-0">
          <CardIconTitle icon={KeyRound}>Password &amp; sign-in</CardIconTitle>
          <CardDescription className="mt-1">
            The current password can&apos;t be shown. Set a new one and pass it
            to the user privately.
          </CardDescription>
        </div>
        {!resetOpen && (
          <Button
            size="sm"
            variant="outline"
            className="shrink-0 self-start"
            onClick={() => setResetOpen(true)}
          >
            <KeyRound /> Reset password
          </Button>
        )}
      </CardHeader>
      <CardContent
        className={cn(
          "space-y-4",
          !resetOpen && !user.locked && user.failedLogins === 0 && "hidden",
        )}
      >
        {user.locked && (
          <div className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex gap-2 text-sm">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              Locked after too many wrong passwords, until{" "}
              {fullDate(user.lockedUntil, true)}.
            </p>
            <Button
              size="sm"
              variant="outline"
              loading={unlocking}
              onClick={async () => {
                setUnlocking(true);
                try {
                  await act.mutateAsync({ id: user.id, action: "unlock" });
                  toast.success(`${user.name} can sign in again`);
                } catch (e) {
                  toast.error(errorMessage(e));
                } finally {
                  setUnlocking(false);
                }
              }}
            >
              <Unlock /> Unlock now
            </Button>
          </div>
        )}

        {resetOpen && (
          <form onSubmit={submit} noValidate className="space-y-2">
            <Field
              label="New password"
              htmlFor="adm-pw"
              error={err.newPassword?.message}
              hint={
                !err.newPassword
                  ? generated
                    ? "Generated. Copy it for the user, then press Set password."
                    : "At least 8 characters, with a letter and a number."
                  : undefined
              }
              className="min-w-0 flex-1"
            >
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <PasswordInput
                    id="adm-pw"
                    autoComplete="new-password"
                    revealed={generated}
                    invalid={!!err.newPassword}
                    className={cn(
                      "pr-11",
                      generated && "font-mono tracking-wide",
                    )}
                    {...form.register("newPassword")}
                  />
                </div>
                {value && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={copy}
                    aria-label="Copy password"
                    className="shrink-0"
                  >
                    {copied ? <Check className="text-success" /> : <Copy />}
                  </Button>
                )}
              </div>
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                loading={form.formState.isSubmitting}
                disabled={!value}
              >
                Set password
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={generate}
                disabled={form.formState.isSubmitting}
              >
                <Sparkles /> {generated ? "Generate another" : "Generate"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={closeReset}
                disabled={form.formState.isSubmitting}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
        {user.failedLogins > 0 && !user.locked && (
          <p className="text-xs text-muted-foreground">
            {pluralize(user.failedLogins, "failed attempt")} since the last
            successful sign-in.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/* Sessions ------------------------------------------------------------------- */

function SessionsCard({ user }: { user: AdminUserDetail }) {
  const act = useAdminAction();
  const [ending, setEnding] = useState<string | null>(null);

  const end = async (sessionId: string | "all") => {
    setEnding(sessionId);
    try {
      await act.mutateAsync(
        sessionId === "all"
          ? { id: user.id, action: "signout" }
          : { id: user.id, action: "end-session", sessionId },
      );
      toast.success(
        sessionId === "all" ? "Signed out everywhere" : "Device signed out",
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setEnding(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div>
          <CardIconTitle icon={MonitorSmartphone}>
            Signed-in devices
          </CardIconTitle>
          <CardDescription>
            {user.sessions.length
              ? pluralize(user.sessions.length, "active session")
              : "Not signed in anywhere."}
          </CardDescription>
        </div>
        {user.sessions.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            loading={ending === "all"}
            onClick={() => end("all")}
            className="shrink-0"
          >
            {ending !== "all" && <LogOut />} Sign out everywhere
          </Button>
        )}
      </CardHeader>
      {user.sessions.length > 0 && (
        <CardContent className="pt-0">
          <ul className="divide-y rounded-xl border">
            {user.sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-3 p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <MonitorSmartphone className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    <span className="truncate">
                      {describeDevice(s.userAgent)}
                    </span>
                    {s.viaAdmin ? (
                      <Badge variant="warning">Admin view</Badge>
                    ) : (
                      <SignInMethodBadge method={s.method} />
                    )}
                  </p>
                  <p
                    className="truncate text-xs text-muted-foreground"
                    title={s.userAgent ?? undefined}
                  >
                    {s.viaAdmin ? "Opened" : "Signed in"}{" "}
                    {relativeTime(s.createdAt).toLowerCase()} · expires{" "}
                    {fullDate(s.expiresAt, s.viaAdmin)}
                  </p>
                  <PlaceLine place={s.place} ip={s.ip} className="mt-0.5 text-xs text-muted-foreground" />
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Sign out this device"
                  loading={ending === s.id}
                  onClick={() => end(s.id)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  {ending !== s.id && <X />}
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}

/** How a device signed in: email & password, Google, Apple, a reset link… */
const METHOD_BADGES: Record<
  string,
  {
    label: string;
    variant: "default" | "secondary" | "success" | "warning" | "outline";
  }
> = {
  password: { label: "Email & password", variant: "default" },
  signup: { label: "Email · new sign-up", variant: "default" },
  google: { label: "Google", variant: "success" },
  apple: { label: "Apple", variant: "secondary" },
  reset: { label: "Password reset link", variant: "outline" },
  demo: { label: "Demo", variant: "secondary" },
};

function SignInMethodBadge({ method }: { method: string | null }) {
  const m = method ? METHOD_BADGES[method] : null;
  if (!m)
    return (
      <span className="text-xs font-normal text-muted-foreground">
        · method not recorded
      </span>
    );
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

/* Their data ----------------------------------------------------------------- */

function CategoriesCard({ user }: { user: AdminUserDetail }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <CardIconTitle icon={Shapes}>Categories</CardIconTitle>
        <CardDescription>
          All time totals. Use &ldquo;Open their account&rdquo; to change
          anything here.
        </CardDescription>
      </CardHeader>
      {user.categories.length === 0 ? (
        <CardContent className="pt-0 text-sm text-muted-foreground">
          No categories yet.
        </CardContent>
      ) : (
        <div className="overflow-x-auto border-t">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Entries</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {user.categories.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-2.5">
                      <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {user.encrypted ? <EncryptedMark /> : c.name}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {c.code} ·{" "}
                          {c.type === "CALCULATED" ? "Calculated" : "Normal"}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular">
                    {c.type === "CALCULATED"
                      ? "—"
                      : c.expenseCount.toLocaleString()}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-medium tabular">
                    {c.type === "CALCULATED" ? (
                      "Formula"
                    ) : user.encrypted ? (
                      <EncryptedMark iconOnly />
                    ) : (
                      money(c.total, user.currency)
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}

function RecentExpensesCard({ user }: { user: AdminUserDetail }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <CardIconTitle icon={Receipt}>Latest expenses</CardIconTitle>
        <CardDescription>
          The 10 most recent of {user.expenseCount.toLocaleString()}.
          &ldquo;Download data&rdquo; exports all of them.
        </CardDescription>
      </CardHeader>
      {user.encrypted ? (
        <CardContent className="pt-0 text-sm text-muted-foreground">
          <EncryptedMark label="End-to-end encrypted" /> · only {user.name} can
          see these.
        </CardContent>
      ) : user.recentExpenses.length === 0 ? (
        <CardContent className="pt-0 text-sm text-muted-foreground">
          No expenses yet.
        </CardContent>
      ) : (
        <ul className="divide-y border-t">
          {user.recentExpenses.map((e) => (
            <li
              key={e.id}
              className="flex items-center justify-between gap-3 px-5 py-3 sm:px-6"
            >
              <div className="min-w-0">
                <p
                  className="truncate text-sm font-medium"
                  title={e.particular}
                >
                  {e.particular}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {e.categoryName} ·{" "}
                  {formatDateKey(e.expenseDate, user.dateFormat)}
                </p>
              </div>
              <span className="shrink-0 text-sm font-semibold tabular">
                {money(e.amount, user.currency)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* Read-only details ------------------------------------------------------------ */

function DetailsCard({ user }: { user: AdminUserDetail }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  const rows: [string, React.ReactNode][] = [
    [
      "Status",
      user.suspended
        ? "Suspended"
        : user.locked
          ? "Locked (temporary)"
          : "Active",
    ],
    [
      "Password",
      user.signIn.password
        ? "Set (one-way encrypted)"
        : "None (signs in with Google/Apple)",
    ],
    [
      "Sign-in with",
      [
        user.signIn.password && "Email",
        ...user.signIn.providers.map((p) =>
          p.provider === "google" ? "Google" : "Apple",
        ),
      ]
        .filter(Boolean)
        .join(", ") || "—",
    ],
    ["Email", user.emailPending ? "Not confirmed yet" : "Confirmed"],
    ...user.signIn.providers.map<[string, React.ReactNode]>((p) => [
      `${p.provider === "google" ? "Google" : "Apple"} connected`,
      <>
        {fullDate(p.linkedAt)}
        {p.email && <span className="block break-all text-xs font-normal text-muted-foreground">{p.email}</span>}
      </>,
    ]),
    [
      "Encryption",
      user.encryption
        ? `On since ${fullDate(user.encryption.since)}${user.encryption.done ? "" : " (still encrypting)"}`
        : user.business
          ? "Not set up yet"
          : "Off",
    ],
    ["Joined", fullDate(user.createdAt, true)],
    [
      "Last sign-in",
      user.lastLoginAt
        ? `${fullDate(user.lastLoginAt, true)} (${relativeTime(user.lastLoginAt).toLowerCase()})`
        : "Never",
    ],
    ["Signed in from", placeLabel(user.lastLogin.place) ?? "Not recorded"],
    ["Sign-in IP", user.lastLogin.ip ? <span className="break-all font-mono text-xs">{user.lastLogin.ip}</span> : "Not recorded"],
    ["Failed sign-ins", user.failedLogins ? `${user.failedLogins} in a row` : "None"],
    ["Profile updated", fullDate(user.updatedAt, true)],
    ["Expenses added (ever)", user.expensesAdded.toLocaleString()],
    ["Money entries", user.cashCount.toLocaleString()],
    ["Borrow / lend entries", user.loanCount.toLocaleString()],
    ["First expense", fullDate(user.firstExpenseAt)],
    ["Latest expense", fullDate(user.lastExpenseAt)],
    ...(user.trialEndedAt ? [["Free plan ended", fullDate(user.trialEndedAt)] as [string, React.ReactNode]] : []),
    ["Currency", user.currency],
    ["Date format", user.dateFormat],
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Account details</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <dl className="divide-y text-sm">
          {rows.map(([k, v]) => (
            <div
              key={k}
              className="flex items-start justify-between gap-4 py-2.5"
            >
              <dt className="shrink-0 text-muted-foreground">{k}</dt>
              <dd className="min-w-0 text-right font-medium">{v}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-muted-foreground">User ID</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <span className="truncate font-mono text-xs">{user.id}</span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Copy user ID"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(user.id);
                    setCopied(true);
                  } catch {
                    toast.error("Couldn't copy");
                  }
                }}
              >
                {copied ? <Check className="text-success" /> : <Copy />}
              </Button>
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export function AdminUserDetailSkeleton() {
  return (
    <div role="status" aria-label="Loading user">
      <Skeleton className="mb-4 h-8 w-28" />
      <div className="mb-8 flex items-start gap-4">
        <Skeleton className="h-14 w-14 shrink-0 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-7 w-48 max-w-[60vw]" />
          <Skeleton className="h-4 w-64 max-w-[60vw]" />
          <Skeleton className="h-3 w-56 max-w-[60vw]" />
        </div>
      </div>
      <CategoryStatsSkeleton />
      <span className="sr-only">Loading user…</span>
    </div>
  );
}

/* Plan & payments ---------------------------------------------------------------- */

const newSum = () => {
  const a = 10 + Math.floor(Math.random() * 40);
  const b = 10 + Math.floor(Math.random() * 40);
  return { a, b };
};

/**
 * Giving a plan is one click away, so it asks first: answer a small sum
 * (e.g. 17 + 30), then Confirm. A wrong answer brings a new sum.
 */
function PlanConfirmDialog({
  kind,
  userName,
  current,
  busy,
  onCancel,
  onConfirm,
}: {
  kind: "yearly" | "business" | null;
  userName: string;
  current: "general" | "business" | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [sum, setSum] = useState(newSum);
  const [answer, setAnswer] = useState("");
  const [solved, setSolved] = useState(false);
  const [wrong, setWrong] = useState(false);
  const open = kind !== null;

  // A fresh sum every time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setSum(newSum());
    setAnswer("");
    setSolved(false);
    setWrong(false);
  }, [open]);

  const name = kind === "business" ? "Totalio Business" : "General";
  const what =
    kind === "business"
      ? current === "general"
        ? "switches them to Business with a fresh 12 months from today"
        : "gives them 12 months of Totalio Business from today"
      : current === "business"
        ? "switches them to General with the same end date; their end-to-end encryption is turned off the next time they unlock"
        : "gives them 12 months of the General plan from today";

  const check = (e: React.FormEvent) => {
    e.preventDefault();
    if (Number(answer.trim()) === sum.a + sum.b) {
      setSolved(true);
      setWrong(false);
    } else {
      setWrong(true);
      setSum(newSum());
      setAnswer("");
    }
  };

  return (
    // Centred dialog on every screen size, like the other admin confirmations.
    <AlertDialog open={open} onOpenChange={(o) => !o && !busy && onCancel()}>
      <AlertDialogContent>
        <div className="flex gap-4">
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
              kind === "business"
                ? "bg-primary/10 text-primary"
                : "bg-success/10 text-success",
            )}
          >
            {kind === "business" ? (
              <Briefcase className="h-5 w-5" />
            ) : (
              <Sparkles className="h-5 w-5" />
            )}
          </span>
          <div className="min-w-0 space-y-1.5">
            <AlertDialogTitle>Give the {name} plan?</AlertDialogTitle>
            <AlertDialogDescription>
              This {what} for{" "}
              <span className="font-medium text-foreground">{userName}</span>.
            </AlertDialogDescription>
          </div>
        </div>
        {solved ? (
          <>
            <p className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2.5 text-sm text-success">
              <Check className="h-4 w-4 shrink-0" /> Correct. Confirm to give
              the plan.
            </p>
            <div className="flex flex-row flex-wrap justify-end gap-2 [&>*]:min-w-fit [&>*]:flex-1 sm:[&>*]:flex-none">
              <Button
                type="button"
                variant="outline"
                onClick={onCancel}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => void onConfirm()}
                loading={busy}
              >
                Confirm
              </Button>
            </div>
          </>
        ) : (
          <form onSubmit={check} className="grid gap-4">
            <Field
              label={`To continue, what is ${sum.a} + ${sum.b}?`}
              htmlFor="plan-sum"
              error={
                wrong ? "That's not right. Try this one instead." : undefined
              }
            >
              <Input
                id="plan-sum"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={answer}
                onChange={(e) =>
                  setAnswer(e.target.value.replace(/[^\d]/g, "").slice(0, 4))
                }
                placeholder="Answer"
              />
            </Field>
            <div className="flex flex-row flex-wrap justify-end gap-2 [&>*]:min-w-fit [&>*]:flex-1 sm:[&>*]:flex-none">
              <Button type="button" variant="outline" onClick={onCancel}>
                Cancel
              </Button>
              <Button type="submit" disabled={!answer}>
                Check answer
              </Button>
            </div>
          </form>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

function PlanCard({ user }: { user: AdminUserDetail }) {
  const act = useAdminAction();
  const [busy, setBusy] = useState<"yearly" | "business" | "end" | null>(null);
  /** Plan waiting for the "are you sure" check */
  const [ask, setAsk] = useState<"yearly" | "business" | null>(null);
  const plan = user.plan;
  if (plan.state === "off") return null;
  const current = plan.state === "paid" ? (plan.tier ?? "general") : null;
  const run = async (kind: "yearly" | "business" | "end") => {
    setBusy(kind);
    try {
      await act.mutateAsync(
        kind === "end"
          ? { id: user.id, action: "plan-end" }
          : { id: user.id, action: "plan-grant", plan: kind },
      );
      toast.success(
        kind === "end"
          ? "Paid plan ended"
          : kind === "business"
            ? "Switched to Totalio Business"
            : "Switched to the General plan",
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  // What the account is on right now, shown as a badge so it can't be mistaken for one of the buttons.
  const now =
    plan.state === "paid"
      ? plan.tier === "business"
        ? { label: "Business", tone: "bg-primary/10 text-primary border-primary/25" }
        : { label: "General", tone: "bg-success/10 text-success border-success/25" }
      : plan.state === "free"
        ? { label: "Free plan", tone: "bg-sky-500/10 text-sky-700 border-sky-500/25 dark:text-sky-300" }
        : { label: "Locked", tone: "bg-destructive/10 text-destructive border-destructive/25" };
  const status =
    plan.state === "paid"
      ? `Until ${fullDate(plan.paidUntil)} · ${plan.paidDaysLeft} days left`
      : plan.state === "free"
        ? `Day ${plan.daysUsed} of 20 · ${plan.entries} of 20 entries`
        : plan.expired
          ? `Paid year ended ${fullDate(plan.paidUntil)}`
          : `Free plan ended (${plan.entries} entries, ${plan.daysUsed} days)`;
  return (
    <Card>
      <CardHeader className="space-y-0">
        <CardIconTitle icon={Sparkles}>Plan &amp; payments</CardIconTitle>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border bg-muted/30 px-3 py-2.5">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Current plan</span>
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm font-semibold", now.tone)}>
            {now.label === "Business" && <Briefcase className="h-3.5 w-3.5" />}
            {now.label}
          </span>
          <span className="text-sm text-muted-foreground">{status}</span>
        </div>
        <p className="mt-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Change plan</p>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button
            size="sm"
            variant="outline"
            loading={busy === "yearly"}
            disabled={!!busy || current === "general"}
            onClick={() => setAsk("yearly")}
            title={
              current === "business"
                ? "Switch to General: same end date, encryption turns off"
                : "Give 12 months of the General plan"
            }
          >
            {current === "general" ? (
              <>
                <Check /> On General
              </>
            ) : current ? (
              "Switch to General"
            ) : (
              "Give General · ₹199"
            )}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-primary/40 text-primary hover:bg-primary/5 hover:text-primary"
            loading={busy === "business"}
            disabled={!!busy || current === "business"}
            onClick={() => setAsk("business")}
            title="Give 12 months of Totalio Business from today"
          >
            {current === "business" ? (
              <>
                <Check /> On Business
              </>
            ) : (
              <>
                <Briefcase />{" "}
                {current ? "Switch to Business" : "Give Business · ₹499"}
              </>
            )}
          </Button>
          {plan.state === "paid" && (
            <Button
              variant="outline"
              size="sm"
              className="col-span-2 hover:border-destructive/40 hover:text-destructive sm:col-span-1"
              loading={busy === "end"}
              disabled={!!busy}
              onClick={() => run("end")}
            >
              End plan
            </Button>
          )}
        </div>
      </CardHeader>
      <PlanConfirmDialog
        kind={ask}
        userName={user.name}
        current={current}
        busy={!!busy}
        onCancel={() => setAsk(null)}
        onConfirm={async () => {
          const kind = ask;
          if (!kind) return;
          await run(kind);
          setAsk(null);
        }}
      />
      {user.payments.length > 0 && (
        <CardContent className="pt-0">
          <ul className="divide-y rounded-lg border text-sm">
            {user.payments.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-3 py-2"
              >
                <span className="font-medium">
                  {p.provider === "admin"
                    ? "Given by admin"
                    : money(p.amount / 100, p.currency)}
                  {p.planName && (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      · {p.planName}
                      {p.upgrade ? " (upgrade)" : ""}
                    </span>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {fullDate(p.paidAt, true)} · {fullDate(p.periodStart)} –{" "}
                  {fullDate(p.periodEnd)}
                  {p.paymentId ? ` · ${p.paymentId}` : ""}
                  {p.method ? ` · ${p.method}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}
