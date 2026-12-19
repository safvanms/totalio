/** "Md" from "md safvan k": the first name, capitalised when typed in lowercase. */
export function greetingName(name: string): string {
  const w = name.trim().split(/\s+/)[0] ?? "";
  return w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1) : w;
}

/** "Good morning, Safvan": the dashboard's welcome line (web and app). */
export function greeting(name: string, now: Date = new Date()): string {
  const h = now.getHours();
  const part = h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const who = greetingName(name);
  return who ? `${part}, ${who}` : part;
}
