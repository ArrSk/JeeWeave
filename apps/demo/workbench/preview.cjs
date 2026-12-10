// 用 Electron 承载预览：独立 GUI 进程，不依赖后台任务
const { app, BrowserWindow } = require('electron');
const path = require('node:path');

app.disableHardwareAcceleration();
app.setPath('userData', path.join(app.getPath('temp'), 'jeeweave-preview'));

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1440, height: 900,
    title: '几微 JeeWeave 参赛版',
    backgroundColor: '#f4f6fa',
    webPreferences: {
      contextIsolation: true,
      sandbox: true
    }
  });

  win.loadFile(path.join(__dirname, 'index.html'));

  win.on('closed', () => { app.quit(); });
});

app.on('window-all-closed', () => { app.quit(); });
