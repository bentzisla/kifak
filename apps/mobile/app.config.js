// Wraps app.json. With nothing set the result IS app.json, untouched.
// - E2E_NO_ACCOUNTS=1: a build with accounts off (no API, no Google client ids), so the course e2e plays the guest app
//   without the "save your progress" offer or any call to Google. CI's e2e-web job sets it; deploy builds never do.
//   It also shows the deep chapters marked `draft` (ADR 0026 §8), so the deep e2e can play them.
// - E2E_GOOGLE_WEB_CLIENT_ID: e2e/sync.web.mjs sets it for its own private web export so that accounts are switched on
//   there (the web build needs only the Web client id; the API is the page's own origin) without editing app.json.
// - KIFAK_STORE=1: the Google Play build (`phone-build.ps1 -Store`). Sets `extra.storeBuild`, which turns off the
//   in-app "new version" prompt: Play forbids an app that updates itself outside Play (features/update/UpdatePrompt.tsx).
module.exports = ({ config: base }) => {
  const config = process.env.KIFAK_STORE === '1' ? { ...base, extra: { ...base.extra, storeBuild: true } } : base;
  if (process.env.E2E_NO_ACCOUNTS === '1') {
    return { ...config, extra: { ...config.extra, apiBaseUrl: '', googleWebClientId: '', googleIosClientId: '', deepDrafts: true } };
  }
  const clientId = process.env.E2E_GOOGLE_WEB_CLIENT_ID;
  if (!clientId) return config;
  return { ...config, extra: { ...config.extra, googleWebClientId: clientId } };
};
