/*
 * Test helper (not a test file): the parts of the DOM Storage API the web repo and the active-store pointer use. Keys
 * are enumerable like in a browser (`Object.keys(localStorage)`), so `resetAll` can find the keys it owns.
 * Stub it per test, so no test sees another's data: `vi.stubGlobal('localStorage', fakeLocalStorage())`.
 */
export function fakeLocalStorage(): Storage {
  const data: Record<string, string> = {};
  const methods = {
    getItem: (k: string) => (Object.hasOwn(data, k) ? data[k]! : null),
    setItem: (k: string, v: string) => void (data[k] = String(v)),
    removeItem: (k: string) => void delete data[k],
  };
  return new Proxy(data, {
    get: (target, prop: string) => (prop in methods ? methods[prop as keyof typeof methods] : target[prop]),
    ownKeys: (target) => Reflect.ownKeys(target),
    getOwnPropertyDescriptor: (target, prop) => Reflect.getOwnPropertyDescriptor(target, prop),
  }) as unknown as Storage;
}
