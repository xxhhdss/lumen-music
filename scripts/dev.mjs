import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronPath = require('electron');

function run(cmd, args, opts = {}) {
  return spawn(cmd, args, { stdio: 'inherit', shell: true, ...opts });
}

// Build electron once first
const buildProc = run('node', ['scripts/build-electron.mjs']);
buildProc.on('exit', (code) => {
  if (code !== 0) process.exit(code ?? 1);

  const vite = run('npx', ['vite']);
  const waitAndLaunch = async () => {
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch('http://localhost:5178');
        if (res.ok) break;
      } catch {
        // wait
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    const app = spawn(electronPath, ['.'], {
      stdio: 'inherit',
      env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5178' },
    });
    app.on('exit', () => {
      vite.kill();
      process.exit(0);
    });
  };
  waitAndLaunch();
});
