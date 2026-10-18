/**
 * A `canDoHe` line is "the ability: examples, glosses, variants" (or with a dash). The unit card shows the ability and
 * its first example only, so the list stays short.
 */
export function canDoShort(line: string): string {
  const sep = /: | — /.exec(line);
  if (!sep) return line;
  const head = line.slice(0, sep.index).trim();
  const rest = line.slice(sep.index + sep[0].length).trim();
  const end = rest.search(/ \(|,| \/| ·| — /);
  const example = (end < 0 ? rest : rest.slice(0, end)).trim();
  // Never cut inside a {ar:...} / {a|b} mark.
  const balanced = example.split('{').length === example.split('}').length;
  return example && balanced ? `${head}: ${example}` : head;
}
