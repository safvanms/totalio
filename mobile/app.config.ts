import type { ExpoConfig, ConfigContext } from "expo/config";

/*
 * Totalio for iOS and Android. Talks to the same API (and so the same database)
 * as the website: EXPO_PUBLIC_API_URL, https://www.totalio.in by default.
 *
 * Build-time settings (EAS secrets or .env):
 *   EXPO_PUBLIC_API_URL                   API origin (local dev: http://<your-LAN-IP>:3000)
 *   EAS_PROJECT_ID                        Expo project id (push notifications, updates)
 *   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID      = the website's GOOGLE_CLIENT_ID
 *   EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID      iOS OAuth client (Google Cloud Console)
 *   GOOGLE_IOS_URL_SCHEME                 its "reversed client ID" (com.googleusercontent.apps.…)
 *   EXPO_PUBLIC_PAYMENTS                  "off" (default: no payments in the app, pay on the website) or "on"
 *   EXPO_PUBLIC_IOS_PAYMENTS              with payments on: "razorpay" (default) or "web" (open the website to pay, see README)
 */
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://www.totalio.in";
// Expo project "totalio" (organization totalio). Not a secret; override with EAS_PROJECT_ID.
const projectId = process.env.EAS_PROJECT_ID || "c01f32d4-bb89-48c2-8b9a-491b064604ba";
const BUNDLE_ID = "in.totalio.app";
const host = new URL(API_URL).host;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "Totalio",
  slug: "totalio",
  owner: "totalio",
  scheme: "totalio",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  backgroundColor: "#f8f9fc",
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: "1",
    supportsTablet: true,
    usesAppleSignIn: true,
    associatedDomains: [`applinks:${host}`, `webcredentials:${host}`],
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      NSCameraUsageDescription: "Totalio uses the camera to photograph bills so it can fill in the expense for you.",
      NSPhotoLibraryUsageDescription: "Totalio reads photos of bills you choose, to fill in the expense for you.",
      NSMicrophoneUsageDescription: "Totalio listens when you add expenses by voice.",
      NSSpeechRecognitionUsageDescription: "Totalio turns what you say into expense entries.",
      NSFaceIDUsageDescription: "Totalio uses Face ID to keep your money data locked.",
      ITSAppUsesNonExemptEncryption: false,
      // The app sets the status bar itself (dark text in light mode, light text in dark mode, via expo-status-bar),
      // which on iOS only works when it isn't left to each view controller. Without this the time and battery stayed white.
      UIViewControllerBasedStatusBarAppearance: false,
    },
    privacyManifests: {
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults", NSPrivacyAccessedAPITypeReasons: ["CA92.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp", NSPrivacyAccessedAPITypeReasons: ["C617.1"] },
      ],
    },
  },
  android: {
    package: BUNDLE_ID,
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: "#4F46E5",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    allowBackup: false,
    permissions: ["android.permission.CAMERA", "android.permission.RECORD_AUDIO", "android.permission.USE_BIOMETRIC", "android.permission.POST_NOTIFICATIONS"],
    blockedPermissions: ["android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE", "android.permission.SYSTEM_ALERT_WINDOW"],
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: [
          { scheme: "https", host, pathPrefix: "/reset-password" },
          { scheme: "https", host, pathPrefix: "/verify-email" },
        ],
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  },
  plugins: [
    "expo-router",
    ["expo-splash-screen", { image: "./assets/splash-icon.png", imageWidth: 120, backgroundColor: "#f8f9fc", dark: { backgroundColor: "#0b0d14" } }],
    "expo-font",
    ["expo-secure-store", { configureAndroidBackup: true, faceIDPermission: "Totalio uses Face ID to keep your money data locked." }],
    ["expo-local-authentication", { faceIDPermission: "Totalio uses Face ID to keep your money data locked." }],
    ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#4F46E5", defaultChannel: "account-tone", sounds: ["./assets/sounds/daily_reminder.wav"] }],
    "expo-background-task",
    ["expo-image-picker", { cameraPermission: "Totalio uses the camera to photograph bills so it can fill in the expense for you.", photosPermission: "Totalio reads photos of bills you choose, to fill in the expense for you.", microphonePermission: false }],
    "expo-apple-authentication",
    "expo-sqlite",
    "expo-web-browser",
    "expo-sharing",
    "@react-native-community/datetimepicker",
    ["expo-speech-recognition", { microphonePermission: "Totalio listens when you add expenses by voice.", speechRecognitionPermission: "Totalio turns what you say into expense entries.", androidSpeechServicePackages: ["com.google.android.googlequicksearchbox"] }],
    ...(process.env.GOOGLE_IOS_URL_SCHEME ? [["@react-native-google-signin/google-signin", { iosUrlScheme: process.env.GOOGLE_IOS_URL_SCHEME }] as [string, object]] : []),
    "expo-updates",
    // Home-screen widgets (src/widgets): names match createWidget in src/widgets/index.ts.
    // iOS: a widget extension (${BUNDLE_ID}.ExpoWidgetsTarget) sharing the App Group group.${BUNDLE_ID}.
    [
      "expo-widgets",
      {
        enableAndroid: true,
        widgets: [
          {
            name: "TotalioBalance",
            displayName: "Total balance",
            description: "Money in hand for this period.",
            ios: { supportedFamilies: ["systemSmall", "systemMedium"] },
            android: { minWidth: 110, minHeight: 110, targetCellWidth: 2, targetCellHeight: 2, resizeMode: "both" },
          },
          {
            name: "TotalioSavings",
            displayName: "Total savings",
            description: "Everything in your Savings, and this month's goal.",
            ios: { supportedFamilies: ["systemSmall", "systemMedium"] },
            android: { minWidth: 110, minHeight: 110, targetCellWidth: 2, targetCellHeight: 2, resizeMode: "both" },
          },
          {
            name: "TotalioBudget",
            displayName: "Budget",
            description: "What's left of this month's budget.",
            ios: { supportedFamilies: ["systemSmall", "systemMedium"] },
            android: { minWidth: 110, minHeight: 110, targetCellWidth: 2, targetCellHeight: 2, resizeMode: "both" },
          },
        ],
      },
    ],
  ],
  experiments: { typedRoutes: false },
  runtimeVersion: { policy: "appVersion" },
  updates: projectId ? { url: `https://u.expo.dev/${projectId}`, checkAutomatically: "ON_LOAD", fallbackToCacheTimeout: 0 } : undefined,
  extra: {
    apiUrl: API_URL,
    eas: projectId ? { projectId } : undefined,
    router: {},
  },
});
