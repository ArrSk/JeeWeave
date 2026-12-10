const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function checkEnvironment() {
  const electron = require('electron');
  if (!fs.existsSync(electron)) throw new Error('Electron binary missing. Run pnpm exec install-electron.');

  const output = path.join(root, 'apps', 'desktop', '.cache', 'verification');
  fs.mkdirSync(output, { recursive: true });
  const expected = path.join(fs.realpathSync(root), 'apps', 'desktop', '.cache', 'verification');
  if (fs.realpathSync(output) !== expected) throw new Error('Verification directory resolves outside its expected path.');
  const isolatedData = fs.mkdtempSync(path.join(output, 'environment-'));
  try {
    const env = { ...process.env, JEEWEAVE_DATA_DIR: isolatedData, JEEWEAVE_DESKTOP_PROTOTYPE: '0' };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = spawnSync(electron, [__filename], { cwd: root, env, timeout: 25000, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      console.error(`Electron startup check exited with ${result.status ?? result.signal}.`);
      process.exitCode = 1;
    }
  } finally {
    fs.rmSync(isolatedData, { recursive: true, force: true, maxRetries: 5 });
  }
}

function checkDesktop() {
  const { app } = require('electron');
  const data = process.env.JEEWEAVE_DATA_DIR;
  const output = path.join(root, 'apps', 'desktop', '.cache', 'verification');
  if (!data || path.dirname(data) !== output || !path.basename(data).startsWith('environment-') || !fs.existsSync(data)) {
    throw new Error('Run this check with Node to create an isolated data directory.');
  }
  const timeout = setTimeout(() => {
    console.error('Desktop main window did not finish loading.');
    app.exit(1);
  }, 15000);

  app.once('browser-window-created', (_event, window) => {
    window.webContents.once('did-finish-load', async () => {
      try {
        const loaded = await window.webContents.executeJavaScript(`(async () => {
          for (let attempts = 0; attempts < 60; attempts += 1) {
            if (document.querySelector('#desktop-empty-import')) {
              await window.jeeWeaveDesktop.readWorkspace();
              return true;
            }
            await new Promise(resolve => setTimeout(resolve, 50));
          }
          return false;
        })()`);
        if (!loaded || !window.isVisible() || app.getPath('userData') !== path.join(data, 'profile')) {
          throw new Error('Desktop overview, window visibility, or profile isolation check failed.');
        }
        window.once('closed', () => {
          clearTimeout(timeout);
          console.log(`PASS: Electron ${process.versions.electron} opened and closed the desktop with isolated data.`);
        });
        window.close();
      } catch (error) {
        console.error(error.message);
        app.exit(1);
      }
    });
  });
  require('../apps/desktop/main.cjs');
}

if (process.versions.electron) checkDesktop();
else checkEnvironment();
