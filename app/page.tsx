"use client";

import { useEffect, useState } from "react";
import Login from "./hunt/login";
import Shell from "./hunt/shell";
import { ToastProvider } from "./hunt/ui";

type AuthState = "checking" | "locked" | "unlocked";

export default function Home() {
  const [auth, setAuth] = useState<AuthState>("checking");
  useEffect(() => {
    fetch("/api/auth", { cache: "no-store" }).then((response) => setAuth(response.ok ? "unlocked" : "locked")).catch(() => setAuth("locked"));
  }, []);
  if (auth === "checking") return <main className="boot" aria-busy="true"><span className="wordmark lg">hunt<i>.</i></span></main>;
  if (auth === "locked") return <Login onUnlock={() => setAuth("unlocked")} />;
  return <ToastProvider><Shell onLock={() => setAuth("locked")} /></ToastProvider>;
}
