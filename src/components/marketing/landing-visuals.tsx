import {
  ArrowDownLeft,
  BarChart3,
  Bell,
  Camera,
  Car,
  Check,
  CheckCheck,
  Download,
  Fuel,
  Gamepad2,
  LayoutGrid,
  Landmark,
  Lock,
  MoreHorizontal,
  Plane,
  Plus,
  Receipt,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  UtensilsCrossed,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

/* Pictures of the app for the landing page. All decorative (aria-hidden):
   the text around them says the same thing. */

/** A phone outline with a status bar; the screen follows the light/dark theme. */
export function PhoneFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "relative rounded-[2.75rem] bg-neutral-900 p-[9px] shadow-[0_40px_80px_-30px_rgba(49,46,129,0.55)] ring-1 ring-black/10 dark:ring-white/10",
        className,
      )}
    >
      <span className="absolute -left-[3px] top-24 h-10 w-[3px] rounded-l bg-neutral-800" />
      <span className="absolute -left-[3px] top-36 h-14 w-[3px] rounded-l bg-neutral-800" />
      <span className="absolute -right-[3px] top-32 h-16 w-[3px] rounded-r bg-neutral-800" />
      <div className="relative flex h-full flex-col overflow-hidden rounded-[2.2rem] bg-background">
        <div className="flex items-center justify-between px-6 pb-1 pt-3 text-[11px] font-semibold">
          <span>9:41</span>
          <span className="absolute left-1/2 top-2.5 h-[22px] w-[84px] -translate-x-1/2 rounded-full bg-neutral-900" />
          <span className="flex items-center gap-1">
            <span className="flex items-end gap-[2px]">
              {[4, 6, 8, 10].map((h) => (
                <span key={h} className="w-[3px] rounded-sm bg-foreground" style={{ height: h }} />
              ))}
            </span>
            <span className="ml-1 h-[10px] w-[20px] rounded-[3px] border border-foreground/60 p-[1px]">
              <span className="block h-full w-3/4 rounded-[1px] bg-emerald-500" />
            </span>
          </span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
      </div>
    </div>
  );
}

const tint = (c: string) => ({ backgroundColor: `${c}1f`, color: c });

function AppBar({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white">
        <Wallet className="h-3.5 w-3.5" />
      </span>
      <p className="text-[15px] font-semibold tracking-tight">{title}</p>
      <span className="ml-auto">{right ?? <Bell className="h-4 w-4 text-muted-foreground" />}</span>
    </div>
  );
}

function TabBar({ active }: { active: number }) {
  const icons = [LayoutGrid, Wallet, null, Receipt, BarChart3];
  return (
    <div className="mt-auto flex items-center justify-around rounded-2xl border bg-card px-2 py-1.5 text-muted-foreground">
      {icons.map((Icon, i) =>
        Icon ? (
          <Icon key={i} className={cn("h-4 w-4", i === active && "text-primary")} />
        ) : (
          <span key={i} className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-glow">
            <Plus className="h-4 w-4" />
          </span>
        ),
      )}
    </div>
  );
}

const BARS = [
  { h: 100, c: "#8b5cf6", p: "42%", name: "Fun", icon: Gamepad2 },
  { h: 67, c: "#6366f1", p: "28%", name: "Food", icon: UtensilsCrossed },
  { h: 36, c: "#0ea5e9", p: "15%", name: "Travel", icon: Plane },
  { h: 24, c: "#10b981", p: "10%", name: "Shop", icon: ShoppingBag },
  { h: 12, c: "#94a3b8", p: "5%", name: "Others", icon: MoreHorizontal },
];

const RECENT = [
  { name: "Masala dosa", cat: "Food · Cash", amt: "₹220", icon: UtensilsCrossed, c: "#6366f1" },
  { name: "Uber to office", cat: "Travel · SBI", amt: "₹212", icon: Car, c: "#0ea5e9" },
  { name: "Electricity", cat: "Bills · HDFC", amt: "₹940", icon: Zap, c: "#f59e0b" },
];

/** The dashboard: balance, cash and bank, spending by category, recent expenses. */
export function DashboardScreen() {
  return (
    <div className="flex flex-1 flex-col gap-3 px-4 pb-3 pt-2">
      <AppBar title="Dashboard" />
      <div className="rounded-2xl bg-gradient-to-br from-indigo-700 via-violet-600 to-violet-500 p-3.5 text-white shadow-lg shadow-violet-600/25">
        <p className="text-[10px] text-white/80">Total Balance</p>
        <p className="mt-0.5 text-[22px] font-bold tracking-tight">₹18,420</p>
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[10px]">
          <div className="rounded-lg bg-white/15 px-2 py-1.5">
            <p className="text-white/75">Cash in hand</p>
            <p className="font-semibold">₹4,120</p>
          </div>
          <div className="rounded-lg bg-white/15 px-2 py-1.5">
            <p className="text-white/75">SBI</p>
            <p className="font-semibold">₹14,300</p>
          </div>
        </div>
      </div>
      <div className="rounded-2xl border bg-card p-3">
        <p className="text-[11px] font-semibold">Expenses by Category</p>
        <div className="mt-2 flex gap-1.5">
          {BARS.map((b, i) => (
            <div key={b.name} className="flex min-w-0 flex-1 flex-col items-center">
              <div className="flex h-[72px] w-full flex-col items-center justify-end">
                <span className={cn("mb-0.5 text-[8px] font-semibold", i === 0 ? "text-foreground" : "text-muted-foreground")}>{b.p}</span>
                <div
                  className="landing-grow w-full max-w-[26px] rounded-b-sm rounded-t-[5px]"
                  style={{ height: `${b.h * 0.78}%`, background: `linear-gradient(180deg, ${b.c}, ${b.c}b3)`, ["--grow-delay" as string]: `${600 + i * 110}ms` }}
                />
              </div>
              <span className="mt-1 flex h-5 w-5 items-center justify-center rounded-md" style={tint(b.c)}>
                <b.icon className="h-2.5 w-2.5" strokeWidth={2.4} />
              </span>
              <span className="mt-0.5 w-full truncate text-center text-[8px] text-muted-foreground">{b.name}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border bg-card px-3 py-2">
        <p className="text-[11px] font-semibold">Recent</p>
        {RECENT.map((r) => (
          <div key={r.name} className="flex items-center gap-2 border-b py-1.5 last:border-0">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg" style={tint(r.c)}>
              <r.icon className="h-3 w-3" />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[10px] font-medium">{r.name}</p>
              <p className="text-[8px] text-muted-foreground">{r.cat}</p>
            </div>
            <span className="text-[10px] font-semibold">{r.amt}</span>
          </div>
        ))}
      </div>
      <TabBar active={0} />
    </div>
  );
}

const ACCOUNTS = [
  { name: "Cash in hand", sub: "In your wallet", amt: "₹5,000", c: "#10b981", icon: Wallet },
  { name: "SBI", sub: "Savings account", amt: "₹32,000", c: "#0ea5e9", icon: Landmark },
  { name: "HDFC", sub: "Salary account", amt: "₹12,500", c: "#6366f1", icon: Landmark },
  { name: "ICICI", sub: "Business account", amt: "₹8,750", c: "#8b5cf6", icon: Landmark },
];

/** Adding money to cash and each bank. */
export function MoneyScreen() {
  return (
    <div className="flex flex-1 flex-col gap-2.5 px-4 pb-3 pt-2">
      <AppBar title="Add money" right={<X className="h-4 w-4 text-muted-foreground" />} />
      <div className="rounded-2xl border bg-card p-3 text-center">
        <p className="text-[9px] font-medium uppercase tracking-wider text-muted-foreground">Money in this month</p>
        <p className="mt-0.5 text-[24px] font-bold tracking-tight">₹58,250</p>
      </div>
      {ACCOUNTS.map((a) => (
        <div key={a.name} className="flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={tint(a.c)}>
            <a.icon className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-[11px] font-semibold">{a.name}</p>
            <p className="text-[9px] text-muted-foreground">{a.sub}</p>
          </div>
          <span className="text-[11px] font-semibold">{a.amt}</span>
        </div>
      ))}
      <div className="flex flex-wrap gap-1">
        {["Every month", "Once", "Every year"].map((p, i) => (
          <span key={p} className={cn("rounded-full border px-2 py-0.5 text-[9px] font-medium", i === 0 ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground")}>
            {p}
          </span>
        ))}
      </div>
      <div className="mt-auto flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 py-2 text-[11px] font-semibold text-white">
        <Check className="h-3.5 w-3.5" /> Save
      </div>
    </div>
  );
}

const HISTORY = [
  { day: "Today", items: [
    { name: "Masala dosa", cat: "Food · Cash", amt: "₹220", icon: UtensilsCrossed, c: "#6366f1" },
    { name: "Petrol", cat: "Travel · SBI", amt: "₹500", icon: Fuel, c: "#0ea5e9" },
  ] },
  { day: "Yesterday", items: [
    { name: "Groceries", cat: "Home · HDFC", amt: "₹640", icon: ShoppingCart, c: "#10b981" },
    { name: "Movie night", cat: "Fun · Cash", amt: "₹450", icon: Gamepad2, c: "#8b5cf6" },
    { name: "Electricity", cat: "Bills · HDFC", amt: "₹940", icon: Zap, c: "#f59e0b" },
  ] },
];

/** Expenses: by category or history, with filters. */
export function ExpensesScreen() {
  return (
    <div className="flex flex-1 flex-col gap-2.5 px-4 pb-3 pt-2">
      <AppBar title="Expenses" />
      <div className="grid grid-cols-2 rounded-xl bg-muted p-0.5 text-center text-[10px] font-semibold">
        <span className="rounded-[10px] py-1 text-muted-foreground">By category</span>
        <span className="rounded-[10px] bg-card py-1 shadow-sm">History</span>
      </div>
      <div className="flex gap-1">
        {["This month", "Food", "₹100+"].map((c, i) => (
          <span key={c} className={cn("flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[9px] font-medium", i ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground")}>
            {c}
            {i > 0 && <X className="h-2 w-2" />}
          </span>
        ))}
      </div>
      {HISTORY.map((g) => (
        <div key={g.day} className="rounded-2xl border bg-card px-3 py-1.5">
          <p className="pt-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{g.day}</p>
          {g.items.map((r) => (
            <div key={r.name} className="flex items-center gap-2 border-b py-1.5 last:border-0">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg" style={tint(r.c)}>
                <r.icon className="h-3 w-3" />
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-[10px] font-medium">{r.name}</p>
                <p className="text-[8px] text-muted-foreground">{r.cat}</p>
              </div>
              <span className="text-[10px] font-semibold">{r.amt}</span>
            </div>
          ))}
        </div>
      ))}
      <div className="flex items-center justify-between rounded-xl bg-primary/10 px-3 py-2 text-[10px] font-semibold text-primary">
        <span>5 expenses</span>
        <span>₹2,750</span>
      </div>
      <TabBar active={3} />
    </div>
  );
}

/** Reports: the monthly trend, a donut by category and export. */
export function ReportsScreen() {
  const pts = [38, 52, 44, 63, 58, 74, 66, 82];
  const w = 220;
  const h = 70;
  const line = pts.map((p, i) => `${(i / (pts.length - 1)) * w},${h - (p / 100) * h}`).join(" ");
  const donut = [
    { v: 42, c: "#8b5cf6" },
    { v: 28, c: "#6366f1" },
    { v: 15, c: "#0ea5e9" },
    { v: 15, c: "#10b981" },
  ];
  let acc = 0;
  return (
    <div className="flex flex-1 flex-col gap-2.5 px-4 pb-3 pt-2">
      <AppBar title="Reports" />
      <div className="rounded-2xl border bg-card p-3">
        <div className="flex items-baseline justify-between">
          <p className="text-[11px] font-semibold">Spending each month</p>
          <span className="text-[9px] font-semibold text-emerald-600">−8%</span>
        </div>
        <svg viewBox={`0 0 ${w} ${h + 4}`} className="mt-2 h-[78px] w-full overflow-visible">
          <defs>
            <linearGradient id="lp-area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#8b5cf6" stopOpacity="0.35" />
              <stop offset="1" stopColor="#8b5cf6" stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={`0,${h} ${line} ${w},${h}`} fill="url(#lp-area)" />
          <polyline points={line} fill="none" stroke="#7c3aed" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="landing-draw" pathLength={1} />
        </svg>
        <div className="mt-1 flex justify-between text-[7px] text-muted-foreground">
          {["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"].map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-3 rounded-2xl border bg-card p-3">
        <svg viewBox="0 0 42 42" className="h-[70px] w-[70px] shrink-0 -rotate-90">
          {donut.map((d) => {
            const el = <circle key={d.c} cx="21" cy="21" r="15.9" fill="none" stroke={d.c} strokeWidth="6" strokeDasharray={`${d.v - 1.5} ${100 - d.v + 1.5}`} strokeDashoffset={-acc} />;
            acc += d.v;
            return el;
          })}
        </svg>
        <div className="min-w-0 flex-1 space-y-1">
          {[
            ["Fun", "#8b5cf6", "42%"],
            ["Food", "#6366f1", "28%"],
            ["Travel", "#0ea5e9", "15%"],
            ["Shopping", "#10b981", "15%"],
          ].map(([n, c, p]) => (
            <p key={n} className="flex items-center gap-1.5 text-[9px]">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: c }} />
              <span className="flex-1 text-muted-foreground">{n}</span>
              <span className="font-semibold">{p}</span>
            </p>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border bg-card p-3">
        <p className="text-[10px] font-semibold">Travel = Train + Bus + Flight</p>
        <p className="mt-0.5 text-[9px] text-muted-foreground">Formula total · ₹3,480 this month</p>
      </div>
      <div className="flex gap-1.5">
        {["CSV", "Excel", "PDF"].map((x) => (
          <span key={x} className="flex flex-1 items-center justify-center gap-1 rounded-lg border bg-card py-1.5 text-[9px] font-semibold">
            <Download className="h-2.5 w-2.5" /> {x}
          </span>
        ))}
      </div>
      <TabBar active={4} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Compositions                                                         */
/* ------------------------------------------------------------------ */

/** Positions (and tilts) its child, which rises in on load. The rise lives on an
    inner element so its transform never fights the outer translate/rotate. */
function Rise({ className, delay, children }: { className?: string; delay: number; children: React.ReactNode }) {
  return (
    <div className={cn("absolute", className)}>
      <div className="landing-rise" style={{ ["--rise-delay" as string]: `${delay}ms` }}>
        {children}
      </div>
    </div>
  );
}

const FLOAT = "rounded-2xl border bg-card/95 shadow-[0_24px_50px_-24px_rgba(15,23,42,0.45)] backdrop-blur";

/** Hero on phones and tablets: three phones fanned out over dashed rings, with notes floating around. */
function PhoneFan() {
  return (
    <div className="relative mx-auto h-[540px] w-full max-w-5xl sm:h-[600px]" aria-hidden>
      {/* rings */}
      <div className="absolute left-1/2 top-10 h-[760px] w-[760px] -translate-x-1/2">
        <div className="landing-spin-slow h-full w-full rounded-full border border-dashed border-primary/25" />
      </div>
      <div className="absolute left-1/2 top-40 h-[520px] w-[520px] -translate-x-1/2 rounded-full border border-primary/10" />
      <div className="absolute left-1/2 top-24 h-[420px] w-[620px] -translate-x-1/2 rounded-full bg-violet-500/15 blur-[90px]" />

      {/* side phones */}
      <Rise delay={450} className="left-1/2 top-24 hidden -translate-x-[112%] -rotate-[5deg] sm:block">
        <PhoneFrame className="h-[520px] w-[250px]">
          <ExpensesScreen />
        </PhoneFrame>
      </Rise>
      <Rise delay={550} className="left-1/2 top-24 hidden translate-x-[12%] rotate-[5deg] sm:block">
        <PhoneFrame className="h-[520px] w-[250px]">
          <MoneyScreen />
        </PhoneFrame>
      </Rise>
      {/* centre phone */}
      <Rise delay={300} className="left-1/2 top-0 z-10 -translate-x-1/2">
        <div className="landing-bob">
          <PhoneFrame className="h-[600px] w-[290px]">
            <DashboardScreen />
          </PhoneFrame>
        </div>
      </Rise>

      {/* floating notes */}
      <Rise delay={900} className="left-0 top-[48%] z-20 hidden -rotate-[4deg] md:block lg:-left-8">
        <div className={cn(FLOAT, "flex items-center gap-3 p-3.5 pr-5")}>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Camera className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <p className="text-[11px] text-muted-foreground">Bill read · 3 items</p>
            <p className="mt-0.5 text-[20px] font-bold tracking-tight">₹1,240</p>
            <p className="text-[10px] text-muted-foreground">Added to Food</p>
          </div>
          <span className="ml-2 self-start rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">Saved</span>
        </div>
      </Rise>
      <Rise delay={1050} className="right-0 top-[12%] z-20 hidden rotate-[3deg] md:block lg:-right-8">
        <div className={cn(FLOAT, "w-56 p-4")}>
          <div className="flex items-start justify-between">
            <p className="text-[11px] leading-snug text-muted-foreground">Spent this month</p>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-semibold text-emerald-600 dark:text-emerald-400">−12%</span>
          </div>
          <p className="mt-1 text-[16px] font-semibold tracking-tight">Every rupee counts.</p>
          <div className="mt-3 flex h-12 items-end gap-1.5">
            {[30, 45, 35, 60, 50, 72, 95].map((v, i) => (
              <span
                key={i}
                className={cn("landing-grow flex-1 rounded-md", i === 6 ? "bg-gradient-to-t from-indigo-500 to-violet-500" : "bg-primary/15")}
                style={{ height: `${v}%`, ["--grow-delay" as string]: `${1200 + i * 80}ms` }}
              />
            ))}
          </div>
        </div>
      </Rise>
      <Rise delay={1200} className="bottom-[16%] right-0 z-20 hidden -rotate-[2deg] md:block lg:-right-4">
        <div className={cn(FLOAT, "flex items-center gap-2.5 p-3 pr-4")}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <ArrowDownLeft className="h-4 w-4" />
          </span>
          <div className="leading-tight">
            <p className="text-[11px] font-semibold">Statement imported</p>
            <p className="text-[10px] text-muted-foreground">42 expenses from SBI · March</p>
          </div>
        </div>
      </Rise>
      {/* round icon bubbles */}
      <span className="landing-bob absolute left-[14%] top-[10%] hidden h-12 w-12 items-center justify-center rounded-full border bg-card text-primary shadow-lg [animation-delay:-2s] lg:flex">
        <Lock className="h-5 w-5" />
      </span>
      <span className="landing-bob absolute right-[16%] top-[-2%] hidden h-14 w-14 items-center justify-center rounded-full border bg-card text-primary shadow-lg [animation-delay:-4s] lg:flex">
        <Receipt className="h-6 w-6" />
      </span>
      <span className="absolute left-[24%] top-[2%] hidden h-3 w-3 rounded-full border-2 border-primary/30 lg:block">
        <span className="absolute inset-0 animate-ping rounded-full bg-primary/40" />
      </span>
    </div>
  );
}

/** "FREE ₹0" coin with text running round it. */
export function SpinBadge({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("relative h-32 w-32", className)} aria-hidden>
      <svg viewBox="0 0 120 120" className="landing-spin absolute inset-0 h-full w-full">
        <defs>
          <path id="spin-badge-path" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" />
        </defs>
        <text className="fill-foreground text-[10.5px] font-bold uppercase tracking-[0.2em]">
          <textPath href="#spin-badge-path">{text}</textPath>
        </text>
      </svg>
      <span className="absolute inset-[26%] flex flex-col items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-[0_10px_30px_-6px_rgba(124,58,237,0.7)] ring-4 ring-white/40">
        <span className="text-[8px] font-bold uppercase tracking-widest text-white/85">Free</span>
        <span className="-mt-0.5 text-[22px] font-bold leading-none">₹0</span>
      </span>
    </div>
  );
}

/** A tilted phone over a soft gradient ring, with a little 3D tile and a toast. */
export function RingPhone({ screen, note, flip }: { screen: React.ReactNode; note: string; flip?: boolean }) {
  return (
    <div className="relative mx-auto flex h-[520px] w-full max-w-[420px] items-center justify-center" aria-hidden>
      <div className="absolute h-[360px] w-[360px] rounded-full bg-[conic-gradient(from_200deg,#818cf8,#a78bfa,#c084fc,#818cf8)] opacity-70 [mask:radial-gradient(circle,transparent_56%,#000_57%)] dark:opacity-40" />
      <span
        className={cn(
          "landing-bob absolute h-16 w-16 rounded-2xl shadow-xl",
          flip ? "left-0 top-24 bg-gradient-to-br from-violet-400 to-indigo-500 [animation-delay:-3s]" : "right-2 top-20 bg-gradient-to-br from-purple-400 to-violet-600",
          "rotate-12",
        )}
      />
      <PhoneFrame className={cn("relative h-[500px] w-[250px]", flip ? "-rotate-[10deg]" : "rotate-[10deg]")}>{screen}</PhoneFrame>
      <div className={cn("absolute bottom-16 flex items-center gap-2.5 rounded-2xl border bg-card px-4 py-3 text-[14px] shadow-[0_24px_50px_-24px_rgba(15,23,42,0.5)]", flip ? "-right-2 rotate-[-3deg]" : "-left-2 rotate-[-3deg]")}>
        <CheckCheck className="h-4 w-4 text-primary" /> {note}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Laptop, tablet and phone (the hero on big screens)                   */
/* ------------------------------------------------------------------ */

/** A laptop: thin black bezel with a camera dot, and an aluminium base with a notch. */
function LaptopFrame({ children, className, screenClassName }: { children: React.ReactNode; className?: string; screenClassName?: string }) {
  return (
    <div className={cn("relative", className)}>
      <div className="relative rounded-t-[1.3rem] rounded-b-[6px] bg-neutral-900 p-[11px] pb-[13px] shadow-[0_50px_90px_-40px_rgba(49,46,129,0.65)] ring-1 ring-black/10 dark:ring-white/15">
        <span className="absolute left-1/2 top-[4px] h-[4px] w-[4px] -translate-x-1/2 rounded-full bg-neutral-600" />
        <div className={cn("relative overflow-hidden rounded-[6px] bg-background", screenClassName)}>{children}</div>
      </div>
      <div className="relative -mx-[7%] h-[16px] rounded-b-[18px] rounded-t-[3px] bg-gradient-to-b from-neutral-200 via-neutral-300 to-neutral-400 shadow-[0_24px_40px_-18px_rgba(15,23,42,0.6)] dark:from-neutral-600 dark:via-neutral-700 dark:to-neutral-800">
        <span className="absolute left-1/2 top-0 h-[6px] w-[16%] -translate-x-1/2 rounded-b-xl bg-neutral-400/80 dark:bg-neutral-900/50" />
      </div>
    </div>
  );
}

/** A tablet in portrait: even black bezel and a camera dot. */
function TabletFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative rounded-[1.9rem] bg-neutral-900 p-[11px] shadow-[0_40px_80px_-30px_rgba(49,46,129,0.55)] ring-1 ring-black/10 dark:ring-white/10", className)}>
      <span className="absolute left-1/2 top-[4px] h-[4px] w-[4px] -translate-x-1/2 rounded-full bg-neutral-600" />
      <div className="relative flex h-full flex-col overflow-hidden rounded-[1.25rem] bg-background pt-2">{children}</div>
    </div>
  );
}

const SIDE_NAV = [
  { name: "Dashboard", icon: LayoutGrid },
  { name: "Expenses", icon: Receipt },
  { name: "Money", icon: Wallet },
  { name: "Reports", icon: BarChart3 },
  { name: "Settings", icon: Settings },
];

/** The dashboard as it looks on a computer: side menu, totals, chart and recent expenses. */
function DesktopDashboardScreen() {
  const pts = [30, 46, 40, 58, 52, 70, 62, 80, 74, 88];
  const w = 300;
  const h = 64;
  const line = pts.map((p, i) => `${(i / (pts.length - 1)) * w},${h - (p / 100) * h}`).join(" ");
  return (
    <div className="flex h-full text-left">
      <aside className="flex w-[148px] shrink-0 flex-col gap-1 border-r bg-muted/40 p-3">
        <div className="mb-3 flex items-center gap-1.5 px-1">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white">
            <Wallet className="h-3 w-3" />
          </span>
          <span className="text-[13px] font-semibold tracking-tight">
            Total<span className="text-primary">io</span>
          </span>
        </div>
        {SIDE_NAV.map((n, i) => (
          <span
            key={n.name}
            className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 text-[10.5px] font-medium", i === 0 ? "bg-primary/10 text-primary" : "text-muted-foreground")}
          >
            <n.icon className="h-3.5 w-3.5" /> {n.name}
          </span>
        ))}
        <div className="mt-auto rounded-xl bg-gradient-to-br from-indigo-500/15 to-violet-500/15 p-2.5">
          <p className="text-[9px] font-semibold">Left to spend</p>
          <p className="text-[15px] font-bold tracking-tight">₹5,940</p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-primary/15">
            <div className="h-full w-[68%] rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <div>
            <p className="text-[9.5px] text-muted-foreground">Good morning</p>
            <p className="text-[16px] font-semibold tracking-tight">Dashboard</p>
          </div>
          <span className="ml-auto flex h-7 w-44 items-center gap-1.5 rounded-lg border bg-card px-2 text-[9.5px] text-muted-foreground">
            <Search className="h-3 w-3" /> Search expenses
          </span>
          <span className="flex h-7 items-center gap-1 rounded-lg bg-gradient-to-r from-indigo-500 to-violet-600 px-2.5 text-[10px] font-semibold text-white shadow-glow">
            <Plus className="h-3 w-3" /> Add expense
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-gradient-to-br from-indigo-700 via-violet-600 to-violet-500 p-3 text-white shadow-lg shadow-violet-600/25">
            <p className="text-[9px] text-white/80">Total Balance</p>
            <p className="mt-0.5 text-[19px] font-bold tracking-tight">₹18,420</p>
            <p className="text-[8.5px] text-white/75">Cash ₹4,120 · SBI ₹14,300</p>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <p className="text-[9px] text-muted-foreground">Spent this month</p>
            <p className="mt-0.5 text-[19px] font-bold tracking-tight">₹12,480</p>
            <p className="text-[8.5px] font-semibold text-emerald-600 dark:text-emerald-400">12% less than last month</p>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <p className="text-[9px] text-muted-foreground">Income this month</p>
            <p className="mt-0.5 text-[19px] font-bold tracking-tight">₹30,900</p>
            <p className="text-[8.5px] text-muted-foreground">Salary · Freelance</p>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[1.25fr_1fr] gap-2.5">
          <div className="flex flex-col rounded-xl border bg-card p-3">
            <div className="flex items-baseline justify-between">
              <p className="text-[10.5px] font-semibold">Expenses by Category</p>
              <span className="text-[8.5px] text-muted-foreground">This month</span>
            </div>
            <div className="mt-2 flex flex-1 gap-2">
              {BARS.map((b, i) => (
                <div key={b.name} className="flex min-w-0 flex-1 flex-col items-center">
                  <div className="flex w-full flex-1 flex-col items-center justify-end">
                    <span className={cn("mb-0.5 text-[8px] font-semibold", i === 0 ? "text-foreground" : "text-muted-foreground")}>{b.p}</span>
                    <div
                      className="landing-grow w-full max-w-[30px] rounded-b-sm rounded-t-[5px]"
                      style={{ height: `${b.h * 0.8}%`, background: `linear-gradient(180deg, ${b.c}, ${b.c}b3)`, ["--grow-delay" as string]: `${700 + i * 110}ms` }}
                    />
                  </div>
                  <span className="mt-1 flex h-5 w-5 items-center justify-center rounded-md" style={tint(b.c)}>
                    <b.icon className="h-2.5 w-2.5" strokeWidth={2.4} />
                  </span>
                  <span className="mt-0.5 w-full truncate text-center text-[8px] text-muted-foreground">{b.name}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2.5">
            <div className="rounded-xl border bg-card p-3">
              <p className="text-[10.5px] font-semibold">Spending trend</p>
              <svg viewBox={`0 0 ${w} ${h + 4}`} className="mt-1.5 h-[52px] w-full overflow-visible" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="lp-desk-area" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="#8b5cf6" stopOpacity="0.35" />
                    <stop offset="1" stopColor="#8b5cf6" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <polygon points={`0,${h} ${line} ${w},${h}`} fill="url(#lp-desk-area)" />
                <polyline points={line} fill="none" stroke="#7c3aed" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="landing-draw" pathLength={1} vectorEffect="non-scaling-stroke" />
              </svg>
            </div>
            <div className="flex-1 rounded-xl border bg-card px-3 py-2">
              <p className="text-[10.5px] font-semibold">Recent</p>
              {RECENT.map((r) => (
                <div key={r.name} className="flex items-center gap-2 border-b py-1 last:border-0">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md" style={tint(r.c)}>
                    <r.icon className="h-2.5 w-2.5" />
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-[9.5px] font-medium">{r.name}</p>
                    <p className="text-[7.5px] text-muted-foreground">{r.cat}</p>
                  </div>
                  <span className="text-[9.5px] font-semibold">{r.amt}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Hero on big screens: Totalio on a laptop, a tablet and a phone, with notes floating around. */
function DeviceTrio() {
  return (
    <div className="relative mx-auto h-[640px] w-full max-w-6xl origin-top scale-[0.74] -mb-[166px] xl:mb-0 xl:scale-100" aria-hidden>
      {/* rings and glow */}
      <div className="absolute left-1/2 top-0 h-[820px] w-[820px] -translate-x-1/2">
        <div className="landing-spin-slow h-full w-full rounded-full border border-dashed border-primary/25" />
      </div>
      <div className="absolute left-1/2 top-24 h-[440px] w-[760px] -translate-x-1/2 rounded-full bg-violet-500/15 blur-[90px]" />

      {/* laptop */}
      <Rise delay={300} className="left-1/2 top-6 z-10 -translate-x-1/2">
        <LaptopFrame className="w-[760px]" screenClassName="h-[440px]">
          <DesktopDashboardScreen />
        </LaptopFrame>
      </Rise>
      {/* tablet, front left */}
      <Rise delay={500} className="left-1/2 top-[160px] z-20 -translate-x-[615px] -rotate-[4deg]">
        <div className="landing-bob [animation-delay:-2s]">
          <TabletFrame className="h-[390px] w-[290px]">
            <ReportsScreen />
          </TabletFrame>
        </div>
      </Rise>
      {/* phone, front right */}
      <Rise delay={650} className="left-1/2 top-[140px] z-20 translate-x-[345px] rotate-[4deg]">
        <div className="landing-bob">
          <PhoneFrame className="h-[440px] w-[214px]">
            <ExpensesScreen />
          </PhoneFrame>
        </div>
      </Rise>

      {/* floating notes */}
      <Rise delay={900} className="left-1/2 top-[40px] z-30 -translate-x-[630px] -rotate-[4deg]">
        <div className={cn(FLOAT, "flex items-center gap-3 p-3.5 pr-5")}>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Camera className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <p className="text-[11px] text-muted-foreground">Bill read · 3 items</p>
            <p className="mt-0.5 text-[20px] font-bold tracking-tight">₹1,240</p>
            <p className="text-[10px] text-muted-foreground">Added to Food</p>
          </div>
          <span className="ml-2 self-start rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">Saved</span>
        </div>
      </Rise>
      <Rise delay={1100} className="left-1/2 top-[50px] z-30 translate-x-[395px] rotate-[3deg]">
        <div className={cn(FLOAT, "flex items-center gap-2.5 p-3 pr-4")}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <ArrowDownLeft className="h-4 w-4" />
          </span>
          <div className="leading-tight">
            <p className="text-[11px] font-semibold">Statement imported</p>
            <p className="text-[10px] text-muted-foreground">42 expenses from SBI · March</p>
          </div>
        </div>
      </Rise>
    </div>
  );
}

/** Hero picture: a laptop, tablet and phone on big screens; three phones on smaller ones. */
export function HeroPhones() {
  return (
    <>
      <div className="lg:hidden">
        <PhoneFan />
      </div>
      <div className="hidden lg:block">
        <DeviceTrio />
      </div>
    </>
  );
}

/** The picture on the login / sign-up side panel: a phone with the dashboard, cut off by the
    panel's bottom edge, with two notes floating beside it. */
export function AuthShowcase() {
  return (
    <div className="relative mx-auto h-full w-full max-w-[460px]" aria-hidden>
      <div className="absolute left-1/2 top-10 h-[520px] w-[520px] -translate-x-1/2">
        <div className="landing-spin-slow h-full w-full rounded-full border border-dashed border-white/20" />
      </div>
      <div className="absolute left-1/2 top-24 h-80 w-80 -translate-x-1/2 rounded-full bg-violet-500/40 blur-[90px]" />
      <Rise delay={150} className="left-1/2 top-0 z-10 -translate-x-1/2">
        <PhoneFrame className="h-[600px] w-[290px] text-foreground shadow-[0_40px_90px_-30px_rgba(0,0,0,0.8)]">
          <DashboardScreen />
        </PhoneFrame>
      </Rise>
      <Rise delay={700} className="-left-16 top-[34%] z-20 hidden -rotate-[4deg] xl:block">
        <div className="landing-bob">
          <div className={cn(FLOAT, "flex items-center gap-3 p-3.5 pr-5 text-foreground")}>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Camera className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <p className="text-[11px] text-muted-foreground">Bill read · 3 items</p>
              <p className="mt-0.5 text-[20px] font-bold tracking-tight">₹1,240</p>
              <p className="text-[10px] text-muted-foreground">Added to Food</p>
            </div>
          </div>
        </div>
      </Rise>
      <Rise delay={950} className="-right-20 top-[4%] z-20 hidden rotate-[3deg] xl:block">
        <div className="landing-bob [animation-delay:-3s]">
          <div className={cn(FLOAT, "flex items-center gap-2.5 p-3 pr-4 text-foreground")}>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <p className="text-[11px] font-semibold">Statement imported</p>
              <p className="text-[10px] text-muted-foreground">42 expenses from SBI · March</p>
            </div>
          </div>
        </div>
      </Rise>
    </div>
  );
}
