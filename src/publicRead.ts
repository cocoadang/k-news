// Share only anonymous reads, in this page. Never cache failures, admin data
// or partial payloads. A tab switch does not cancel a sibling's in-flight read.
export function publicRead<T>(request: (signal: AbortSignal) => Promise<T>, ttl: number,
  usable: (value: T) => boolean = () => true, now = Date.now) {
  let last: { value: T; at: number } | undefined;
  let pending: Promise<T> | undefined;
  return () => {
    if (pending) return pending;
    if (last && now() >= last.at && now() - last.at < ttl) return Promise.resolve(last.value);
    last = undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    pending = Promise.resolve().then(() => request(controller.signal)).then(value => {
      if (controller.signal.aborted) throw new Error('read_timeout');
      if (usable(value)) last = { value, at: now() };
      return value;
    }).finally(() => { clearTimeout(timer); pending = undefined; });
    return pending;
  };
}
