// Vite's `?raw` import gives a file's text. The tests read wrangler.jsonc this way, to check what the deploy config says.
declare module "*?raw" {
  const text: string;
  export default text;
}
