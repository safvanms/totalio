import Constants from "expo-constants";
import * as Application from "expo-application";
import { Platform } from "react-native";

/** The same API (and database) as the website. */
export const API_URL: string = ((Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? "https://www.totalio.in").replace(/\/+$/, "");
export const APP_VERSION = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? "1.0.0";
export const BUILD = Application.nativeBuildVersion ?? "0";
/** Sent as X-Totalio-Client: the server then returns session tokens in JSON instead of cookies. */
export const CLIENT_ID = `mobile/${APP_VERSION} (${Platform.OS} ${Platform.Version})`;
export const EAS_PROJECT_ID: string | undefined = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "";
export const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "";
/**
 * Store builds: payments are OFF unless EXPO_PUBLIC_PAYMENTS=on. Off, the app shows no prices, no pay/upgrade
 * buttons and no pricing links (App Store / Play rules); people pay on the website and the plan just unlocks here.
 */
export const PAYMENTS: boolean = process.env.EXPO_PUBLIC_PAYMENTS === "on";
/** With PAYMENTS on, iOS: "razorpay" pays inside the app; "web" opens the website's plan page (see README: App Store rules). */
export const IOS_PAYMENTS: "razorpay" | "web" = process.env.EXPO_PUBLIC_IOS_PAYMENTS === "web" ? "web" : "razorpay";
export const SITE_URL = API_URL;
