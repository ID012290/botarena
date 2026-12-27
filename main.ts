// BotArena entry program (Node 22, standard library only).
//
// It hands the entry in exactly as the kit requires: copy game/ (the
// static app: game/index.html plus its ES modules, no build step, no
// network request) and screenshots/ (3-4 real captures, the first by
// name is the cover) into /output, then write /output/dossier.json
// with buildDossier from the vendored make.fun library, unchanged.
// The gate rebuilds the dossier with the same library and compares it
// byte for byte, so nothing here may add timestamps or randomness:
// running this program twice writes identical bytes.
//
// Local check (outside the grader container):
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the app itself with: node serve.ts  (http://localhost:8080)

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The gate's caps: dossier source text, screenshot count/size, and the
// game/ file-count, total-size and path-length limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('BotArena: wrote game/, screenshots/ and dossier.json to', out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`BotArena: buildDossier refused this entry: ${err.message}`);
  process.exitCode = 1;
}
