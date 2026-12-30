import { create } from 'zustand';

/** Why the last sign-in stopped. The login page shows it until the next attempt. */
export const useSignInNotice = create<{ message: string | null }>(() => ({ message: null }));
