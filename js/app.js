// Главный скрипт: экраны, кнопки таймера, правка записей, настройки.
// Расчёты — в model.js и week.js, база — в db.js, экран «Статистика» — в stats.js.
import * as M from './model.js';
import * as W from './week.js';
import * as DB from './db.js';
import { $, el, icon, EntryList, expanded } from './ui.js';
import { createStats } from './stats.js';
import * as CSV from './csv.js';
import * as BK from './backup.js';
import { t, setLang, getLang, applyStatic, LANGS } from './i18n.js';

// ---- Язык ----
// Язык хранится в настройках (база), а копия — в localStorage: база открывается
// не мгновенно, и без копии при запуске на долю секунды мелькал бы русский текст.
const LANG_KEY = 'zeiterfassung-lang';

// Включить язык: словарь, надписи в HTML, копия в localStorage. true — если язык сменился.
function useLang(code) {
  const before = getLang();
  setLang(code);
  localStorage.setItem(LANG_KEY, getLang());
  applyStatic();
  return getLang() !== before;
}
useLang(localStorage.getItem(LANG_KEY) || 'ru');

const HOLD_MS = 1000; // «Стоп» нужно удерживать 1 секунду

// Текущее состояние. Источник правды — база; это лишь её копия для показа.
let today = M.dateKey(Date.now());
let data = { segmentsByDate: {}, daysByDate: {}, weeks: [] }; // всё из базы
let settings = M.withDefaults({});  // норма и прочее: пока не прочитали — по умолчанию
let view = 'today';                 // какой экран открыт: 'today' или 'stats'
let busy = false;                   // пока идёт запись в базу, новые нажатия игнорируем

// Записи и день СЕГОДНЯ — их показывает экран «Сегодня»
const todaySegments = () => data.segmentsByDate[today] || [];
const todayDay = () => data.daysByDate[today] || null;

const todayList = new EntryList($('entries'), $('no-entries'), (seg) => openEditor(seg, today));
const stats = createStats({
  getState: () => ({ data, settings, today }),
  openEditor: (seg, date) => openEditor(seg, date),
  act: (action) => act(action),
});

// Длина дуги кольца в процентах (0…100). При нуле дугу прячем.
function setRing(ring, fraction) {
  const p = Math.min(1, Math.max(0, fraction)) * 100;
  ring.style.strokeDasharray = `${p} 100`;
  ring.classList.toggle('ring-empty', p === 0);
}

// ================= Экран «Сегодня» =================

// То, что меняется каждую секунду
function renderNumbers() {
  const now = Date.now();
  const segments = todaySegments();
  const day = todayDay();
  const state = M.dayState(segments, day);
  const { work, pause } = M.dayTotals(segments, day, now);
  const goal = M.dayGoal(settings);

  const clock = $('clock');
  clock.textContent = M.formatClock(work);
  clock.classList.toggle('clock-frozen', state === M.PAUSED);
  clock.classList.toggle('clock-long', work > M.LONG_SHIFT);

  // В выходной цели нет: всё отработанное идёт в плюс
  if (!W.isWorkday(today, settings)) $('goal').textContent = t('weekendGoal');
  else if (work < goal) $('goal').textContent = t('goal', M.formatHoursMinutes(goal));
  else $('goal').textContent = t('overGoal', M.formatHoursMinutes(work - goal));

  // Набранное кольцо остаётся полным, время идёт дальше.
  // В выходной кольцо — ориентир относительно обычной цели дня.
  setRing($('ring-work'), work / goal);
  setRing($('ring-pause'), pause / M.pauseRequired(work));

  $('work-sum').textContent = M.formatDuration(work);
  $('pause-sum').textContent = M.formatDuration(pause);

  // Подсказку о перерыве показываем, пока день идёт
  const warning = state === M.WORKING || state === M.PAUSED ? M.pauseWarning(work, pause) : null;
  $('warning').textContent = warning || '';

  todayList.update(M.dayEntries(segments, day, now));
}

// Кнопки строим заново только при смене состояния, не каждую секунду,
// иначе удержание «Стоп» сбрасывалось бы.
function renderButtons() {
  const box = $('buttons');
  const state = M.dayState(todaySegments(), todayDay());
  if (state === M.IDLE || state === M.FINISHED) {
    box.replaceChildren(button('play', t('btnStart'), 'btn btn-orange btn-wide', () => DB.startSegment(today, Date.now())));
  } else {
    const stop = holdButton('stop', t('btnStop'), 'btn btn-orange btn-hold', () => DB.closeDay(today, Date.now()));
    const second = state === M.WORKING
      ? button('cup', t('btnPause'), 'btn btn-outline', () => DB.pauseSegment(today, Date.now()))
      : button('cup', t('btnEndPause'), 'btn btn-graphite', () => DB.startSegment(today, Date.now()));
    box.replaceChildren(stop, second);
  }
}

function renderToday() {
  $('title').textContent = M.formatDayTitle(today);
  renderButtons();
  todayList.render(M.dayEntries(todaySegments(), todayDay(), Date.now()));
  renderNumbers();
  renderBackupHint();
}

// ================= Действия =================

function showError(text) {
  if (view === 'stats') $('st-day-hint').textContent = text;
  else $('error').textContent = text;
}

// Выполнить действие с базой и перерисовать экран. Ошибку показываем, а не теряем молча.
async function act(action) {
  if (busy) return;
  busy = true;
  $('error').textContent = '';
  try {
    await action();
  } catch (error) {
    console.error(error);
    showError(t('saveFailed'));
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

// Удержание: кнопка срабатывает, только если держать её ms миллисекунд.
// Защита от случайного нажатия — в кармане, на ходу или по ошибке.
// Полоса заполнения — в CSS (класс btn-hold, длительность — переменная --hold).
// onDone — удержал до конца; onCancel — отпустил раньше.
function attachHold(b, ms, onDone, onCancel) {
  b.style.setProperty('--hold', `${ms}ms`);
  let timer = null;

  const cancel = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    b.classList.remove('holding');
    onCancel();
  };

  // pointer* — общие события для пальца и мыши
  b.addEventListener('pointerdown', () => {
    b.classList.add('holding'); // CSS запускает заполнение полосы
    timer = setTimeout(() => {
      timer = null;
      b.classList.remove('holding');
      onDone();
    }, ms);
  });
  b.addEventListener('pointerup', cancel);
  b.addEventListener('pointerleave', cancel);
  b.addEventListener('pointercancel', cancel);
  b.addEventListener('contextmenu', (e) => e.preventDefault()); // меню долгого нажатия Android
}

// «Стоп» — удержание HOLD_MS
function holdButton(iconName, text, className, action) {
  const b = el('button', className);
  b.type = 'button';
  b.append(icon(iconName), el('span', null, text));
  b.addEventListener('pointerdown', () => { $('hint').textContent = ''; });
  attachHold(b, HOLD_MS, () => act(action), () => { $('hint').textContent = t('holdHint'); });
  return b;
}

// ================= Правка и добавление записи (любой день) =================

let editing = null;     // отрезок, который правим; null — новая запись
let editorDate = today; // день, к которому относится запись

// Время из поля ввода → момент. Если минуты не менялись, оставляем исходный момент
// с секундами: иначе простое «Сохранить» без изменений срезало бы секунды и ставило «исправлено».
function readTime(input, previous) {
  if (!input.value) return undefined;
  if (previous != null && input.value === M.formatTime(previous)) return previous;
  return M.timeOnDate(editorDate, input.value);
}

function openEditor(segment, date) {
  editing = segment;
  editorDate = date;
  const running = segment !== null && segment.end === null;
  $('editor-title').textContent = segment ? t('editEntry') : t('newEntry');
  $('ed-start').value = segment ? M.formatTime(segment.start) : '';
  $('ed-end').value = segment && !running ? M.formatTime(segment.end) : '';
  // У идущего отрезка можно поправить только начало: конец — это «сейчас»
  $('ed-end-field').hidden = running;
  $('ed-running').hidden = !running;
  $('ed-error').textContent = '';
  const del = $('ed-delete');
  del.hidden = segment === null;
  del.classList.remove('armed');
  del.textContent = t('deleteEntry');
  $('editor').showModal();
}

async function saveEditor(event) {
  event.preventDefault();
  const running = editing !== null && editing.end === null;
  const start = readTime($('ed-start'), editing && editing.start);
  const end = running ? null : readTime($('ed-end'), editing && editing.end);
  if (start === undefined || end === undefined) {
    $('ed-error').textContent = running ? t('needStart') : t('needStartEnd');
    return;
  }
  const now = Date.now();
  const segments = data.segmentsByDate[editorDate] || [];
  const problem = M.checkSegment(segments, { id: editing ? editing.id : null, start, end }, now);
  if (problem) {
    $('ed-error').textContent = problem;
    return;
  }
  try {
    if (editing) await DB.updateSegment(editorDate, editing.id, start, end, now);
    else await DB.addSegment(editorDate, start, end, now);
    $('editor').close();
    await refresh();
  } catch (error) {
    console.error(error);
    $('ed-error').textContent = t('saveFailed');
  }
}

// Удаление в два нажатия: первое спрашивает, второе удаляет.
async function deleteFromEditor() {
  const del = $('ed-delete');
  if (!del.classList.contains('armed')) {
    del.classList.add('armed');
    del.textContent = t('confirmDelete');
    return;
  }
  try {
    await DB.deleteSegment(editorDate, editing.id);
    expanded.delete(editing.id);
    $('editor').close();
    await refresh();
  } catch (error) {
    console.error(error);
    $('ed-error').textContent = t('deleteFailed');
  }
}

$('editor-form').addEventListener('submit', saveEditor);
$('ed-cancel').addEventListener('click', () => $('editor').close());
$('ed-delete').addEventListener('click', deleteFromEditor);
$('add').addEventListener('click', () => openEditor(null, today));
// Нажатие на затемнённый фон вокруг панели закрывает её
$('editor').addEventListener('click', (event) => {
  if (event.target === $('editor')) $('editor').close();
});

// ================= Экраны: «Сегодня» ↔ «Статистика» =================

function showView(name) {
  view = name;
  $('view-today').hidden = name !== 'today';
  $('view-stats').hidden = name !== 'stats';
  $('tab-today').classList.toggle('tab-active', name === 'today');
  $('tab-stats').classList.toggle('tab-active', name === 'stats');
  if (name === 'today') { $('tab-today').setAttribute('aria-current', 'page'); $('tab-stats').removeAttribute('aria-current'); }
  else { $('tab-stats').setAttribute('aria-current', 'page'); $('tab-today').removeAttribute('aria-current'); }
  window.scrollTo(0, 0);
  if (name === 'stats') stats.open(); else renderToday();
}

$('tab-today').addEventListener('click', () => showView('today'));
$('tab-stats').addEventListener('click', () => showView('stats'));

// Свайп влево-вправо переключает экраны (недели — только стрелками).
// Не срабатывает в настройках, в открытых окнах, на «Стоп» и в полях ввода.
let touch = null;
document.addEventListener('touchstart', (event) => {
  const blocked = event.touches.length !== 1 || inSubScreen() ||
    document.querySelector('dialog[open]') || event.target.closest('.btn-hold, input');
  touch = blocked ? null : { x: event.touches[0].clientX, y: event.touches[0].clientY };
}, { passive: true });
document.addEventListener('touchend', (event) => {
  if (!touch) return;
  const dx = event.changedTouches[0].clientX - touch.x;
  const dy = event.changedTouches[0].clientY - touch.y;
  touch = null;
  if (Math.abs(dx) < 70 || Math.abs(dx) < 2 * Math.abs(dy)) return; // короткий или вертикальный — не свайп
  if (dx < 0 && view === 'today') showView('stats');
  if (dx > 0 && view === 'stats') showView('today');
}, { passive: true });

// ================= Настройки =================

// Экран настроек — это запись в истории браузера (pushState).
// Поэтому кнопка «Назад» Android закрывает настройки, а не всё приложение.
function openSettings() {
  fillSettings();
  showSettings(true);
  history.pushState({ screen: 'settings' }, '');
}

function showSettings(open) {
  // Уходим, а курсор ещё в поле: blur() вызовет change — введённое сохранится
  if (!open && document.activeElement && document.activeElement.closest('#view-settings')) {
    document.activeElement.blur();
  }
  $('view-settings').hidden = !open;
  $('view-today').hidden = open || view !== 'today';
  $('view-stats').hidden = open || view !== 'stats';
  $('tabbar').hidden = open;
  window.scrollTo(0, 0);
  if (!open) refresh(); // вернулись — экран с новыми настройками
}

// «‹ Назад» на экране делает то же, что кнопка «Назад» телефона
$('settings-back').addEventListener('click', () => history.back());
window.addEventListener('popstate', () => {
  if (!$('view-help').hidden) showHelp(false); // из справки «Назад» ведёт в настройки
  else if (!$('view-settings').hidden) showSettings(false);
});
document.querySelectorAll('.js-settings').forEach((b) => b.addEventListener('click', openSettings));

// Открыт ли экран поверх основных: настройки или справка. Тогда свайп и ежесекундное
// обновление не нужны, а поля настроек нельзя перезаписывать, пока в них печатают.
const inSubScreen = () => !$('view-settings').hidden || !$('view-help').hidden;

// ---- Справка «Как пользоваться» ----
// Ещё один уровень вглубь: тоже запись в истории, «Назад» возвращает в настройки.
function renderHelp() {
  $('help-list').replaceChildren(...t('help').map(([title, text]) => {
    const item = el('article', 'help-item');
    item.append(el('h2', null, title), el('p', null, text));
    return item;
  }));
}

function showHelp(open) {
  if (open) renderHelp(); // язык мог смениться — собираем заново
  $('view-help').hidden = !open;
  $('view-settings').hidden = open;
  window.scrollTo(0, 0);
}

$('open-help').addEventListener('click', () => {
  showHelp(true);
  history.pushState({ screen: 'help' }, '');
});
$('help-back').addEventListener('click', () => history.back());

function fillSettings() {
  $('set-hours').value = M.formatNumber(settings.weeklyHours);
  $('set-balance').value = M.formatNumber(settings.startBalance);
  ['set-hours-error', 'set-days-error', 'set-balance-error', 'set-saved', 'set-saved-2', 'set-saved-lang', 'bk-error', 'bk-saved', 'wipe-saved']
    .forEach((id) => { $(id).textContent = ''; });
  renderLang();
  renderDays();
  renderGoalLine(settings);
  renderStartHint();
  fillExport();
  renderBackup();
}

// Язык: две кнопки, выбранная — оранжевая. Названия языков всегда на своём языке.
function renderLang() {
  $('set-lang').replaceChildren(...LANGS.map(([code, name]) => {
    const b = el('button', null, name);
    b.type = 'button';
    b.lang = code;
    b.setAttribute('aria-pressed', String(getLang() === code));
    b.addEventListener('click', async () => {
      if (getLang() === code) return;
      await saveSettings({ lang: code }, 'set-saved-lang');
      useLang(code);
      stats.relabel();
      fillSettings(); // переписать всё, что в настройках собрано кодом
      $('set-saved-lang').textContent = t('saved');
    });
    return b;
  }));
}

// Кнопки Пн–Вс: каждую можно включить или выключить
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];
function renderDays() {
  $('set-days').replaceChildren(...MONDAY_FIRST.map((wd, i) => {
    const b = el('button', null, W.weekdayShort()[i]);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(settings.workWeekdays.includes(wd)));
    b.addEventListener('click', () => toggleDay(wd));
    return b;
  }));
}

function toggleDay(wd) {
  const on = settings.workWeekdays.includes(wd);
  const next = MONDAY_FIRST.filter((d) => (d === wd ? !on : settings.workWeekdays.includes(d)));
  if (next.length === 0) {
    $('set-days-error').textContent = t('needWorkday');
    return;
  }
  $('set-days-error').textContent = '';
  saveSettings({ workWeekdays: next }, 'set-saved');
}

function renderGoalLine(values) {
  const n = values.workWeekdays.length;
  $('set-goal').textContent = t('goalLine', { time: M.formatHoursMinutes(M.dayGoal(values)), n });
}

function renderStartHint() {
  const first = W.startDateOf({ ...settings, startDate: null }, data.segmentsByDate);
  $('set-start-hint').textContent = settings.startDate
    ? t('startHintSet')
    : t('startHintAuto', first ? M.formatDate(first) : null);
  $('set-start-reset').hidden = !settings.startDate;
  // Пустое поле даты показало бы системную подсказку на языке телефона (TT.MM.JJJJ).
  // Поэтому, пока дата не выбрана, показываем в нём первую запись — серым.
  const input = $('set-start');
  if (document.activeElement !== input) input.value = settings.startDate || first || '';
  input.classList.toggle('date-auto', !settings.startDate);
}

// Сохранить сразу и коротко показать «Сохранено» в нужной карточке
let savedTimer = null;
async function saveSettings(changes, flashId) {
  try {
    for (const [key, value] of Object.entries(changes)) await DB.saveSetting(key, value);
    settings = { ...settings, ...changes };
    renderDays();
    renderGoalLine(settings);
    renderStartHint();
    $(flashId).textContent = t('saved');
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { $(flashId).textContent = ''; }, 1500);
  } catch (error) {
    console.error(error);
    $(flashId).textContent = t('saveFailed');
  }
}

// Числовое поле: проверка и сохранение, когда уходишь из поля (событие change)
function numberSetting(inputId, errorId, parse, key, errorKey, flashId) {
  const input = $(inputId);
  input.addEventListener('change', () => {
    const value = parse(input.value);
    if (value === null) {
      $(errorId).textContent = t(errorKey);
      renderGoalLine(settings);
      return;
    }
    $(errorId).textContent = '';
    input.value = M.formatNumber(value);
    if (value !== settings[key]) saveSettings({ [key]: value }, flashId);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });
}

numberSetting('set-hours', 'set-hours-error', M.parseWeeklyHours, 'weeklyHours',
  'hoursError', 'set-saved');
numberSetting('set-balance', 'set-balance-error', M.parseBalance, 'startBalance',
  'balanceError', 'set-saved-2');

// Пока печатаешь норму — цель дня пересчитывается для подсказки, но ещё не сохраняется
$('set-hours').addEventListener('input', () => {
  const hours = M.parseWeeklyHours($('set-hours').value);
  if (hours !== null) renderGoalLine({ ...settings, weeklyHours: hours });
});

$('set-start').addEventListener('change', () => {
  saveSettings({ startDate: $('set-start').value || null }, 'set-saved-2');
});
$('set-start-reset').addEventListener('click', () => {
  $('set-start').value = '';
  saveSettings({ startDate: null }, 'set-saved-2');
});

// ================= Выгрузка CSV =================

function setPeriod([from, to]) {
  $('ex-from').value = from;
  $('ex-to').value = to;
  $('ex-error').textContent = '';
}

function fillExport() {
  $('ex-from').max = $('ex-to').max = today;
  setPeriod(CSV.monthRange(today, -1)); // по умолчанию — прошлый месяц
}

$('ex-last').addEventListener('click', () => setPeriod(CSV.monthRange(today, -1)));
$('ex-this').addEventListener('click', () => setPeriod(CSV.monthRange(today, 0)));

// Собрать файл за выбранный период; при ошибке в датах — показать её и вернуть null
async function makeFile() {
  const from = $('ex-from').value;
  const to = $('ex-to').value;
  let problem = '';
  if (!from || !to) problem = t('needBothDates');
  else if (from > to) problem = t('fromAfterTo');
  else if (to > today) problem = t('toFuture');
  $('ex-error').textContent = problem;
  if (problem) return null;

  const all = await DB.loadEverything(); // свежие данные из базы
  const text = CSV.buildCsv(from, to, all, M.withDefaults(all.settings), today, Date.now());
  // '﻿' — BOM: по нему Excel понимает, что файл в UTF-8 (иначе кириллица и ä сломаются)
  return new File(['﻿' + text], CSV.fileName(from, to), { type: 'text/csv' });
}

fileButtons('ex', makeFile);

// ================= Файлы: «Поделиться» и «Скачать» (для CSV и для копии) =================

// Может ли телефон поделиться файлом такого типа. Chrome на Android делится не любыми
// файлами, а только из своего списка (CSV, TXT, PDF, картинки…), поэтому проверяем заранее.
function canShareType(name, type) {
  return Boolean(navigator.canShare && navigator.canShare({ files: [new File([''], name, { type })] }));
}

// «Поделиться» — системное меню Android (почта, мессенджеры, Drive).
// true — файл отдан; false — человек закрыл меню, ничего не выбрав (это не ошибка).
async function shareFile(file) {
  try {
    await navigator.share({ files: [file], title: file.name });
    return true;
  } catch (error) {
    if (error.name === 'AbortError') return false;
    throw error;
  }
}

// «Скачать» — временная ссылка на файл в памяти и «нажатие» на неё
function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = el('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000); // освободить память чуть позже
}

// Подключить пару кнопок {prefix}-share / {prefix}-download.
// make(forShare) собирает файл (или null, если сообщение об ошибке уже показано);
// done() — что сделать после успешной отдачи файла.
function fileButtons(prefix, make, canShare = () => canShareType('probe.csv', 'text/csv'), done = () => {}) {
  const error = $(`${prefix}-error`);
  $(`${prefix}-share`).hidden = !canShare();
  $(`${prefix}-share`).addEventListener('click', async () => {
    try {
      const file = await make(true);
      if (file && await shareFile(file)) await done();
    } catch (e) {
      console.error(e);
      error.textContent = t('shareFailed');
    }
  });
  $(`${prefix}-download`).addEventListener('click', async () => {
    try {
      const file = await make(false);
      if (!file) return;
      downloadFile(file);
      await done();
    } catch (e) {
      console.error(e);
      error.textContent = t('fileFailed');
    }
  });
}

// ================= Резервная копия =================

const BACKUP_JSON = 'application/json';
// Если .json делиться нельзя, через «Поделиться» отдаём ту же копию как .txt
const shareJson = () => canShareType('probe.json', BACKUP_JSON);
const shareAny = () => shareJson() || canShareType('probe.txt', 'text/plain');

async function makeBackupFile(forShare) {
  $('bk-error').textContent = '';
  const now = Date.now();
  const text = JSON.stringify(BK.makeBackup(await DB.dumpAll(), now));
  const name = BK.backupFileName(now);
  if (forShare && !shareJson()) return new File([text], name.replace(/\.json$/, '.txt'), { type: 'text/plain' });
  return new File([text], name, { type: BACKUP_JSON });
}

// Копия отдана — запомнить дату (это настройка телефона, в файл копии она не попадает)
async function backupDone() {
  await saveSettings({ lastBackup: Date.now() }, 'bk-saved');
  renderBackup();
}

fileButtons('bk', makeBackupFile, shareAny, backupDone);

// Сколько дней без копии (или null) — для настроек и для «Сегодня»
const backupDueDays = () => BK.backupDue(settings.lastBackup, data.segmentsByDate, today);

function renderBackup() {
  $('bk-last').textContent = settings.lastBackup
    ? t('lastBackup', `${M.formatDate(M.dateKey(settings.lastBackup))} ${M.formatTime(settings.lastBackup)}`)
    : t('noBackup');
  const due = backupDueDays();
  $('bk-due').textContent = due ? t('backupDue', due) : '';
}

function renderBackupHint() {
  const due = backupDueDays();
  const hint = $('backup-hint');
  hint.hidden = !due;
  hint.textContent = due ? t('backupHint', due) : '';
}

// Напоминание на «Сегодня» → настройки, сразу к карточке копии
$('backup-hint').addEventListener('click', () => {
  openSettings();
  $('backup-card').scrollIntoView();
});

// Восстановление: выбрать файл → проверить → спросить → заменить всё
let pendingBackup = null;
$('bk-restore').addEventListener('click', () => {
  $('bk-error').textContent = '';
  $('bk-file').value = ''; // чтобы тот же файл можно было выбрать ещё раз
  $('bk-file').click();
});

$('bk-file').addEventListener('change', async () => {
  const file = $('bk-file').files[0];
  if (!file) return;
  const { backup, error } = BK.parseBackup(await file.text());
  if (error) {
    $('bk-error').textContent = error;
    return;
  }
  pendingBackup = backup;
  const info = BK.describeBackup(backup);
  $('rs-created').textContent = info.created;
  $('rs-days').textContent = info.days;
  $('rs-error').textContent = '';
  $('restore').showModal();
});

$('rs-confirm').addEventListener('click', async () => {
  try {
    await DB.replaceAll(pendingBackup);
    pendingBackup = null;
    $('restore').close();
    expanded.clear();
    await refresh();            // перечитать базу: новые записи и настройки
    fillSettings();             // и показать их в настройках
    clearTimeout(savedTimer);   // иначе таймер от прежнего «Сохранено» сотрёт и эту надпись
    $('bk-saved').textContent = t('restored');
  } catch (error) {
    console.error(error);
    $('rs-error').textContent = t('restoreFailed');
  }
});

// ================= Удалить все данные =================
// Перед первым настоящим учётом: стереть тестовые записи. Только база Zeiterfassung —
// данные других сайтов на том же адресе (olya-cass.github.io) не трогаем.

$('wipe').addEventListener('click', () => {
  $('wipe-error').textContent = '';
  $('wipe-dialog').showModal();
});

// «Удалить» срабатывает только после удержания 3 секунды (решение 16.12.2026: защита от случайности).
// Отпустил раньше — подсказка под кнопкой становится заметнее.
attachHold($('wipe-confirm'), 3000, wipeEverything, () => $('wipe-hint').classList.add('note-warning'));
$('wipe').addEventListener('click', () => $('wipe-hint').classList.remove('note-warning'));

async function wipeEverything() {
  try {
    await DB.wipeAll();
    $('wipe-dialog').close();
    expanded.clear();
    await refresh();
    fillSettings();
    clearTimeout(savedTimer);
    $('wipe-saved').textContent = t('wiped');
  } catch (error) {
    console.error(error);
    $('wipe-error').textContent = t('wipeFailed');
  }
}

// ================= Незакрытая смена =================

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
    ? t('unclosedYesterday')
    : t('unclosedDate', M.formatDate(date));
  $('unclosed-info').textContent = working
    ? t('unclosedWorking', M.formatTime(last.start))
    : t('unclosedPaused', M.formatTime(last.end));
  input.value = working ? '' : M.formatTime(last.end);
  $('unclosed-error').textContent = '';

  return new Promise((resolve) => {
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (!input.value) {
        $('unclosed-error').textContent = t('needEndTime');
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
        $('unclosed-error').textContent = t('saveFailed');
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

// ================= Обновление =================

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
      const all = await DB.loadEverything();
      data = all;
      settings = M.withDefaults(all.settings);
      if (useLang(settings.lang || 'ru')) stats.relabel(); // язык мог прийти из восстановленной копии
      if (inSubScreen()) return; // в настройках поля не трогаем: там печатают
      if (view === 'stats') stats.render(); else renderToday();
    })().catch((error) => {
      console.error(error);
      showError(t('loadFailed'));
    }).finally(() => { refreshing = null; });
  }
  return refreshing;
}

// Каждую секунду: обновить цифры. Если наступили новые сутки — полное обновление.
setInterval(() => {
  if (refreshing || inSubScreen()) return;
  if (M.dateKey(Date.now()) !== today) refresh();
  else if (view === 'stats') stats.tick();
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

// ================= Service Worker =================

// Спрашиваем у активного Service Worker номер версии.
// MessageChannel — «труба» с двумя концами: один отдаём SW, на другом ждём ответ.
function askVersion(worker) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (event) => resolve(event.data);
    worker.postMessage('GET_VERSION', [channel.port2]);
  });
}

// ---- Обновление ----
// Как приходит новая версия:
// 1. Браузер при открытии сверяет sw.js с сервером. Файл изменился (новый VERSION) —
//    новая версия SW скачивает все файлы в свой кэш (install) и ЖДЁТ (waiting):
//    сейчас приложением управляет старая.
// 2. Мы замечаем ждущую версию и показываем полоску «Доступна новая версия».
// 3. «Обновить» → ждущей версии сообщение SKIP_WAITING → она становится главной →
//    событие controllerchange → перезагружаем страницу, и она открывается с новыми файлами.
// Данные при этом не теряются: они в IndexedDB, а не на странице.

let waitingWorker = null;
let updateLater = false; // «Позже» — до следующего открытия приложения

function showUpdate(worker) {
  waitingWorker = worker;
  // Номер новой версии — у неё самой: она уже скачана и отвечает на GET_VERSION
  askVersion(worker).then((version) => { $('update-version').textContent = version; });
  if (updateLater) return;
  $('update-bar').hidden = false;
  document.body.classList.add('has-update');
}

function hideUpdate() {
  $('update-bar').hidden = true;
  document.body.classList.remove('has-update');
}

$('update-later').addEventListener('click', () => {
  updateLater = true;
  hideUpdate();
});

let reloading = false;
$('update-now').addEventListener('click', () => {
  if (!waitingWorker) return;
  reloading = true;
  $('update-now').disabled = true;
  waitingWorker.postMessage('SKIP_WAITING');
});

function watchForUpdates(registration) {
  // Новая версия уже скачана и ждёт (например, скачалась в прошлый раз)
  if (registration.waiting && navigator.serviceWorker.controller) showUpdate(registration.waiting);
  // Новая версия начала скачиваться — ждём, когда закончит
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker.addEventListener('statechange', () => {
      // controller есть — значит, это обновление, а не самая первая установка
      if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdate(worker);
    });
  });
  // Приложение на телефоне часто не закрывают, а сворачивают. Поэтому проверяем
  // обновление и при каждом возвращении в приложение, а не только при запуске.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => {}); // без сети — не страшно
  });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) location.reload(); // перезагружаемся, только если просили сами
  });
  // Путь относительный: на GitHub Pages приложение живёт в подпапке /Zeiterfassung/
  navigator.serviceWorker.register('./sw.js')
    .then((registration) => {
      watchForUpdates(registration);
      return navigator.serviceWorker.ready; // ждём, пока SW станет активным
    })
    .then((registration) => askVersion(registration.active))
    .then((version) => { $('version').textContent = version; })
    .catch((error) => console.error('Service Worker не зарегистрирован:', error));
}
