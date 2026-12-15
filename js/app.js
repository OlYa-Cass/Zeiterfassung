// Этап 1: регистрируем Service Worker и показываем его версию.

const versionEl = document.getElementById('version');
const offlineEl = document.getElementById('offline');

// Спрашиваем у активного Service Worker номер версии.
// MessageChannel — «труба» с двумя концами: один отдаём SW, на другом ждём ответ.
function askVersion(worker) {
  const channel = new MessageChannel();
  channel.port1.onmessage = (event) => { versionEl.textContent = event.data; };
  worker.postMessage('GET_VERSION', [channel.port2]);
}

if ('serviceWorker' in navigator) {
  // Регистрируем после загрузки страницы, чтобы не тормозить первый показ.
  window.addEventListener('load', async () => {
    try {
      // Путь относительный: на GitHub Pages приложение живёт в подпапке /Zeiterfassung/
      await navigator.serviceWorker.register('./sw.js');
      // ready — ждём, пока SW установится и станет активным (при первом запуске — пару секунд)
      const registration = await navigator.serviceWorker.ready;
      offlineEl.textContent = 'включён';
      askVersion(registration.active);
    } catch (error) {
      offlineEl.textContent = 'ошибка';
      console.error('Service Worker не зарегистрирован:', error);
    }
  });
} else {
  offlineEl.textContent = 'браузер не поддерживает';
}
