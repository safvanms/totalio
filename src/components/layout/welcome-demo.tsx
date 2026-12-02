"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { useUser } from "@/components/auth/user-context";

/** Accounts younger than this see the prompt once (on their first visit). */
const NEW_FOR_MS = 3 * 86_400_000;
const seenKey = (id: string) => `totalio-demo-prompt:${id}`;

/** Query string that makes Settings highlight the "Try the demo" box. */
export const DEMO_HIGHLIGHT_URL = "/settings?highlight=demo#demo";

/**
 * A one-time "Take a demo" invitation for people who just signed up. It's
 * remembered per account on this device, and never shown in the demo itself
 * or when the admin opens an account.
 */
export function WelcomeDemoPrompt() {
  const user = useUser();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (user.isDemo || user.viaAdmin || !user.createdAt) return;
    if (Date.now() - Date.parse(user.createdAt) > NEW_FOR_MS) return;
    let seen = false;
    try {
      seen = localStorage.getItem(seenKey(user.id)) === "1";
    } catch {
      /* storage blocked: show it, but only for this visit */
    }
    if (seen) return;
    const t = window.setTimeout(() => setOpen(true), 700);
    return () => window.clearTimeout(t);
  }, [user]);

  const close = () => {
    try {
      localStorage.setItem(seenKey(user.id), "1");
    } catch {
      /* ignore */
    }
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent size="sm">
        <DialogHeader className="items-center text-center sm:items-center sm:text-center">
          <span className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-violet-600 text-white shadow-glow">
            <Sparkles className="h-7 w-7" />
          </span>
          <DialogTitle>Welcome to Totalio{user.name ? `, ${user.name.split(" ")[0]}` : ""}!</DialogTitle>
          <DialogDescription className="text-balance">
            Want to see how everything works first? Take a quick demo with sample data. Your own account stays empty and untouched.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="sm:justify-center">
          <Button variant="ghost" onClick={close}>
            Maybe later
          </Button>
          <Button
            onClick={() => {
              close();
              router.push(DEMO_HIGHLIGHT_URL);
            }}
          >
            <FlaskConical /> Take a demo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
