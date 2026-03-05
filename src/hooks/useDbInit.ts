import { useEffect } from "react";
import { useAppStore } from "@/stores/appStore";

function isTauri(): boolean {
  return typeof window !== "undefined" && !! (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
}

export function useDbInit() {
  const setDbInitialized = useAppStore((s) => s.setDbInitialized);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      if (!isTauri()) {
        if (!cancelled) setDbInitialized(true);
        return;
      }
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("db_init");
        if (!cancelled) setDbInitialized(true);
      } catch (e) {
        console.error("DB init failed:", e);
        if (!cancelled) setDbInitialized(false);
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [setDbInitialized]);
}
