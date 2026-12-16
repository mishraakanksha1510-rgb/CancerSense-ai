import { createContext, useContext, type ReactNode } from "react";
import { api } from "../api/client";
import type { Health, ModelInfo } from "../api/types";
import { useApi, type ApiState } from "../lib/useApi";

/** Health + model-info are needed on most pages; fetch once and share. */
interface Ctx {
  health: ApiState<Health>;
  info: ApiState<ModelInfo>;
}

const BackendContext = createContext<Ctx | null>(null);

export function BackendProvider({ children }: { children: ReactNode }) {
  const health = useApi(api.health, []);
  const ready = !!health.data?.models_ready;
  const info = useApi(api.modelInfo, [ready], ready);
  return <BackendContext.Provider value={{ health, info }}>{children}</BackendContext.Provider>;
}

export function useBackend(): Ctx {
  const ctx = useContext(BackendContext);
  if (!ctx) throw new Error("useBackend must be used inside BackendProvider");
  return ctx;
}
