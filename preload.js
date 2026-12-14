const { ipcRenderer } = require('electron');
const ACC_KEY = 'dropx_global_accounts_v1';

// 1) До запуска игры: если данных нет (или положен import-accounts.json) - восстанавливаем
try {
  const r = ipcRenderer.sendSync('dx-get') || {};
  if (r.force) {
    for (const k in r.force) localStorage.setItem(k, r.force[k]);
  }
  if (r.data && !localStorage.getItem(ACC_KEY)) {
    for (const k in r.data) localStorage.setItem(k, r.data[k]);
  }
} catch (e) {}

// 2) Постоянно сохраняем копию
function dump() {
  try {
    const o = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      o[k] = localStorage.getItem(k);
    }
    ipcRenderer.send('dx-save', JSON.stringify(o));
  } catch (e) {}
}
setInterval(dump, 5000);
window.addEventListener('beforeunload', dump);
document.addEventListener('visibilitychange', dump);
