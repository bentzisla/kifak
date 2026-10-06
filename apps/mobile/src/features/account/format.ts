/** Wraps text in a left-to-right isolate so an email or a handle keeps its order inside Hebrew (RTL) text. */
export const ltr = (s: string): string => `\u2066${s}\u2069`;
