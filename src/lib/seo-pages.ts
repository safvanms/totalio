/**
 * Public topic pages written for search: each one targets a phrase people
 * type into Google ("money management app", "expense tracker"…) and explains,
 * honestly, how Totalio does that job. Plain strings only: the page renders them.
 */

export type SeoSection = { h: string; p?: string[]; list?: string[] };
export type SeoPage = {
  path: string;
  /** Short name for links and the header badge. */
  name: string;
  /** <title>, the search-result headline. */
  title: string;
  description: string;
  h1: string;
  intro: string[];
  sections: SeoSection[];
  faq: { q: string; a: string }[];
};

const moneyManagement: SeoPage = {
  path: "/money-management-app",
  name: "Money management app",
  title: "Money Management App · Track Money Online | Totalio",
  description:
    "Totalio is a simple online money management and money tracking app. Track income, expenses, cash in hand and every bank account, borrowing and lending, with charts and reports. Works on any phone or computer.",
  h1: "A simple money management app",
  intro: [
    "Good money management starts with one question: where did my money go? Totalio answers it. Add what you earn, log what you spend, and Totalio keeps a running total of what's left in cash and in each of your bank accounts, so you always know where you stand.",
    "It works online in your browser on any phone, tablet or computer, and you can add it to your home screen to use it like an app. No spreadsheets, no complicated accounting.",
  ],
  sections: [
    {
      h: "What is money management?",
      p: [
        "Money management means knowing what comes in, what goes out, and planning what's left. In practice that comes down to three habits: tracking your money every day, looking at where it goes every month, and deciding what to change.",
        "A money management app makes those habits easy. Instead of remembering every payment or keeping notes, you record each expense in a few seconds and the app does the adding, sorting and charting for you.",
      ],
    },
    {
      h: "How Totalio helps you manage money",
      list: [
        "Money tracking in one place: income, expenses, cash and every bank account (SBI, HDFC, ICICI and others) side by side.",
        "Know what's left: add your salary or income for the month and see how much you can still spend, day by day.",
        "Add expenses fast: snap a photo of a bill, upload a bank statement, or type an expense as it happens.",
        "Categories and ledgers: group spending into food, travel, rent, shopping or your own categories.",
        "Charts and reports: see your top categories, monthly totals and spending trends at a glance.",
        "Borrowing and lending: remember who owes you money and whom you owe, with due dates.",
        "Export any time: download your data as CSV, Excel, JSON or a PDF report.",
      ],
    },
    {
      h: "Money tracking that takes seconds",
      p: [
        "The hardest part of money tracking is keeping it up. Totalio is built so that adding an expense is quicker than forgetting it. Take a picture of a bill and Totalio reads the amount, date and shop for you. On the General and Business plans you can also upload a PDF, Excel or CSV statement from your bank and add a whole month of expenses at once.",
        "No bank login and no SMS permission: you upload a statement you downloaded yourself. On the website, bills and statements are read on your own device and never uploaded, and statement files are never stored.",
      ],
    },
    {
      h: "Simple tips for better money management",
      list: [
        "Record every expense, even small ones. Tea, snacks and auto fares add up quickly.",
        "Keep cash and bank money separate so you know exactly what's in your wallet.",
        "Check your top three spending categories at the end of each month.",
        "Set aside savings first, at the start of the month, and spend from what's left.",
        "Write down money you lend or borrow straight away, with a date to settle it.",
      ],
    },
    {
      h: "Personal and business money, kept apart",
      p: [
        "Totalio works for your own household money and for a shop or small business. Totalio Business adds ledgers and groups for business income and expenses, and keeps that business data end-to-end encrypted, so only you can read it. Not even Totalio can.",
      ],
    },
  ],
  faq: [
    {
      q: "What is the best money management app?",
      a: "The best app is one you will actually use every day. Totalio tracks cash and each bank account separately, reads bills and bank statements on your device, shows amounts in your own currency, and works in any browser without a heavy download.",
    },
    {
      q: "Can I manage my money online with Totalio?",
      a: "Yes. Totalio is an online money management app that runs in your browser on any phone, tablet or computer. Sign in from any device and your data is there.",
    },
    {
      q: "Is Totalio a money tracking app or a budgeting app?",
      a: "Both. Totalio tracks every penny you earn and spend, and shows how much of your monthly income is left so you can plan and stay within your budget.",
    },
    {
      q: "Is my money data safe?",
      a: "Your entries are visible only to you when you're signed in, and bills and statements are read on your device, never uploaded. On Totalio Business your data is end-to-end encrypted.",
    },
  ],
};

const expenseTracker: SeoPage = {
  path: "/expense-tracker",
  name: "Expense tracker",
  title: "Daily Expense Tracker Online · Track Expenses Free | Totalio",
  description:
    "Track daily expenses online with Totalio, an easy expense tracker. Add expenses from bills or bank statements, keep cash and bank balances apart, and see where your money goes with charts.",
  h1: "Daily expense tracker that does the adding for you",
  intro: [
    "Totalio is an online expense tracker for anyone who wants to know exactly where their money goes. Log daily expenses in seconds, sort them into categories, and watch your cash and bank balances update automatically.",
    "Snap a bill, upload a bank statement or type an amount. Totalio totals everything, so at the end of the month you see the full picture instead of guessing.",
  ],
  sections: [
    {
      h: "Why track your daily expenses?",
      p: [
        "Most people underestimate how much they spend by a large margin, because small payments are easy to forget. An expense tracker shows the real numbers: how much goes on food delivery, fuel, shopping or subscriptions each month.",
        "Once you can see it, it's easy to cut back where it matters and save more without feeling it.",
      ],
    },
    {
      h: "Three quick ways to add expenses",
      list: [
        "Photo of a bill: Totalio reads the amount, date and shop, as one total or item by item.",
        "Bank statement upload: add months of expenses at once from a PDF, Excel or CSV statement (General and Business plans).",
        "Type it in: add an expense in a few taps, right when it happens.",
      ],
      p: ["Bills and statements are read on your device and never uploaded."],
    },
    {
      h: "Features of the Totalio expense tracker",
      list: [
        "Cash and bank balances: pick where each expense was paid from and see what's left in each.",
        "Categories: food, travel, bills, shopping, or create your own with icons and colours.",
        "Custom totals: combine categories with simple formulas, like Train + Bus + Flight = Travel.",
        "Charts and reports: top categories, monthly totals and trends over time.",
        "Income tracking: add your salary and other income to see what's left to spend.",
        "Export: download as CSV, Excel, JSON or a PDF report whenever you need it.",
      ],
    },
    {
      h: "Works on your phone, no app store needed",
      p: [
        "Totalio runs in the browser on Android, iPhone, Windows and Mac. Add it to your home screen and it opens like a normal app. Your expenses stay in sync across all your devices.",
      ],
    },
  ],
  faq: [
    {
      q: "How do I track my daily expenses?",
      a: "Create a free Totalio account, add your income for the month, then add each expense as it happens by snapping the bill, uploading a statement or typing the amount. Totalio totals everything and shows where your money went.",
    },
    {
      q: "Can I track expenses from my bank statement?",
      a: "Yes. On the General and Business plans you can upload a PDF, Excel or CSV statement from your bank and add months of expenses in one go. The statement is read on your device and never uploaded.",
    },
    {
      q: "Can I track cash expenses separately from bank payments?",
      a: "Yes. Totalio keeps cash in hand and each bank account apart, and you choose where every expense was paid from.",
    },
    {
      q: "Can I download my expenses to Excel?",
      a: "Yes. Export everything as CSV, Excel, JSON or a PDF report at any time.",
    },
  ],
};

const businessExpenseTracker: SeoPage = {
  path: "/business-expense-tracker",
  name: "Business expense tracker",
  title: "Business Expense Tracker & Money Management for Small Business | Totalio",
  description:
    "Totalio Business is a simple business expense tracker and money management app for shops, freelancers and small businesses. Track business income and expenses, cash and bank balances, with ledgers, reports and end-to-end encryption.",
  h1: "Business expense tracker for shops and small businesses",
  intro: [
    "Running a shop, a small business or freelancing means money moves every day: stock purchases, rent, salaries, sales in cash and through the bank. Totalio Business keeps track of all of it without the complexity of full accounting software.",
    "Organise your money into ledgers, see business income and expenses side by side, and know your cash and bank balances at any moment. Your business data is end-to-end encrypted, so only you can read it.",
  ],
  sections: [
    {
      h: "Built for small business money management",
      list: [
        "Ledgers and groups: keep separate books for stock, staff, rent, utilities or each branch.",
        "Business income and expenses: record every sale and every payment in one place.",
        "Cash and bank balances: see what's in the cash drawer and in each bank account.",
        "Credit given and taken: track money customers owe you and what you owe suppliers, with due dates.",
        "Reports and charts: monthly totals, top expense heads and trends.",
        "Export: CSV, Excel, JSON or PDF reports for your accountant.",
      ],
    },
    {
      h: "End-to-end encrypted business data",
      p: [
        "Business numbers are sensitive. On Totalio Business your entries are encrypted on your own device before they are saved, with a key only you hold. The server stores only scrambled data, so not even Totalio can read your business records.",
      ],
    },
    {
      h: "Add expenses from bills and bank statements",
      p: [
        "Snap a supplier bill and Totalio reads the amount, date and shop. Upload a PDF, Excel or CSV bank statement to add a whole month of business expenses at once. Everything is read on your device and never uploaded.",
      ],
    },
    {
      h: "Who uses Totalio Business?",
      list: [
        "Retail shops and kirana stores",
        "Freelancers and consultants",
        "Small service businesses and agencies",
        "Home businesses and entrepreneurs",
      ],
    },
  ],
  faq: [
    {
      q: "Is Totalio accounting software?",
      a: "Totalio is a simpler business expense tracker and money manager, not full double-entry accounting. It's ideal for owners who want to see income, expenses and balances clearly, and export reports for their accountant.",
    },
    {
      q: "Is my business data private?",
      a: "Yes. Totalio Business is end-to-end encrypted: your data is encrypted on your device with a key only you hold, so Totalio cannot read it.",
    },
    {
      q: "Can I keep personal and business money separate?",
      a: "Yes. Use ledgers and groups to keep business books apart, and track cash and each bank account separately.",
    },
  ],
};

export const SEO_PAGES = [moneyManagement, expenseTracker, businessExpenseTracker] as const;

export function seoPage(path: string): SeoPage {
  const page = SEO_PAGES.find((p) => p.path === path);
  if (!page) throw new Error(`No SEO page for ${path}`);
  return page;
}
