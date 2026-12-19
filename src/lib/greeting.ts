/** "Safvan" from "md safvan k": the second name when there is one, else the first, capitalised when typed in lowercase. */
export function greetingName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const w = words[1] ?? words[0] ?? "";
  return w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1) : w;
}

/** "Good morning, Safvan": the dashboard's welcome line (web and app). */
export function greeting(name: string, now: Date = new Date()): string {
  const h = now.getHours();
  const part = h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const who = greetingName(name);
  return who ? `${part}, ${who}` : part;
}
