import { firstName } from "./announcement";

/** "Good morning, Safvan": the dashboard's welcome line (web and app). */
export function greeting(name: string, now: Date = new Date()): string {
  const h = now.getHours();
  const part = h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const first = firstName(name);
  return first === "there" ? part : `${part}, ${first}`;
}
