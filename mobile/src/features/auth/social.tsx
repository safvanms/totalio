import * as React from "react";
import { Platform, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import * as AppleAuthentication from "expo-apple-authentication";
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from "@react-native-google-signin/google-signin";
import { api, ApiRequestError, errorMessage } from "~/lib/api";
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from "~/lib/config";
import { Button, Text } from "~/components/ui";
import { useAuth } from "~/stores/auth-store";
import { useTheme } from "~/lib/theme";

export type SocialProvider = "google" | "apple";

export function GoogleMark({ size = 18 }: { size?: number }) {
  return (
    <Svg viewBox="0 0 48 48" width={size} height={size}>
      <Path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <Path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <Path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <Path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </Svg>
  );
}

export function AppleMark({ size = 18, color = "currentColor" }: { size?: number; color?: string }) {
  return (
    <Svg viewBox="0 0 24 24" width={size} height={size} fill={color}>
      <Path d="M16.37 12.6c-.02-2.36 1.93-3.5 2.02-3.55-1.1-1.61-2.82-1.83-3.43-1.85-1.46-.15-2.85.86-3.59.86-.74 0-1.88-.84-3.09-.82-1.59.02-3.06.93-3.88 2.35-1.65 2.87-.42 7.12 1.19 9.45.79 1.14 1.73 2.42 2.96 2.37 1.19-.05 1.64-.77 3.07-.77 1.43 0 1.84.77 3.09.75 1.28-.02 2.09-1.16 2.87-2.3.9-1.32 1.27-2.6 1.29-2.67-.03-.01-2.48-.95-2.5-3.77zM14.02 5.67c.65-.79 1.09-1.89.97-2.98-.94.04-2.08.63-2.75 1.41-.6.7-1.13 1.82-.99 2.89 1.05.08 2.12-.53 2.77-1.32z" />
    </Svg>
  );
}

/** Thrown when the person closes the Google / Apple sheet: not an error to show. */
export class SignInCancelled extends Error {}

/**
 * Google sign-in is set up for this build: the web client ID, and on iOS also the app's own
 * iOS client ID (Google's iOS SDK can't sign in without it). Otherwise the button isn't shown.
 */
export const GOOGLE_READY = !!GOOGLE_WEB_CLIENT_ID && (Platform.OS !== "ios" || !!GOOGLE_IOS_CLIENT_ID);

let googleReady = false;
function configureGoogle() {
  if (googleReady) return;
  GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID || undefined, scopes: ["email", "profile"] });
  googleReady = true;
}

/** Runs the native sheet and returns the ID token (+ the name Apple shares only the first time). */
async function nativeIdToken(provider: SocialProvider, nonce: string): Promise<{ idToken: string; name?: string }> {
  if (provider === "apple") {
    try {
      const r = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce,
      });
      if (!r.identityToken) throw new Error("Apple didn't return a sign-in token.");
      const name = [r.fullName?.givenName, r.fullName?.familyName].filter(Boolean).join(" ") || undefined;
      return { idToken: r.identityToken, name };
    } catch (e) {
      if ((e as { code?: string }).code === "ERR_REQUEST_CANCELED") throw new SignInCancelled();
      throw e;
    }
  }
  configureGoogle();
  try {
    if (Platform.OS === "android") await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // A fresh account choice every time (so "use another account" works after signing out).
    await GoogleSignin.signOut().catch(() => {});
    const r = await GoogleSignin.signIn();
    if (!isSuccessResponse(r)) throw new SignInCancelled();
    if (!r.data.idToken) throw new Error("Google didn't return a sign-in token.");
    return { idToken: r.data.idToken, name: r.data.user.name ?? undefined };
  } catch (e) {
    if (e instanceof SignInCancelled) throw e;
    if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS)) throw new SignInCancelled();
    throw e;
  }
}

/**
 * Google / Apple sign-in through the website's API: one-time state + nonce, the
 * native sheet, then the server verifies the ID token. "signin" returns a
 * session token; "link" connects the provider to the signed-in account.
 */
export async function nativeOAuth(provider: SocialProvider, mode: "signin" | "link" = "signin") {
  const { state, nonce } = await api<{ state: string; nonce: string }>(`/api/auth/oauth/${provider}/native`);
  const { idToken, name } = await nativeIdToken(provider, nonce);
  return api<{ ok?: true; token?: string; linked?: SocialProvider; methods?: unknown }>(`/api/auth/oauth/${provider}/native`, {
    method: "POST",
    json: { state, idToken, name, mode },
    quiet401: mode === "signin",
  });
}

export async function appleAvailable() {
  return Platform.OS === "ios" && (await AppleAuthentication.isAvailableAsync().catch(() => false));
}

/** "Continue with Google / Apple", as on the website's sign-in and sign-up pages. */
export function SocialButtons({ providers, onError, disabled }: { providers: SocialProvider[]; onError: (message: string | null) => void; disabled?: boolean }) {
  const [going, setGoing] = React.useState<SocialProvider | null>(null);
  const [apple, setApple] = React.useState(false);
  const signInWithToken = useAuth((s) => s.signInWithToken);
  React.useEffect(() => {
    void appleAvailable().then(setApple);
  }, []);
  const shown = providers.filter((p) => (p === "apple" ? apple : GOOGLE_READY));
  if (!shown.length) return null;

  const go = async (p: SocialProvider) => {
    setGoing(p);
    onError(null);
    try {
      const r = await nativeOAuth(p);
      if (!r.token) throw new Error("We couldn't complete the sign-in. Please try again.");
      await signInWithToken(r.token);
    } catch (e) {
      if (!(e instanceof SignInCancelled)) onError(e instanceof ApiRequestError || e instanceof Error ? errorMessage(e) : "We couldn't complete the sign-in. Please try again.");
    } finally {
      setGoing(null);
    }
  };

  return (
    <View className="mt-6 gap-3">
      <View className="flex-row items-center gap-3 pb-1">
        <View className="h-px flex-1 bg-border" />
        <Text className="text-sm text-muted-foreground">or</Text>
        <View className="h-px flex-1 bg-border" />
      </View>
      {shown.includes("google") && (
        <Button variant="outline" size="lg" className="h-[52px] w-full rounded-xl" loading={going === "google"} disabled={disabled || !!going} onPress={() => go("google")}>
          {going !== "google" && <GoogleMark />}
          <Text className="text-base font-semibold text-foreground">Continue with Google</Text>
        </Button>
      )}
      {shown.includes("apple") && (
        <Button size="lg" className="h-[52px] w-full rounded-xl bg-black dark:bg-white" loading={going === "apple"} disabled={disabled || !!going} onPress={() => go("apple")}>
          {going !== "apple" && <AppleMarkThemed />}
          <Text className="text-base font-semibold text-white dark:text-black">Continue with Apple</Text>
        </Button>
      )}
    </View>
  );
}

function AppleMarkThemed() {
  const { dark } = useTheme();
  return <AppleMark color={dark ? "#000" : "#fff"} />;
}
