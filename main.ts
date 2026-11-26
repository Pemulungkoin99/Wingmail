// Wingmail — Island Post Run: the hand-in program.
//
// The game itself is the static site under game/ (open game/index.html in a
// desktop browser, no build step, no network). This program copies game/
// and screenshots/ into the output directory and writes dossier.json there
// with buildDossier from the vendored make.fun library, so the sealed gate
// can rebuild the same dossier from the same files and compare bytes.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });

const shotsDir = join(outDir, 'screenshots');
mkdirSync(shotsDir, { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), shotsDir, { recursive: true });
}

// The gate's own caps, passed to the dossier builder so an entry the gate
// would refuse is refused here first: at most 4 screenshots of 256 KiB,
// at most 993 files and 48 MiB under game/, no game path over 1000 bytes.
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);

const handedIn = readdirSync(join(outDir, 'game'), { recursive: true }).length;
console.log(`Wingmail handed in: ${handedIn} game files, dossier ${dossier.length} bytes.`);
