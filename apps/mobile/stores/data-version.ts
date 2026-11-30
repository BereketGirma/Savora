import { create } from 'zustand';

interface DataVersionState {
  /** Incremented after every write so screens re-query the database. */
  version: number;
  bump: () => void;
}

export const useDataVersion = create<DataVersionState>((set) => ({
  version: 0,
  bump: () => set((state) => ({ version: state.version + 1 })),
}));
