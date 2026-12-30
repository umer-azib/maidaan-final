/** Fails with a clear message when the work takes too long. The work itself cannot be stopped. */
export function withTimeLimit<T>(work: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), milliseconds);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/** Android waits for ever on a connection that never answers, so sign-in requests get their own limit. */
export const fetchWithLimit: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (init?.signal?.aborted) stop();
  init?.signal?.addEventListener('abort', stop);
  const timer = setTimeout(stop, 12_000);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', stop);
  }
};
