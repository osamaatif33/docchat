import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const distIndex = path.resolve('web/dist/index.html');

if (fs.existsSync(distIndex)) process.exit(0);

console.log('[build] web/dist is missing — building the React UI first...');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['run', 'build'], { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
