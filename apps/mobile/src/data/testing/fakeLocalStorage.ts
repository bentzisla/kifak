/** The parts of the DOM Storage API the repo uses; keys are enumerable like in a browser (`Object.keys(localStorage)`). */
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
