/** Thrown by `within` when the work took longer than allowed. */
export class DeadlineError extends Error {
  constructor(ms: number) {
    super(`gave up waiting after ${ms} ms`);
    this.name = "DeadlineError";
  }
}

/**
 * The result of `work`, or a DeadlineError after `ms`. The work itself keeps running in the
 * background; this only stops the page from waiting on it (a hung database connection must
 * not keep a page loading for a minute).
 */
export function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DeadlineError(ms)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
