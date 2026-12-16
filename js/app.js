// Главный скрипт: связывает страницу, модель дня (model.js) и базу (db.js).
import * as M from './model.js';
import * as DB from './db.js';

const HOLD_MS = 1000; // «Стоп» нужно удерживать 1 секунду

const $ = (id) => document.getElementById(id);

// Текущее состояние экрана. Источник правды — база; это лишь её копия для показа.
let today = M.dateKey(Date.now());
let segments = [];
let day = null;
let settings = M.withDefaults({}); // норма: из базы, пока не прочитали — по умолчанию
let busy = false;              // пока идёт запись в базу, новые нажатия игнорируем
const expanded = new Set();    // id записей, у которых раскрыто «исправлено»

// ---------- Мелкие помощники ----------

// Создать элемент с классом и текстом.
// textContent (а не innerHTML) — текст никогда не станет кодом.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Значок из набора в index.html: <svg class="icon"><use href="#i-play"/></svg>
const SVG = 'http://www.w3.org/2000/svg';
function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

// Длина дуги кольца в процентах (0…100). При нуле дугу прячем.
function setRing(ring, fraction) {
  const p = Math.min(1, Math.max(0, fraction)) * 100;
  ring.style.strokeDasharray = `${p} 100`;
  ring.classList.toggle('ring-empty', p === 0);
}

const timeRange = (start, end) => `${M.formatTime(start)}–${end === null ? 'сейчас' : M.formatTime(end)}`;

// ---------- Показ: то, что меняется каждую секунду ----------

function renderNumbers() {
  const now = Date.now();
  const state = M.dayState(segments, day);
  const { work, pause } = M.dayTotals(segments, day, now);
  const goal = M.dayGoal(settings);

  const clock = $('clock');
  clock.textContent = M.formatClock(work);
  clock.classList.toggle('clock-frozen', state === M.PAUSED);
  clock.classList.toggle('clock-long', work > M.LONG_SHIFT);

  $('goal').textContent = work < goal
    ? `цель ${M.formatHoursMinutes(goal)}`
    : `+${M.formatHoursMinutes(work - goal)} сверх цели`;

  // Набранное кольцо остаётся полным, время идёт дальше
  setRing($('ring-work'), work / goal);
  setRing($('ring-pause'), pause / M.pauseRequired(work));

  $('work-sum').textContent = M.formatDuration(work);
  $('pause-sum').textContent = M.formatDuration(pause);

  // Подсказку о перерыве показываем, пока день идёт
  const warning = state === M.WORKING || state === M.PAUSED ? M.pauseWarning(work, pause) : null;
  $('warning').textContent = warning || '';

  updateEntries(now);
}

// ---------- Записи за день ----------

// Строку списка строим один раз, а каждую секунду меняем только текст в ней.
function entryItem(entry, index) {
  const li = el('li', `entry entry-${entry.type}`);
  const what = el('span', 'entry-what', entry.type === 'work' ? 'Рабочее время' : 'Перерыв');
  li.append(el('span', 'entry-num', String(index + 1)), what);
  li.append(el('span', 'entry-dur', M.formatDuration(entry.duration)));

  if (entry.type === 'work') {
    const edit = el('button', 'icon-btn entry-edit');
    edit.type = 'button';
    edit.setAttribute('aria-label', `Изменить запись ${timeRange(entry.start, entry.end)}`);
    edit.append(icon('pencil'));
    edit.addEventListener('click', () => openEditor(entry.segment));
    li.append(edit);
  }

  const time = el('span', 'entry-time', timeRange(entry.start, entry.end));
  li.append(time);

  const seg = entry.segment;
  if (seg && seg.edited) {
    const badge = el('button', 'edited', 'исправлено');
    badge.type = 'button';
    badge.setAttribute('aria-expanded', String(expanded.has(seg.id)));
    badge.addEventListener('click', () => {
      if (expanded.has(seg.id)) expanded.delete(seg.id); else expanded.add(seg.id);
      renderEntries();
    });
    time.append(badge);
    if (expanded.has(seg.id)) li.append(el('p', 'edited-detail', editedText(seg.edited)));
  }
  return li;
}

// «Исправлено 16.12.2026 в 01:10. Было: 08:00–09:45»
function editedText(edited) {
  const when = `Исправлено ${M.formatDate(M.dateKey(edited.at))} в ${M.formatTime(edited.at)}.`;
  if (!edited.original) return `${when} Добавлено вручную.`;
  const { start, end } = edited.original;
  return `${when} Было: ${M.formatTime(start)}–${end === null ? 'не закрыто' : M.formatTime(end)}.`;
}

let shownEntries = []; // что сейчас нарисовано: чтобы понять, хватит ли обновить текст

function renderEntries() {
  const entries = M.dayEntries(segments, day, Date.now());
  $('entries').replaceChildren(...entries.map(entryItem));
  $('no-entries').hidden = entries.length > 0;
  shownEntries = entries;
}

function updateEntries(now) {
  const entries = M.dayEntries(segments, day, now);
  const same = entries.length === shownEntries.length &&
    entries.every((e, i) => e.type === shownEntries[i].type && (e.end === null) === (shownEntries[i].end === null));
  if (!same) { renderEntries(); return; }
  const items = $('entries').children;
  entries.forEach((e, i) => {
    items[i].querySelector('.entry-dur').textContent = M.formatDuration(e.duration);
  });
}

// ---------- Кнопки ----------

// Кнопки строим заново только при смене состояния, не каждую секунду,
// иначе удержание «Стоп» сбрасывалось бы.
function renderButtons() {
  const box = $('buttons');
  const state = M.dayState(segments, day);
  if (state === M.IDLE || state === M.FINISHED) {
    box.replaceChildren(button('play', 'Старт', 'btn btn-orange btn-wide', () => DB.startSegment(today, Date.now())));
  } else {
    const stop = holdButton('stop', 'Стоп', 'btn btn-orange btn-hold', () => DB.closeDay(today, Date.now()));
    const second = state === M.WORKING
      ? button('cup', 'Пауза', 'btn btn-outline', () => DB.pauseSegment(today, Date.now()))
      : button('cup', 'Закончить паузу', 'btn btn-graphite', () => DB.startSegment(today, Date.now()));
    box.replaceChildren(stop, second);
  }
}

function render() {
  $('title').textContent = M.formatDayTitle(today);
  renderButtons();
  renderEntries();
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

function button(iconName, text, className, action) {
  const b = el('button', className);
  b.type = 'button';
  b.append(icon(iconName), el('span', null, text));
  b.addEventListener('click', () => act(action));
  return b;
}

// Кнопка, которая срабатывает только после удержания HOLD_MS.
// Защита от случайного нажатия в кармане или на ходу.
function holdButton(iconName, text, className, action) {
  const b = el('button', className);
  b.type = 'button';
  b.append(icon(iconName), el('span', null, text));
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

// ---------- Правка и добавление записи ----------

let editing = null; // отрезок, который правим; null — новая запись

// Время из поля ввода → момент. Если минуты не менялись, оставляем исходный момент
// с секундами: иначе простое «Сохранить» без изменений срезало бы секунды и ставило «исправлено».
function readTime(input, previous) {
  if (!input.value) return undefined;
  if (previous != null && input.value === M.formatTime(previous)) return previous;
  return M.timeOnDate(today, input.value);
}

function openEditor(segment) {
  editing = segment;
  const running = segment !== null && segment.end === null;
  $('editor-title').textContent = segment ? 'Изменить запись' : 'Новая запись';
  $('ed-start').value = segment ? M.formatTime(segment.start) : '';
  $('ed-end').value = segment && !running ? M.formatTime(segment.end) : '';
  // У идущего отрезка можно поправить только начало: конец — это «сейчас»
  $('ed-end-field').hidden = running;
  $('ed-running').hidden = !running;
  $('ed-error').textContent = '';
  const del = $('ed-delete');
  del.hidden = segment === null;
  del.classList.remove('armed');
  del.textContent = 'Удалить запись';
  $('editor').showModal();
}

async function saveEditor(event) {
  event.preventDefault();
  const running = editing !== null && editing.end === null;
  const start = readTime($('ed-start'), editing && editing.start);
  const end = running ? null : readTime($('ed-end'), editing && editing.end);
  if (start === undefined || end === undefined) {
    $('ed-error').textContent = running ? 'Укажи время начала.' : 'Укажи начало и конец.';
    return;
  }
  const now = Date.now();
  const problem = M.checkSegment(segments, { id: editing ? editing.id : null, start, end }, now);
  if (problem) {
    $('ed-error').textContent = problem;
    return;
  }
  try {
    if (editing) await DB.updateSegment(today, editing.id, start, end, now);
    else await DB.addSegment(today, start, end, now);
    $('editor').close();
    await refresh();
  } catch (error) {
    console.error(error);
    $('ed-error').textContent = 'Не удалось сохранить. Попробуй ещё раз.';
  }
}

// Удаление в два нажатия: первое спрашивает, второе удаляет.
async function deleteFromEditor() {
  const del = $('ed-delete');
  if (!del.classList.contains('armed')) {
    del.classList.add('armed');
    del.textContent = 'Точно удалить? Нажми ещё раз';
    return;
  }
  try {
    await DB.deleteSegment(today, editing.id);
    expanded.delete(editing.id);
    $('editor').close();
    await refresh();
  } catch (error) {
    console.error(error);
    $('ed-error').textContent = 'Не удалось удалить. Попробуй ещё раз.';
  }
}

$('editor-form').addEventListener('submit', saveEditor);
$('ed-cancel').addEventListener('click', () => $('editor').close());
$('ed-delete').addEventListener('click', deleteFromEditor);
$('add').addEventListener('click', () => openEditor(null));
// Нажатие на затемнённый фон вокруг панели закрывает её
$('editor').addEventListener('click', (event) => {
  if (event.target === $('editor')) $('editor').close();
});

// ---------- Заглушка «Статистики» (до конца этапа 4) ----------

function soon(title) {
  $('soon-title').textContent = title;
  $('soon').showModal();
}
$('tab-stats').addEventListener('click', () => soon('Статистика'));

// ---------- Настройки ----------

// Экран настроек — это запись в истории браузера (pushState).
// Поэтому кнопка «Назад» Android закрывает настройки, а не всё приложение.
function openSettings() {
  fillSettings();
  showSettings(true);
  history.pushState({ screen: 'settings' }, '');
}

function showSettings(open) {
  // Уходим, а курсор ещё в поле нормы: blur() вызовет change — введённое сохранится
  if (!open && document.activeElement === $('set-hours')) $('set-hours').blur();
  $('view-settings').hidden = !open;
  $('view-today').hidden = open;
  $('tabbar').hidden = open;
  window.scrollTo(0, 0);
  if (!open) refresh(); // вернулись — экран «Сегодня» с новой нормой
}

// «‹ Назад» на экране делает то же, что кнопка «Назад» телефона
$('settings-back').addEventListener('click', () => history.back());
window.addEventListener('popstate', () => {
  if (!$('view-settings').hidden) showSettings(false);
});

function fillSettings() {
  $('set-hours').value = M.formatNumber(settings.weeklyHours);
  $('set-hours-error').textContent = '';
  $('set-saved').textContent = '';
  renderDays();
  renderGoalLine(settings);
}

// Кнопки 1–7 для числа рабочих дней
function renderDays() {
  const buttons = [];
  for (let n = 1; n <= 7; n++) {
    const b = el('button', null, String(n));
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(n === settings.workDays));
    b.addEventListener('click', () => saveSettings({ workDays: n }));
    buttons.push(b);
  }
  $('set-days').replaceChildren(...buttons);
}

function renderGoalLine(values) {
  $('set-goal').textContent = M.formatHoursMinutes(M.dayGoal(values));
}

// Сохранить сразу и коротко показать «Сохранено»
let savedTimer = null;
async function saveSettings(changes) {
  try {
    for (const [key, value] of Object.entries(changes)) await DB.saveSetting(key, value);
    settings = { ...settings, ...changes };
    renderDays();
    renderGoalLine(settings);
    $('set-saved').textContent = 'Сохранено';
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { $('set-saved').textContent = ''; }, 1500);
  } catch (error) {
    console.error(error);
    $('set-saved').textContent = 'Не удалось сохранить. Попробуй ещё раз.';
  }
}

const hoursInput = $('set-hours');
// Пока печатаешь — цель дня пересчитывается для подсказки, но ещё не сохраняется
hoursInput.addEventListener('input', () => {
  const hours = M.parseWeeklyHours(hoursInput.value);
  if (hours !== null) renderGoalLine({ ...settings, weeklyHours: hours });
});
// change срабатывает, когда уходишь из поля (или жмёшь «Готово» на клавиатуре)
hoursInput.addEventListener('change', () => {
  const hours = M.parseWeeklyHours(hoursInput.value);
  if (hours === null) {
    $('set-hours-error').textContent = 'Введи число часов от 1 до 80, например 30 или 37,5.';
    renderGoalLine(settings);
    return;
  }
  $('set-hours-error').textContent = '';
  hoursInput.value = M.formatNumber(hours);
  if (hours !== settings.weeklyHours) saveSettings({ weeklyHours: hours });
});
hoursInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') hoursInput.blur();
});
$('settings').addEventListener('click', openSettings);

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
      if (!input.value) {
        $('unclosed-error').textContent = 'Укажи время окончания.';
        return;
      }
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
      const newDay = M.dateKey(Date.now());
      if (newDay !== today) expanded.clear();
      today = newDay;
      await checkUnclosed();
      settings = M.withDefaults(await DB.loadSettings());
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

// ---------- Service Worker ----------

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
