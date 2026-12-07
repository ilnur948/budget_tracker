export function setupSwUpdate() {
  if (!('serviceWorker' in navigator)) return;

  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    // проверка обновлений при возврате в приложение
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    window.addEventListener('focus', check);

    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          showBanner(reg);
        }
      });
    });

    // если контроллера ещё нет — просто активируем
    if (!navigator.serviceWorker.controller) {
      reg.addEventListener('updatefound', () => {});
    }
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // чтобы избежать цикла — перезагружаем только если баннер нажат
    if (window.__swReload) window.location.reload();
  });
}

function showBanner(reg) {
  const banner = document.getElementById('update-banner');
  const btn = document.getElementById('update-btn');
  banner.classList.remove('hidden');
  btn.onclick = () => {
    window.__swReload = true;
    if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
  };
}
