const { app, BrowserWindow, shell, Menu, ipcMain, net, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Папка с резервными копиями: Документы\DropX-data
const DATA_DIR = path.join(app.getPath('documents'), 'DropX-data');
const BACKUP = path.join(DATA_DIR, 'backup.json');
const BACKUP_PREV = path.join(DATA_DIR, 'backup.prev.json');
const IMPORT = path.join(DATA_DIR, 'import-accounts.json');
const ACC_KEY = 'dropx_global_accounts_v1';

function ensureDir() { try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {} }

// Предпросмотр: отдаём странице сохранённые данные
ipcMain.on('dx-get', (e) => {
  ensureDir();
  let data = null, force = null;
  try { data = JSON.parse(fs.readFileSync(BACKUP, 'utf8')); } catch (err) {}
  // Файл import-accounts.json (резервная копия из админки сайта) -> перезаписывает аккаунты
  try {
    if (fs.existsSync(IMPORT)) {
      const txt = fs.readFileSync(IMPORT, 'utf8');
      JSON.parse(txt);
      force = { [ACC_KEY]: txt };
      fs.renameSync(IMPORT, IMPORT + '.done');
    }
  } catch (err) {}
  e.returnValue = { data, force };
});

// Сохранение копии всех данных игры
ipcMain.on('dx-save', (_e, json) => {
  try {
    ensureDir();
    const obj = JSON.parse(json);
    if (!obj || !obj[ACC_KEY]) return; // не затираем копию пустыми данными
    if (fs.existsSync(BACKUP)) { try { fs.copyFileSync(BACKUP, BACKUP_PREV); } catch (err) {} }
    const tmp = BACKUP + '.tmp';
    fs.writeFileSync(tmp, json);
    fs.renameSync(tmp, BACKUP);
  } catch (err) {}
});


// ===== Диагностика входа: Ctrl+Shift+D =====
const CLOUD = 'https://dropxupgrader-bb8b0-f0291-default-rtdb.europe-west1.firebasedatabase.app';
const WHO = 'lyntik';

function describe(users, deleted) {
  if (!Array.isArray(users)) return 'нет списка игроков';
  const u = users.find(x => String(x.login || '').toLowerCase() === WHO);
  let out = 'игроков: ' + users.length + '; ';
  if (!u) return out + WHO + ': НЕ НАЙДЕН';
  const flags = Object.keys(u).filter(k => /ban|block|froz|delet/i.test(k))
    .map(k => k + '=' + JSON.stringify(u[k]).slice(0, 40)).join(', ');
  out += WHO + ': найден (id ' + u.id + ', pin ' + (u.pinHash ? 'задан' : 'НЕ задан') + ')';
  if (flags) out += '; флаги: ' + flags;
  if (Array.isArray(deleted) && deleted.map(String).includes(String(u.id))) out += '; ВНИМАНИЕ: id в списке удалённых';
  return out;
}

async function runDiag(win) {
  let local = 'нет данных', cloud = '';
  try {
    const raw = await win.webContents.executeJavaScript("localStorage.getItem('" + ACC_KEY + "')");
    if (raw) { const st = JSON.parse(raw); local = describe(st.users, st.deletedUserIds); }
  } catch (e) { local = 'ошибка чтения: ' + e.message; }
  try {
    const r = await net.fetch(CLOUD + '/dropx_state.json', { cache: 'no-store' });
    if (!r.ok) cloud = 'HTTP ' + r.status + ' (облако не отдаёт данные)';
    else {
      const st = await r.json();
      cloud = st ? describe(st.users, st.deletedUserIds) : 'облако ПУСТОЕ (данных нет)';
    }
  } catch (e) { cloud = 'нет связи с облаком: ' + e.message; }
  let backup = 'нет файла';
  try {
    const b = JSON.parse(fs.readFileSync(BACKUP, 'utf8'));
    const st = JSON.parse(b[ACC_KEY]);
    backup = describe(st.users, st.deletedUserIds);
  } catch (e) {}
  dialog.showMessageBox(win, {
    type: 'info', title: 'DropX диагностика',
    message: 'Где находится аккаунт ' + WHO,
    detail: 'В программе: ' + local + '\n\nВ облаке: ' + cloud + '\n\nВ резервной копии: ' + backup +
      '\n\nПапка данных: ' + DATA_DIR
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'DropX',
    backgroundColor: '#0b0f1a',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });

  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'game', 'index.html'));

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); }
  });

  // F11 - полный экран, F5 - обновить
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') win.setFullScreen(!win.isFullScreen());
    if (input.key === 'F5') win.webContents.reload();
    if (input.key === 'F12') win.webContents.toggleDevTools();
    if (input.control && input.shift && input.key.toLowerCase() === 'd') runDiag(win);
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
