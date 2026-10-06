// Wraps app.json. With nothing set the result IS app.json, untouched.
// e2e/sync.web.mjs sets E2E_GOOGLE_WEB_CLIENT_ID for its own private web export so that accounts are switched on
// there (the web build needs only the Web client id; the API is the page's own origin) without editing app.json.
module.exports = ({ config }) => {
  const clientId = process.env.E2E_GOOGLE_WEB_CLIENT_ID;
  if (!clientId) return config;
  return { ...config, extra: { ...config.extra, googleWebClientId: clientId } };
};
