import * as React from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { BookOpen, ChevronRight, FlaskConical, LogOut, Moon, Settings, Sun, SunMoon, type LucideIcon } from "lucide-react-native";
import { useQuery } from "@tanstack/react-query";
import { cn } from "~/lib/utils";
import { api, errorMessage } from "~/lib/api";
import { API_URL } from "~/lib/config";
import { initials, useAuth, useUser } from "~/stores/auth-store";
import { useTerms } from "~/hooks/use-terms";
import { setThemePreference, useThemePreference } from "~/lib/theme-preference";
import { Badge, Icon, Separator, Segmented, Text, toast } from "~/components/ui";
import { useOutbox } from "~/lib/outbox";
import { confirm } from "~/components/ui/confirm";

function Item({ icon, label, onPress, className, textClassName, loading }: { icon: LucideIcon; label: string; onPress: () => void; className?: string; textClassName?: string; loading?: boolean }) {
  return (
    <Pressable accessibilityRole="menuitem" accessibilityState={{ busy: !!loading, disabled: !!loading }} disabled={loading} onPress={onPress} className={cn("h-11 flex-row items-center gap-3 rounded-lg px-2 active:bg-accent", className)}>
      {loading ? <ActivityIndicator size="small" /> : <Icon as={icon} size={18} className={cn("text-muted-foreground", textClassName)} />}
      <Text className={cn("flex-1 text-[15px]", textClassName)}>{label}</Text>
    </Pressable>
  );
}

/**
 * The account menu (avatar, top right): profile, Settings, user guide, theme and sign out.
 * Budgets, EMIs, Savings, Credit Book and the builder live on the More page, so they aren't repeated here.
 */
export function UserMenu() {
  const user = useUser();
  const t = useTerms();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const signOut = useAuth((s) => s.signOut);
  const exitDemo = useAuth((s) => s.exitDemo);
  const theme = useThemePreference();
  const { data: guide } = useQuery({ queryKey: ["user-guide"], queryFn: () => api<{ url: string } | null>("/api/user-guide/info"), staleTime: 3_600_000 });

  const anchorRef = React.useRef<React.ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = React.useState({ top: 0, right: 16 });
  const { width: screenW, height: screenH } = useWindowDimensions();
  const openMenu = () => {
    // Drop down from just under the avatar, right edges aligned, like the website's dropdown.
    anchorRef.current?.measureInWindow((x, y, w, h) => {
      setAnchor({ top: y + h + 6, right: Math.max(8, screenW - (x + w)) });
      setOpen(true);
    });
  };

  const go = (href: string) => {
    setOpen(false);
    router.push(href as never);
  };

  return (
    <>
      <Pressable
        ref={anchorRef}
        testID="user-menu"
        accessibilityRole="button"
        accessibilityLabel={`Account menu for ${user.name}`}
        onPress={openMenu}
        className="h-10 w-10 items-center justify-center rounded-full border-2 border-background bg-violet-600"
      >
        <Text className="text-[14px] font-semibold text-white">{initials(user.name, user.email)}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {
        if (!busy) setOpen(false);
      }}>
        <Pressable accessibilityLabel="Close menu" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} onPress={() => {
            if (!busy) setOpen(false);
          }}
        />
        <View
          accessibilityRole="menu"
          className="w-72 rounded-2xl border border-border bg-card p-1.5 shadow-lg"
          style={{ position: "absolute", top: anchor.top, right: anchor.right, maxHeight: screenH - anchor.top - 24, elevation: 12 }}
        >
          <ScrollView bounces={false} contentContainerClassName="gap-1">
            <Pressable onPress={() => go("/settings?s=account")} className="flex-row items-center gap-3 rounded-lg p-2 active:bg-accent">
              <View className="h-10 w-10 items-center justify-center rounded-full bg-violet-600">
                <Text className="text-[14px] font-semibold text-white">{initials(user.name, user.email)}</Text>
              </View>
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-[15px] font-medium">{user.name}</Text>
                <Text numberOfLines={1} className="text-xs text-muted-foreground">{user.email}</Text>
                {t.business ? <Badge className="mt-1.5">Totalio Business</Badge> : null}
              </View>
              <Icon as={ChevronRight} size={16} className="text-muted-foreground" />
            </Pressable>
            <Separator />
            <View>
              {user.isDemo && (
                <Item
                  icon={FlaskConical}
                  label="Exit demo"
                  textClassName="text-violet-600 dark:text-violet-400"
                  onPress={async () => {
                    setOpen(false);
                    try {
                      await exitDemo();
                    } catch (e) {
                      toast.error(errorMessage(e));
                    }
                  }}
                />
              )}
              <Item icon={Settings} label="Settings" onPress={() => go("/settings")} />
              {guide?.url ? <Item icon={BookOpen} label="User guide" onPress={() => void WebBrowser.openBrowserAsync(guide.url.startsWith("http") ? guide.url : `${API_URL}${guide.url}`)} /> : null}
            </View>
            <Separator />
            <View className="gap-2 px-2 py-1">
              <Text className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Appearance</Text>
              <Segmented
                value={theme}
                onChange={setThemePreference}
                options={[
                  { value: "system", label: "System", icon: SunMoon },
                  { value: "light", label: "Light", icon: Sun },
                  { value: "dark", label: "Dark", icon: Moon },
                ]}
              />
            </View>
            <Separator />
            {/* The menu stays open with a spinner until signing out is done (then the sign-in screen takes over), rather than vanishing while nothing seems to happen. */}
            <Item
              icon={LogOut}
              label={busy ? "Signing out…" : "Sign out"}
              loading={busy}
              textClassName="text-destructive"
              onPress={async () => {
                const pending = useOutbox.getState().items.length;
                if (pending && !(await confirm({ title: "Sign out?", message: `${pending} change${pending === 1 ? " hasn't" : "s haven't"} synced yet and will be lost.`, confirmLabel: "Sign out", destructive: true }))) return;
                setBusy(true);
                try {
                  await signOut();
                } catch (e) {
                  toast.error(errorMessage(e));
                } finally {
                  setBusy(false);
                  setOpen(false);
                }
              }}
            />
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}
