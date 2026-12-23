import type { ExportTable } from "./export";

/**
 * Report tables read left to right with the money last: every money column
 * (Amount, Total…) moves to the end, keeping its order, so the totals row
 * lines up at the right edge. Shared by the website and the app.
 */
export function amountLast(tables: ExportTable[]): ExportTable[] {
  return tables.map((t) => ({ ...t, columns: [...t.columns.filter((c) => !c.money), ...t.columns.filter((c) => c.money)] }));
}
