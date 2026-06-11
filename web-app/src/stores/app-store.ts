import { create } from "zustand";
import type { AuthTokens, JobEvent } from "@/lib/types";

type AppState = {
  tokens: AuthTokens | null;
  statusText: string;
  socketState: "connected" | "disconnected";
  events: JobEvent[];
  setTokens: (tokens: AuthTokens | null) => void;
  setStatusText: (status: string) => void;
  setSocketState: (state: "connected" | "disconnected") => void;
  pushEvent: (event: JobEvent) => void;
  clearSession: () => void;
};

export const useAppStore = create<AppState>((set) => ({
  tokens: null,
  statusText: "空闲",
  socketState: "disconnected",
  events: [],
  setTokens: (tokens) => set({ tokens }),
  setStatusText: (statusText) => set({ statusText }),
  setSocketState: (socketState) => set({ socketState }),
  pushEvent: (event) =>
    set((state) => ({
      events: [event, ...state.events].slice(0, 12),
    })),
  clearSession: () =>
    set({
      tokens: null,
      statusText: "已退出登录",
      socketState: "disconnected",
      events: [],
    }),
}));
