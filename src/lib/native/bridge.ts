/**
 * Thin, defensive bridge to the Capacitor shell (apps/mobile). In a normal
 * browser every function falls back to the web behaviour or does nothing, so
 * importing this never changes the website. The shell injects window.Capacitor
 * when it loads the site; plugins are called through it, so the web bundle
 * carries no native dependencies.
 */
import { pathFromLink } from "./deep-links";

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: Record<string, Record<string, (...a: unknown[]) => unknown> | undefined>;
}
const cap = (): CapacitorGlobal | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;

export const isNativeApp = (): boolean => Boolean(cap()?.isNativePlatform?.());
export const nativePlatform = (): "ios" | "android" | "web" => {
  const p = cap()?.getPlatform?.();
  return p === "ios" || p === "android" ? p : "web";
};

/** Share a link/text: native sheet in the app, Web Share elsewhere, false if neither exists. */
export async function shareLink(opts: { title?: string; text?: string; url: string }): Promise<boolean> {
  const native = cap()?.Plugins?.Share?.share;
  try {
    if (isNativeApp() && native) {
      await native(opts);
      return true;
    }
    if (typeof navigator !== "undefined" && "share" in navigator) {
      await navigator.share(opts);
      return true;
    }
  } catch {
    /* cancelled */
  }
  return false;
}

/** Opens a URL in the system browser (needed for Google sign-in: Google blocks embedded WebViews). */
export async function openInSystemBrowser(url: string): Promise<void> {
  const open = cap()?.Plugins?.Browser?.open;
  if (isNativeApp() && open) await open({ url });
  else if (typeof window !== "undefined") window.open(url, "_blank", "noopener,noreferrer");
}

/** Calls `navigate(path)` when the app is opened from a link or a notification tap. Returns an unsubscribe. */
export function onDeepLink(navigate: (path: string) => void): () => void {
  const App = cap()?.Plugins?.App as { addListener?: (e: string, f: (d: { url: string }) => void) => { remove?: () => void } | Promise<{ remove?: () => void }> } | undefined;
  if (!isNativeApp() || !App?.addListener) return () => {};
  const handle = App.addListener("appUrlOpen", (d) => {
    const path = pathFromLink(d.url);
    if (path) navigate(path);
  });
  return () => void Promise.resolve(handle).then((h) => h?.remove?.());
}

/**
 * Asks for notification permission and returns the device token, or null. Does NOT send the token anywhere:
 * registering it with the server needs migration 0084 and Zalman's approval.
 */
export async function requestPushToken(): Promise<string | null> {
  const P = cap()?.Plugins?.PushNotifications as
    | { requestPermissions?: () => Promise<{ receive: string }>; register?: () => Promise<void>; addListener?: (e: string, f: (d: { value: string }) => void) => unknown }
    | undefined;
  if (!isNativeApp() || !P?.requestPermissions || !P.register || !P.addListener) return null;
  const perm = await P.requestPermissions();
  if (perm.receive !== "granted") return null;
  return new Promise((resolve) => {
    P.addListener!("registration", (d) => resolve(d.value));
    P.addListener!("registrationError", () => resolve(null));
    void P.register!();
  });
}
