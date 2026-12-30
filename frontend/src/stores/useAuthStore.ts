import { create } from "zustand";
import { User } from "../types";

interface AuthState {
  accessToken: string | null; // Kept strictly in memory per TZ Section 9
  user: User | null;
  initialized: boolean;
  setSession: (token: string, user: User) => void;
  setUser: (user: User | null) => void;
  clearSession: () => void;
  setInitialized: (v: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  initialized: false,
  setSession: (accessToken, user) => set({ accessToken, user, initialized: true }),
  setUser: (user) => set({ user }),
  clearSession: () => set({ accessToken: null, user: null, initialized: true }),
  setInitialized: (initialized) => set({ initialized }),
}));
