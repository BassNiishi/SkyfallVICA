const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const esbuild = require('esbuild');

const outFile = path.join(os.tmpdir(), 'skyfall_sim_boss_1000.cjs');

esbuild.buildSync({
  entryPoints: [path.resolve(__dirname, 'sim_boss_1000.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: outFile,
  logLevel: 'silent',
});

try {
  execFileSync(process.execPath, [outFile], { stdio: 'inherit' });
} finally {
  try {
    fs.unlinkSync(outFile);
  } catch {
    // ignore cleanup errors
  }
}
