import { create } from "zustand";

/** App-wide flows opened from several places (expenses, account, settings), like the dialog store. */
interface FlowsState {
  /** Bank statement import ("Upload statement"): adds expenses (debits) and money (credits) */
  statement: boolean;
  openStatement: () => void;
  closeStatement: () => void;
}
export const useFlows = create<FlowsState>()((set) => ({
  statement: false,
  openStatement: () => set({ statement: true }),
  closeStatement: () => set({ statement: false }),
}));
