import { useEffect, useRef } from "react";
import { create } from "zustand";

interface UnsavedState {
  /** Open forms with input that was not saved. */
  forms: symbol[];
  /** What the person wanted to do before "Discard changes?" was shown. */
  waiting: (() => void) | null;
  ask: (leave: () => void) => void;
  answer: (discard: boolean) => void;
}
export const useUnsavedStore = create<UnsavedState>((set, get) => ({
  forms: [],
  waiting: null,
  ask: (leave) => (get().forms.length ? set({ waiting: leave }) : leave()),
  answer: (discard) => {
    const { waiting } = get();
    set(discard ? { waiting: null, forms: [] } : { waiting: null });
    if (discard) waiting?.();
  },
}));

/** Marks a form as unsaved, so leaving it through the footer asks first. */
export function useUnsavedForm(dirty: boolean): void {
  const id = useRef(Symbol("form")).current;
  useEffect(() => {
    if (!dirty) return;
    useUnsavedStore.setState((state) => ({ forms: [...state.forms, id] }));
    return () => useUnsavedStore.setState((state) => ({ forms: state.forms.filter((form) => form !== id) }));
  }, [dirty, id]);
}
