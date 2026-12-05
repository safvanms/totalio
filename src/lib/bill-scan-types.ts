/** What reading a bill returns: the fields of an expense, each null when the bill didn't show it. */
export interface BillScanResult {
  isBill: boolean;
  merchant: string | null;
  /** A short expense name, e.g. "Groceries at Reliance Fresh" */
  title: string;
  total: number | null;
  /** ISO code, e.g. "INR" */
  currency: string | null;
  /** YYYY-MM-DD */
  date: string | null;
  billNumber: string | null;
  /** One of the category names the browser sent, exactly; null otherwise */
  category: string | null;
  /** Generic kind of spending, e.g. "Groceries" (used to match a category on the device) */
  categoryHint: string;
  items: { name: string; amount: number | null }[];
  confidence: "high" | "medium" | "low";
  /** A short note for the user when something was unreadable */
  problem: string | null;
}
