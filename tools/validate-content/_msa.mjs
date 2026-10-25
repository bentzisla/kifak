import { readFileSync, readdirSync } from 'node:fs';
import YAML from 'yaml';
const bad = /בלוק|צ'אנק|צ׳אנק|נדרש|hear-also|MSA|[a-zA-Zāīūʕḥẓḍ]/;
for (const f of readdirSync('content/lexicon').filter((n) => n.endsWith('.yaml'))) {
  const d = YAML.parse(readFileSync('content/lexicon/' + f, 'utf8'));
  for (const it of d.items || []) {
    const m = it.msaContrast; if (!m) continue;
    const same = m.ar && it.text?.ar && m.ar.replace(/[ً-ْ]/g,'') === it.text.ar.replace(/[ً-ْ]/g,'');
    if (bad.test(m.note || '') || same) console.log(f, it.id, '|', it.text?.ar, '|', m.ar, '|', m.note, same ? '[SAME]' : '');
  }
}
