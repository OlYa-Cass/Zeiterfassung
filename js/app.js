// Главный скрипт: связывает страницу, модель дня (model.js) и базу (db.js).
import * as M from './model.js';
import * as DB from './db.js';

const HOLD_MS = 1000; // «Стоп» нужно удерживать 1 секунду

const $ = (id) => document.getElementById(id);

// Текущее состояние экрана. Источник правды — база; это лишь её копия для показа.
let today = M.dateKey(Date.now());
let segments = [];
let day = null;
let busy = false; // пока идёт запись в базу, новые нажатия игнорируем

// ---------- Показ ----------

const STATE_LABELS = {
  [M.IDLE]: 'Ещё не начал',
  [M.WORKING]: 'Работаю',
  [M.PAUSED]: 'На паузе',
  [M.FINISHED]: 'День закончен',
};

// Маленький помощник: создать элемент с классом и текстом.
// textContent (а не innerHTML) — текст никогда не станет кодом.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Всё, что меняется каждую секунду: таймеры и длительности.
function renderNumbers() {
  const now = Date.now();
  const state = M.dayState(segments, day);
  const { work, pause } = M.dayTotals(segments, day, now);
  $('work').textContent = M.formatClock(work);
  $('work').classList.toggle('frozen', state === M.PAUSED);
  $('pause').textContent = M.formatClock(pause);
  $('state').textContent = STATE_LABELS[state];
  renderEntries(now);
}

function renderEntries(now) {
  const list = $('entries');
  const entries = M.dayEntries(segments, day, now);
  list.replaceChildren(...entries.map((e) => {
    const li = el('li', e.type);
    const row = el('div', 'entry-row');
    const until = e.end === null ? 'сейчас' : M.formatTime(e.end);
    row.append(
      el('span', 'entry-time', `${M.formatTime(e.start)}–${until}`),
      el('span', 'entry-what', e.type === 'work' ? 'Рабочее время' : 'Перерыв'),
      el('span', 'entry-dur', M.formatDuration(e.duration)),
    );
    li.append(row);
    if (e.segment && e.segment.edited) li.append(el('span', 'edited', 'исправлено'));
    return li;
  }));
  $('no-entries').hidden = entries.length > 0;
}

// Кнопки строим заново только при смене состояния, не каждую секунду,
// иначе удержание «Стоп» сбрасывалось бы.
function renderButtons() {
  const box = $('buttons');
  const state = M.dayState(segments, day);
  if (state === M.IDLE || state === M.FINISHED) {
    box.replaceChildren(button('▶ Старт', 'btn btn-orange btn-wide', () => DB.startSegment(today, Date.now())));
  } else {
    const stop = holdButton('■ Стоп', 'btn btn-orange btn-hold', () => DB.closeDay(today, Date.now()));
    const second = state === M.WORKING
      ? button('☕ Пауза', 'btn btn-outline', () => DB.pauseSegment(today, Date.now()))
      : button('☕ Закончить паузу', 'btn btn-graphite', () => DB.startSegment(today, Date.now()));
    box.replaceChildren(stop, second);
  }
}

function render() {
  $('today').textContent = `Сегодня, ${M.formatDate(today)}`;
  renderButtons();
  renderNumbers();
}

// ---------- Действия ----------

// Выполнить действие с базой и перерисовать экран. Ошибку показываем, а не теряем молча.
async function act(action) {
  if (busy) return;
  busy = true;
  $('error').textContent = '';
  try {
    await action();
  } catch (error) {
    console.error(error);
    $('error').textContent = 'Не удалось сохранить. Попробуй ещё раз.';
  }
  // busy снимаем только после перерисовки: пока на экране старые кнопки,
  // второе быстрое нажатие «Старт» не должно создать второй отрезок.
  try {
    await refresh();
  } finally {
    busy = false;
  }
}

function button(text, className, action) {
  const b = el('button', className, text);
  b.type = 'button';
  b.addEventListener('click', () => act(action));
  return b;
}

// Кнопка, которая срабатывает только после удержания HOLD_MS.
// Защита от случайного нажатия в кармане или на ходу.
function holdButton(text, className, action) {
  const b = el('button', className);
  b.type = 'button';
  b.append(el('span', null, text));
  let timer = null;

  const cancel = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    b.classList.remove('holding');
    $('hint').textContent = 'Удерживай «Стоп» 1 секунду';
  };

  // pointer* — общие события для пальца и мыши
  b.addEventListener('pointerdown', () => {
    $('hint').textContent = '';
    b.classList.add('holding'); // CSS запускает заполнение полосы
    timer = setTimeout(() => {
      timer = null;
      b.classList.remove('holding');
      act(action);
    }, HOLD_MS);
  });
  b.addEventListener('pointerup', cancel);
  b.addEventListener('pointerleave', cancel);
  b.addEventListener('pointercancel', cancel);
  b.addEventListener('contextmenu', (e) => e.preventDefault()); // меню долгого нажатия Android
  return b;
}

// ---------- Незакрытая смена ----------

function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1); // JS сам перейдёт через границу месяца и года
  return M.dateKey(d.getTime());
}

// Спросить, во сколько закончилась смена date. Promise выполняется после сохранения.
function askClosingTime(date, daySegments) {
  const dialog = $('unclosed');
  const form = $('unclosed-form');
  const input = $('unclosed-time');
  const last = M.sortSegments(daySegments).at(-1);
  const working = last.end === null;

  $('unclosed-question').textContent = date === yesterdayKey()
    ? 'Вчера смена не закрыта. Во сколько ты закончил?'
    : `Смена ${M.formatDate(date)} не закрыта. Во сколько ты закончил?`;
  $('unclosed-info').textContent = working
    ? `Работа началась в ${M.formatTime(last.start)} и не остановлена.`
    : `Пауза с ${M.formatTime(last.end)}, «Стоп» не нажат.`;
  input.value = working ? '' : M.formatTime(last.end);
  $('unclosed-error').textContent = '';

  return new Promise((resolve) => {
    form.onsubmit = async (event) => {
      event.preventDefault();
      const ts = M.timeOnDate(date, input.value);
      const problem = M.checkClosingTime(daySegments, ts);
      if (problem) {
        $('unclosed-error').textContent = problem;
        return;
      }
      try {
        // Время введено вручную — если закрываем рабочий отрезок, он получает «исправлено»
        await DB.closeDay(date, ts, working ? Date.now() : null);
        dialog.close();
        resolve();
      } catch (error) {
        console.error(error);
        $('unclosed-error').textContent = 'Не удалось сохранить. Попробуй ещё раз.';
      }
    };
    // Esc и «Назад» на Android не закрывают окно: на вопрос нужно ответить
    dialog.oncancel = (event) => event.preventDefault();
    dialog.showModal();
  });
}

// Пройти по всем прошлым незакрытым дням, от самого старого.
async function checkUnclosed() {
  const { segmentsByDate, daysByDate } = await DB.loadAll();
  for (const date of M.unclosedDays(segmentsByDate, daysByDate, today)) {
    await askClosingTime(date, segmentsByDate[date]);
  }
}

// ---------- Обновление экрана ----------

// Прочитать всё из базы и перерисовать. Если обновление уже идёт, второе не запускаем:
// иначе вопрос о незакрытой смене мог бы появиться дважды.
let refreshing = null;
function refresh() {
  if (!refreshing) {
    refreshing = (async () => {
      today = M.dateKey(Date.now());
      await checkUnclosed();
      ({ segments, day } = await DB.loadDay(today));
      render();
    })().catch((error) => {
      console.error(error);
      $('error').textContent = 'Не удалось прочитать данные.';
    }).finally(() => { refreshing = null; });
  }
  return refreshing;
}

// Каждую секунду: обновить цифры. Если наступили новые сутки — полное обновление.
setInterval(() => {
  if (refreshing) return;
  if (M.dateKey(Date.now()) !== today) refresh();
  else renderNumbers();
}, 1000);

// Вернулись в приложение (из другого приложения или после блокировки экрана) — перечитать.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh();
});

refresh();

// Попросить браузер не удалять наши данные при нехватке места.
// Установленному приложению Chrome обычно разрешает это без вопросов.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

// ---------- Service Worker (этап 1) ----------

// Спрашиваем у активного Service Worker номер версии.
// MessageChannel — «труба» с двумя концами: один отдаём SW, на другом ждём ответ.
function askVersion(worker) {
  const channel = new MessageChannel();
  channel.port1.onmessage = (event) => { $('version').textContent = event.data; };
  worker.postMessage('GET_VERSION', [channel.port2]);
}

if ('serviceWorker' in navigator) {
  // Путь относительный: на GitHub Pages приложение живёт в подпапке /Zeiterfassung/
  navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready) // ждём, пока SW станет активным
    .then((registration) => askVersion(registration.active))
    .catch((error) => console.error('Service Worker не зарегистрирован:', error));
}
