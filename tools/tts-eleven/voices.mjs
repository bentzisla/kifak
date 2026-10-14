// Looks up ElevenLabs voices by name: the account's own voices and the shared Voice Library.
// Usage: node tools/tts-eleven/voices.mjs <name> [<name> ...]   (needs ELEVENLABS_API_KEY)
const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error('ELEVENLABS_API_KEY is not set');
const api = async (path) => {
  const res = await fetch(`https://api.elevenlabs.io${path}`, { headers: { 'xi-api-key': key } });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
};

for (const name of process.argv.slice(2)) {
  const own = (await api("/v1/voices").catch((e) => (console.log("own voices:", e.message.slice(0, 120)), { voices: [] }))).voices.filter((v) => v.name.toLowerCase().includes(name.toLowerCase()));
  for (const v of own) console.log(`own     ${v.voice_id}  ${v.name}  ${JSON.stringify(v.labels ?? {})}`);
  const shared = await api(`/v1/shared-voices?page_size=20&language=ar&search=${encodeURIComponent(name)}`);
  for (const v of shared.voices ?? []) {
    console.log(
      `shared  ${v.voice_id}  ${v.name}  owner=${v.public_owner_id}  accent=${v.accent ?? ''}  locale=${v.locale ?? ''}  ` +
        `notice_days=${v.notice_period ?? 'none'}  free_users_allowed=${v.free_users_allowed}  ${String(v.description ?? '').slice(0, 80)}`,
    );
  }
}
