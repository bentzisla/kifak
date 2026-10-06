/** Web: calls `callback` when the browser reports that it is online again. Returns the function that stops listening. */
export function onNetworkBack(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener('online', callback);
  return () => window.removeEventListener('online', callback);
}
