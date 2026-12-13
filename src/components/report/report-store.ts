import { create } from "zustand";

import type { Crash } from "@/native";

interface ReportStore {
  isOpen: boolean;
  /** Set when the dialog is about a crash of an earlier run. */
  crash: Crash | null;
  /** Filled in, for example by a page that crashed. */
  message: string;
  open: (options?: { crash?: Crash; message?: string }) => void;
  close: () => void;
}

/** "Send report" can be opened from anywhere, even without a wheel. */
export const useReportStore = create<ReportStore>((set) => ({
  isOpen: false,
  crash: null,
  message: "",
  open: (options = {}) =>
    set({
      isOpen: true,
      crash: options.crash ?? null,
      message: options.message ?? "",
    }),
  close: () => set({ isOpen: false, crash: null, message: "" }),
}));
