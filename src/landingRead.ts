// Consume at most once. Other screens and retries still use the normal API.
export async function landingRead(path: '/api/ceo/dataset' | '/api/youtube/outlooks', signal?: AbortSignal) {
  const early = (globalThis as typeof globalThis & {kNewsLanding?: Map<string,Promise<Response | null>>}).kNewsLanding;
  const read = early?.get(path);
  early?.delete(path);
  if (read) {
    const response = await read;
    if (response?.ok && !response.bodyUsed && !signal?.aborted) return response;
  }
  return fetch(path, { credentials:'omit', headers:{Accept:'application/json'}, signal });
}
