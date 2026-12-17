/** A call's own deadline, cut short by the run's finish deadline when there is one. */
export const within = (ms: number, signal?: AbortSignal) =>
  signal
    ? AbortSignal.any([AbortSignal.timeout(ms), signal])
    : AbortSignal.timeout(ms);

/** Settles with the promise, or rejects with the signal's reason once it aborts, so a slow step can't outlast its deadline. */
export const untilAborted = <T>(promise: Promise<T>, signal: AbortSignal) =>
  new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
