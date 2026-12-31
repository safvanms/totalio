import { z } from "zod";
import { isValidDateKey } from "@/lib/dates";
import { MAX_AMOUNT } from "@/lib/money";
import { sourceKey } from "@/lib/sources";
import { formulaSchema } from "@/lib/formula/tokens";
import { ICON_NAMES } from "@/lib/constants";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a valid colour");

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60, "Name must be 60 characters or fewer"),
  description: optionalText(240),
  color: hexColor,
  icon: z.string().refine((v) => ICON_NAMES.includes(v), "Pick an icon"),
  type: z.enum(["NORMAL", "CALCULATED"]),
  formula: formulaSchema.optional().nullable(),
});
export type CategoryInput = z.input<typeof categoryInputSchema>;

export const categoryUpdateSchema = categoryInputSchema.partial();

export const dateKeySchema = z
  .string({ required_error: "Date is required" })
  .refine(isValidDateKey, "Enter a valid date");

export const amountSchema = z.coerce
  .number({ invalid_type_error: "Amount must be a number" })
  .finite("Amount must be a number")
  .positive("Amount must be greater than 0")
  .max(MAX_AMOUNT, "Amount is too large")
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, "Use at most 2 decimal places");

export const sourceTypeSchema = z.enum(["CASH", "BANK"]);
const bankNameSchema = optionalText(40);

export const expenseInputSchema = z.object({
  categoryId: z.string().min(1, "Choose a category"),
  particular: z.string().trim().min(1, "Particular is required").max(120, "Keep it under 120 characters"),
  amount: amountSchema,
  expenseDate: dateKeySchema,
  description: optionalText(500),
  notes: optionalText(1000),
  /** Where the money came from; left out = cash in hand */
  sourceType: sourceTypeSchema.optional(),
  bankName: bankNameSchema,
});
export type ExpenseInput = z.input<typeof expenseInputSchema>;
export type ExpenseValues = z.output<typeof expenseInputSchema>;

export const cashInputSchema = z
  .object({
    title: z.string().trim().min(1, "Give it a name, e.g. Salary").max(60, "Keep it under 60 characters"),
    amount: amountSchema,
    startDate: dateKeySchema,
    endDate: dateKeySchema,
    note: optionalText(500),
    /** Where the money is kept; cash in hand unless a bank is chosen */
    sourceType: sourceTypeSchema.optional().default("CASH"),
    bankName: bankNameSchema,
  })
  .refine((v) => v.endDate >= v.startDate, { message: "The end date can't be before the start date", path: ["endDate"] });
export type CashInput = z.input<typeof cashInputSchema>;
export type CashValues = z.output<typeof cashInputSchema>;

/** Moving money from one account to another (a contra entry). */
export const cashTransferSchema = z
  .object({
    fromType: sourceTypeSchema,
    fromBank: bankNameSchema,
    toType: sourceTypeSchema,
    toBank: bankNameSchema,
    amount: amountSchema,
    date: dateKeySchema,
    note: optionalText(500),
  })
  .refine((v) => sourceKey({ sourceType: v.fromType, bankName: v.fromBank }) !== sourceKey({ sourceType: v.toType, bankName: v.toBank }), {
    message: "Choose two different accounts",
    path: ["toBank"],
  });
/** Renaming or deleting a bank (every entry that uses it). `bankName` empty = the unnamed bank. */
export const bankChangeSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("rename"),
    bankName: bankNameSchema,
    newName: z.string().trim().min(1, "Enter a name for the bank").max(40, "Keep it under 40 characters"),
  }),
  z.object({ action: z.literal("delete"), bankName: bankNameSchema }),
]);
export type BankChangeInput = z.input<typeof bankChangeSchema>;

export type CashTransferInput = z.input<typeof cashTransferSchema>;
export type CashTransferValues = z.output<typeof cashTransferSchema>;

const optionalDateKey = z
  .union([dateKeySchema, z.literal(""), z.null()])
  .optional()
  .transform((v) => (v ? v : null));

export const loanInputSchema = z
  .object({
    type: z.enum(["BORROWED", "LENT"], { required_error: "Choose borrowed or lent" }),
    person: z.string().trim().min(1, "Who is it with?").max(60, "Keep it under 60 characters"),
    amount: amountSchema,
    loanDate: dateKeySchema,
    dueDate: optionalDateKey,
    /** Paid back so far */
    repaid: z.coerce
      .number({ invalid_type_error: "Enter a number" })
      .finite()
      .min(0, "Can't be negative")
      .max(MAX_AMOUNT, "Amount is too large")
      .optional()
      .default(0),
    note: optionalText(500),
  })
  .refine((v) => v.repaid <= v.amount, { message: "Can't be more than the amount", path: ["repaid"] })
  .refine((v) => !v.dueDate || v.dueDate >= v.loanDate, { message: "The due date can't be before the date", path: ["dueDate"] });
export type LoanInput = z.input<typeof loanInputSchema>;
export type LoanValues = z.output<typeof loanInputSchema>;

/** A monthly budget. categoryId null (or "all") = overall budget for every expense. */
export const budgetInputSchema = z.object({
  categoryId: z
    .union([z.string().min(1).max(64), z.null()])
    .optional()
    .transform((v) => (!v || v === "all" ? null : v)),
  amount: amountSchema,
  /** The day tracking starts; the first month is pro-rated from it */
  startDate: dateKeySchema,
  alertAt: z.coerce.number().int().min(50, "Between 50% and 100%").max(100, "Between 50% and 100%").optional().default(80),
  rollover: z.boolean().optional().default(false),
  note: optionalText(300),
});
export type BudgetInput = z.input<typeof budgetInputSchema>;
export type BudgetValues = z.output<typeof budgetInputSchema>;

export const expenseBatchSchema = z.object({
  expenses: z.array(expenseInputSchema).min(1, "Add at least one expense").max(200, "Up to 200 rows at a time"),
});

export const dashboardPrefsSchema = z.object({
  defaultRange: z.enum(["prev_month", "today", "week", "month", "year", "all", "custom"]).default("month"),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]).default(1),
  showCalculatedOnDashboard: z.boolean().default(true),
  visibleCharts: z.preprocess(
    // Saved before the "top 4 + Others" bars existed (no "bars" key): the donut and the
    // top-categories chart show the same data, so they start hidden; Settings can turn them on.
    (v) => (v && typeof v === "object" && !("bars" in v) ? { ...v, donut: false, top: false } : v),
    z
    .object({
      bars: z.boolean().default(true),
      donut: z.boolean().default(false),
      monthly: z.boolean().default(true),
      trend: z.boolean().default(true),
      top: z.boolean().default(false),
      cumulative: z.boolean().default(true),
      heatmap: z.boolean().default(true),
    })
    .default({}),
  ),
  holdSavings: z.boolean().default(true),
});

export const settingsSchema = z.object({
  currency: z.string().min(3).max(3),
  dateFormat: z.string().min(1).max(20),
  dashboard: dashboardPrefsSchema,
});

/* Accounts ---------------------------------------------------------------- */

export const emailSchema = z
  .string({ required_error: "Email is required" })
  .trim()
  .toLowerCase()
  .min(1, "Email is required")
  .max(254, "Email is too long")
  .email("Enter a valid email address");

export const newPasswordSchema = z
  .string({ required_error: "Password is required" })
  .min(8, "Use at least 8 characters")
  .max(128, "Use at most 128 characters")
  .refine((p) => /[A-Za-z]/.test(p) && /[0-9]/.test(p), "Use at least one letter and one number");

export const nameSchema = z.string().trim().min(1, "Name is required").max(60, "Keep it under 60 characters");

export const signupSchema = z.object({ name: nameSchema, email: emailSchema, password: newPasswordSchema });
/** The Create account form (website and app): the password typed twice. Only signupSchema's fields are sent. */
export const signupFormSchema = signupSchema
  .extend({ confirm: z.string().min(1, "Type your password again") })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
export type SignupFormInput = z.infer<typeof signupFormSchema>;
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, "Password is required").max(128) });
export const changePasswordSchema = z.object({
  /** Empty when the account has no password yet (Google/Apple only). */
  currentPassword: z.string().max(128).optional().default(""),
  newPassword: newPasswordSchema,
});
export const deleteAccountSchema = z.object({
  password: z.string().max(128).optional(),
  /** Used instead of a password by accounts that only sign in with Google/Apple. */
  confirmEmail: z.string().max(254).optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

/* Backup ------------------------------------------------------------------ */

export const backupSchema = z.object({
  // "spendly" = files exported before the app was renamed; still importable.
  app: z.enum(["totalio", "spendly"]),
  version: z.number().int(),
  exportedAt: z.string(),
  settings: settingsSchema.partial().optional(),
  categories: z
    .array(
      z.object({
        id: z.string(),
        code: z.string(),
        name: z.string(),
        description: z.string().nullable().optional(),
        color: z.string(),
        icon: z.string(),
        type: z.enum(["NORMAL", "CALCULATED"]),
        formula: formulaSchema.nullable().optional(),
        createdAt: z.string().optional(),
      }),
    )
    .max(5000),
  expenses: z
    .array(
      z.object({
        id: z.string().optional(),
        categoryId: z.string(),
        particular: z.string(),
        amount: z.number(),
        expenseDate: z.string(),
        description: z.string().nullable().optional(),
        notes: z.string().nullable().optional(),
        /** Optional: files from before money sources have none (= cash in hand) */
        sourceType: z.string().nullable().optional(),
        bankName: z.string().max(40).nullable().optional(),
        createdAt: z.string().optional(),
      }),
    )
    .max(500000),
  /** "Cash in hand" additions. Optional: files exported before this feature have none. */
  cash: z
    .array(
      z.object({
        title: z.string(),
        amount: z.number(),
        startDate: z.string(),
        endDate: z.string(),
        note: z.string().nullable().optional(),
        sourceType: z.string().nullable().optional(),
        bankName: z.string().max(40).nullable().optional(),
        /** Links the two halves of a transfer between accounts; the half the money leaves is negative. */
        transferId: z.string().max(64).nullable().optional(),
        createdAt: z.string().optional(),
      }),
    )
    .max(50000)
    .optional(),
  /** Borrowing & lending. Optional: older files have none (and then existing ones are left alone). */
  loans: z
    .array(
      z.object({
        type: z.enum(["BORROWED", "LENT"]),
        person: z.string(),
        amount: z.number(),
        repaid: z.number().optional(),
        loanDate: z.string(),
        dueDate: z.string().nullable().optional(),
        note: z.string().nullable().optional(),
        createdAt: z.string().optional(),
      }),
    )
    .max(50000)
    .optional(),
});
export type Backup = z.infer<typeof backupSchema>;

/* Admin -------------------------------------------------------------- */

export const adminListQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  filter: z
    .enum(["all", "suspended", "locked", "active", "inactive", "subscribed", "general", "business", "limit", "expired", "free", "frequent", "sleeping", "dormant", "new"])
    .optional()
    .default("all"),
  sort: z.enum(["newest", "oldest", "name", "lastLogin", "expenses"]).optional().default("newest"),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
  pageSize: z.coerce.number().int().min(5).max(100).optional().default(20),
});

export const adminUpdateUserSchema = z
  .object({ name: nameSchema.optional(), email: emailSchema.optional() })
  .refine((v) => v.name !== undefined || v.email !== undefined, "Nothing to update");

export const adminSetPasswordSchema = z.object({ newPassword: newPasswordSchema });
export const adminDeleteUserSchema = z.object({ confirmEmail: z.string().trim().toLowerCase().max(254) });
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;

export const adminLoginSchema = z.object({
  username: z.string().min(1, "Enter the username").max(100),
  password: z.string().min(1, "Enter the password").max(200),
});
export type AdminLoginInput = z.infer<typeof adminLoginSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({
  token: z.string().min(20, "This reset link is incomplete.").max(200),
  newPassword: newPasswordSchema,
});

/* Savings ------------------------------------------------------------------ */

const optionalAmount = z
  .union([amountSchema, z.literal(""), z.null()])
  .optional()
  .transform((v) => (typeof v === "number" ? v : null));

export const savingInputSchema = z.object({
  name: z.string().trim().min(1, "Give it a name, e.g. Emergency fund").max(60, "Keep it under 60 characters"),
  icon: z.string().refine((v) => ICON_NAMES.includes(v), "Pick an icon").default("piggy-bank"),
  color: hexColor.default("#008a17"),
  target: optionalAmount,
  targetDate: optionalDateKey,
  monthly: optionalAmount,
  note: optionalText(300),
});
export type SavingInput = z.input<typeof savingInputSchema>;
export type SavingValues = z.output<typeof savingInputSchema>;

/** Putting money into a Savings ("IN", it leaves the account) or taking it out ("OUT", back into the account). */
export const savingMoveSchema = z.object({
  direction: z.enum(["IN", "OUT"]),
  amount: amountSchema,
  date: dateKeySchema,
  sourceType: sourceTypeSchema.optional().default("CASH"),
  bankName: bankNameSchema,
  note: optionalText(300),
});
export type SavingMoveInput = z.input<typeof savingMoveSchema>;

/* EMIs & monthly bills ------------------------------------------------------ */

export const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Pick a month");

export const emiInputSchema = z
  .object({
    kind: z.enum(["EMI", "BILL"]).default("EMI"),
    name: z.string().trim().min(1, "Give it a name, e.g. Bike loan").max(60, "Keep it under 60 characters"),
    amount: amountSchema,
    startMonth: monthKeySchema,
    /** Last instalment; required for EMIs, ignored for bills */
    endMonth: z.union([monthKeySchema, z.literal(""), z.null()]).optional().transform((v) => (v ? v : null)),
    dueDay: z.coerce.number({ invalid_type_error: "Pick a day" }).int().min(1, "Pick a day from 1 to 31").max(31, "Pick a day from 1 to 31"),
    remindDays: z.coerce.number().int().min(0, "0 to 15 days").max(15, "0 to 15 days").default(5),
    categoryId: z.union([z.string().min(1), z.literal(""), z.null()]).optional().transform((v) => (v ? v : null)),
    sourceType: sourceTypeSchema.optional().default("CASH"),
    bankName: bankNameSchema,
    note: optionalText(500),
    closed: z.boolean().optional().default(false),
  })
  .refine((v) => v.kind === "BILL" || !!v.endMonth, { message: "How many months are left?", path: ["endMonth"] })
  .refine((v) => v.kind === "BILL" || !v.endMonth || v.endMonth >= v.startMonth, { message: "The last month can't be before the first", path: ["endMonth"] });
export type EmiInput = z.input<typeof emiInputSchema>;
export type EmiValues = z.output<typeof emiInputSchema>;

/**
 * Marking an instalment paid. With `record`, an expense is added for it
 * (amount, ledger, account); otherwise it is only ticked off. Encrypted
 * accounts add the expense themselves and send its id as `expenseId`.
 */
export const emiPaySchema = z.object({
  month: monthKeySchema,
  paidOn: dateKeySchema,
  record: z.boolean().default(true),
  amount: amountSchema.optional(),
  categoryId: z.string().min(1).optional().nullable(),
  sourceType: sourceTypeSchema.optional().default("CASH"),
  bankName: bankNameSchema,
  expenseId: z.string().min(1).max(64).optional().nullable(),
});
export type EmiPayInput = z.input<typeof emiPaySchema>;

/* Credit Book --------------------------------------------------- */

const optionalPhoneSchema = z
  .string()
  .trim()
  .max(20, "That number is too long")
  .regex(/^[+\d][\d\s-]*$/, "Use digits only, e.g. 98470 12345")
  .optional()
  .nullable()
  .or(z.literal(""))
  .transform((v) => (v ? v : null));

export const partyInputSchema = z.object({
  book: z.enum(["IN", "OUT"]),
  name: z.string().trim().min(1, "Enter a name").max(60, "Keep it under 60 characters"),
  phone: optionalPhoneSchema,
  note: optionalText(300),
});

const optionalEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email is too long")
  .email("Enter a valid email address")
  .optional()
  .nullable()
  .or(z.literal(""))
  .transform((v) => (v ? v : null));

/** Company details as saved earlier: address, phone and email may be missing. Used when reading. */
export const storedBusinessProfileSchema = z.object({
  name: z.string().trim().min(1, "Enter your shop or company name").max(80, "Keep it under 80 characters"),
  biller: z
    .string()
    .trim()
    .max(60, "Keep it under 60 characters")
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  address: z
    .string()
    .trim()
    .max(200, "Keep it under 200 characters")
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  phone: optionalPhoneSchema,
  email: optionalEmailSchema,
  /** Tax invoices. Left out (undefined) when saving from the Credit Book: the saved value is kept. */
  gstin: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => !v || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v), "That GSTIN doesn't look right (15 characters, e.g. 32ABCDE1234F1Z5)")
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
  /** GST state code, e.g. "32" */
  state: z
    .string()
    .trim()
    .refine((v) => !v || /^\d{2}$/.test(v), "Pick a state")
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
  /** A small PNG or JPEG as a data: URL */
  logo: z
    .string()
    .max(400_000, "That logo is too large. Use an image under 250 KB.")
    .refine((v) => !v || /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v), "Use a PNG or JPEG image")
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
  /** The signature printed above "Authorized Signatory": a small PNG or JPEG as a data: URL */
  signature: z
    .string()
    .max(400_000, "That signature image is too large. Use an image under 250 KB.")
    .refine((v) => !v || /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v), "Use a PNG or JPEG image for the signature")
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
  /** Tax invoices and bills: fields added to the company details (the same rules as src/lib/tax-invoice.ts extraFieldSchema). */
  fields: z
    .array(
      z.object({
        label: z.string().trim().min(1, "Enter the field name").max(40, "Keep the field name under 40 characters"),
        value: z.string().trim().min(1, "Enter the field value").max(200, "Keep the field value under 200 characters"),
      }),
    )
    .max(10, "At most 10 added fields")
    .nullable()
    .optional(),
});

/** Credit Book company details: shown on the page, in reminders and on invoices. Address and phone are required. */
export const businessProfileSchema = storedBusinessProfileSchema.extend({
  address: z.string({ required_error: "Enter your address" }).trim().min(1, "Enter your address").max(200, "Keep it under 200 characters"),
  phone: z
    .string({ required_error: "Enter a phone number" })
    .trim()
    .min(1, "Enter a phone number")
    .max(20, "That number is too long")
    .regex(/^[+\d][\d\s-]*$/, "Use digits only, e.g. 98470 12345"),
});
export type BusinessProfileInput = z.input<typeof businessProfileSchema>;
export type PartyInput = z.input<typeof partyInputSchema>;

/**
 * One line in a person's account. A PAYMENT can also go into an account
 * (`addTo`): "To collect" adds it as money received, "To pay" records it as an
 * expense in `categoryId`. Encrypted accounts make that row themselves and
 * send its id (cashEntryId / expenseId).
 */
export const partyEntryInputSchema = z.object({
  kind: z.enum(["CREDIT", "PAYMENT"]),
  amount: amountSchema,
  date: dateKeySchema,
  note: optionalText(300),
  addTo: z.object({ sourceType: sourceTypeSchema, bankName: bankNameSchema, categoryId: z.string().min(1).optional().nullable() }).optional().nullable(),
  cashEntryId: z.string().min(1).max(64).optional().nullable(),
  expenseId: z.string().min(1).max(64).optional().nullable(),
});
export type PartyEntryInput = z.input<typeof partyEntryInputSchema>;
