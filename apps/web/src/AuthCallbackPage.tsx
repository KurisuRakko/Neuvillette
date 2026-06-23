import { useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import {
  completePriestessCallback,
  getPostLoginRedirectPath,
  parsePriestessCallbackHash
} from "./authCallback";
import { purgeProxyStorage } from "./storage";

export function AuthCallbackPage() {
  const [status, setStatus] = useState<"loading" | "error">("loading");
  const [message, setMessage] = useState("登录中");

  useEffect(() => {
    let active = true;
    const parsed = parsePriestessCallbackHash(window.location.hash);
    window.history.replaceState(null, "", "/auth/callback");

    async function completeLogin() {
      if (parsed.kind === "error") {
        throw new Error(parsed.description || parsed.error);
      }

      if (parsed.kind === "missing") {
        throw new Error("Missing Priestess authorization code");
      }

      const redirectPath = getPostLoginRedirectPath();
      await completePriestessCallback(parsed.loginCode);
      await purgeProxyStorage();
      window.location.assign(redirectPath);
    }

    completeLogin().catch((error: unknown) => {
      if (!active) return;
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "登录失败");
    });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="callback-shell">
      <div className="callback-panel">
        {status === "loading" ? (
          <Loader2 size={24} aria-hidden="true" className="spin" />
        ) : (
          <AlertCircle size={24} aria-hidden="true" />
        )}
        <h1>{message}</h1>
      </div>
    </main>
  );
}
