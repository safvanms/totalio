import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** Same as the website's cn(): later classes win (tailwind-merge). */
const twMerge = extendTailwindMerge({});
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export { pluralize, percent, formatPercent } from "@/lib/utils";
