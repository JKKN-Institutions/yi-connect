"use client";
import { useEffect, useState } from "react";
import { subscribeToPush, unsubscribeFromPush } from "@/app/actions/push";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function keyBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
const b64 = (buf: ArrayBuffer | null) => (buf ? btoa(String.fromCharCode(...new Uint8Array(buf))) : "");

/** "Put Yi RI on your home screen" + "Turn on alerts". Shown to signed-in RI users only. */
export function AppCard() {
  const [standalone, setStandalone] = useState(true);
  const [ios, setIos] = useState(false);
  const [bip, setBip] = useState<BIP | null>(null);
  const [alerts, setAlerts] = useState<"unknown" | "unsupported" | "off" | "on" | "blocked" | "busy">("unknown");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onBip = (e: Event) => { e.preventDefault(); setBip(e as BIP); };
    window.addEventListener("beforeinstallprompt", onBip);
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || !VAPID) return setAlerts("unsupported");
      if (Notification.permission === "denied") return setAlerts("blocked");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setAlerts(sub ? "on" : "off");
    })();
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  async function turnOn() {
    setAlerts("busy"); setMsg("");
    try {
      if ((await Notification.requestPermission()) !== "granted") { setAlerts("blocked"); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID) }));
      const r = await subscribeToPush({ endpoint: sub.endpoint, p256dh: b64(sub.getKey("p256dh")), auth: b64(sub.getKey("auth")), deviceInfo: { userAgent: navigator.userAgent, platform: navigator.platform, language: navigator.language, screenWidth: screen.width } });
      if (!r.success) throw new Error(r.error);
      setAlerts("on"); setMsg("Alerts are on for this phone.");
    } catch {
      setAlerts("off"); setMsg("Could not turn on alerts. Please try again.");
    }
  }
  async function turnOff() {
    setAlerts("busy");
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub) { await unsubscribeFromPush(sub.endpoint); await sub.unsubscribe(); }
    setAlerts("off"); setMsg("Alerts are off for this phone.");
  }

  const showInstall = !standalone && (bip || ios);
  if (!showInstall && alerts === "unsupported" && !ios) return null;

  return (
    <section className="card mb-4 p-4" data-app-card>
      <h2 className="font-bold text-[#000066]">📲 Yi RI on your phone</h2>
      {showInstall && (bip ? (
        <button className="btn btn-primary mt-3 w-full" data-install onClick={async () => { await bip!.prompt(); setBip(null); }}>Add Yi RI to home screen</button>
      ) : (
        <p className="mt-2 text-sm text-black/70" data-ios-steps>On iPhone: tap the <b>Share</b> button in Safari, then <b>Add to Home Screen</b>. Open Yi RI from there to turn on alerts.</p>
      ))}
      {alerts === "off" && <button className="btn btn-ghost mt-3 w-full" data-alerts-on onClick={turnOn}>🔔 Turn on alerts</button>}
      {alerts === "on" && <div className="mt-3 flex items-center justify-between text-sm"><span className="text-[#229434]">🔔 Alerts on</span><button className="underline text-black/60" data-alerts-off onClick={turnOff}>Turn off</button></div>}
      {alerts === "blocked" && <p className="mt-3 text-sm text-black/60">Alerts are blocked for this site. Allow notifications in your phone&apos;s settings, then come back.</p>}
      {alerts === "unsupported" && ios && !standalone && <p className="mt-2 text-xs text-black/50">Alerts work on iPhone once Yi RI is on your home screen.</p>}
      {alerts === "busy" && <p className="mt-3 text-sm text-black/60">Working…</p>}
      {msg && <p className="mt-2 text-sm text-black/70" role="status">{msg}</p>}
      <p className="mt-2 text-xs text-black/45">Alerts show counts only, never a person&apos;s name or income.</p>
    </section>
  );
}

/** Thin bar when the phone has no signal. */
export function OfflineBar() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const u = () => setOff(!navigator.onLine); u();
    addEventListener("online", u); addEventListener("offline", u);
    return () => { removeEventListener("online", u); removeEventListener("offline", u); };
  }, []);
  if (!off) return null;
  return <div className="bg-red-600 px-4 py-1.5 text-center text-xs font-bold text-white" data-offline>No signal. What you type is kept on this phone; save when you are back online.</div>;
}
