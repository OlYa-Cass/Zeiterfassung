// Неделя и сальдо: только «чистые» функции, как в model.js.
// Даты везде — строки 'ГГГГ-ММ-ДД' (ключи дней), время — миллисекунды.
import { dayTotals, dayState, dayGoal, FINISHED } from './model.js';

const HOUR = 3600000;

// ---------- Даты ----------

// 'ГГГГ-ММ-ДД' → Date в 12:00 по местному времени.
// Полдень — защита от перевода часов: в 00:00 сдвиг на час мог бы увести на соседний день.
export function parseDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

function toKey(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(key, n) {
  const d = parseDate(key);
  d.setDate(d.getDate() + n); // JS сам перейдёт через конец месяца и года
  return toKey(d);
}

// День недели как в JS: 0 — воскресенье … 6 — суббота
export const weekday = (key) => parseDate(key).getDay();

// Понедельник недели, в которой лежит день
export function weekStart(key) {
  const shift = (weekday(key) + 6) % 7; // сколько дней прошло с понедельника
  return addDays(key, -shift);
}

// Семь дней недели, с понедельника
export function weekDates(monday) {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

// Номер недели по ISO 8601: неделя принадлежит году, в котором лежит её четверг;
// неделя 1 — та, где 4 января.
export function isoWeek(key) {
  const thursday = parseDate(addDays(weekStart(key), 3));
  const jan4 = new Date(thursday.getFullYear(), 0, 4, 12);
  const week1Monday = parseDate(weekStart(toKey(jan4)));
  return 1 + Math.round((thursday - week1Monday) / (7 * 24 * HOUR));
}

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS_GENITIVE = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']; // с понедельника

// 'Декабрь, неделя 51'; на стыке месяцев — 'Декабрь – январь, неделя 1'
export function weekTitle(monday) {
  const first = parseDate(monday).getMonth();
  const last = parseDate(addDays(monday, 6)).getMonth();
  const months = first === last ? MONTHS[first] : `${MONTHS[first]} – ${MONTHS[last].toLowerCase()}`;
  return `${months}, неделя ${isoWeek(monday)}`;
}

// '2026-12-16' → '16 декабря 2026'
export function longDate(key) {
  const d = parseDate(key);
  return `${d.getDate()} ${MONTHS_GENITIVE[d.getMonth()]} ${d.getFullYear()}`;
}

// ---------- Сальдо ----------

export function isWorkday(key, settings) {
  return settings.workWeekdays.includes(weekday(key));
}

// Дата начала учёта: из настроек, иначе день первой записи, иначе null (записей нет).
export function startDateOf(settings, segmentsByDate) {
  if (settings.startDate) return settings.startDate;
  const dates = Object.keys(segmentsByDate).filter((d) => segmentsByDate[d].length > 0).sort();
  return dates[0] || null;
}

// Всё о дне для статистики.
// ctx: { segments, day, settings, today, startDate, now }
// counted = false — день не влияет на сальдо (будущий, до начала учёта, сегодня до «Стоп»).
export function dayInfo(key, ctx) {
  const { segments = [], day, settings, today, startDate, now } = ctx;
  const worked = dayTotals(segments, day, now).work;
  const workday = isWorkday(key, settings);
  const excused = Boolean(workday && day && day.excused);
  const goal = dayGoal(settings);
  const isToday = key === today;
  const future = key > today;

  let counted = !future && startDate !== null && key >= startDate;
  if (isToday && dayState(segments, day) !== FINISHED) counted = false;

  // Влияние на сальдо — таблица из SPEC, раздел 5
  let impact = 0;
  if (counted) {
    if (!workday) impact = worked;      // выходной: всё отработанное — в плюс
    else if (excused) impact = 0;       // уважительная причина — день нейтральный
    else impact = worked - goal;        // рабочий день, в том числе пустой: −цель
  }

  // Как рисовать столбик
  let kind;
  if (future) kind = 'future';
  else if (excused) kind = 'excused';
  else if (!workday) kind = worked > 0 ? 'weekend-work' : 'weekend';
  else if (worked === 0) kind = 'empty';
  else kind = worked >= goal ? 'done' : 'short';

  return { date: key, worked, goal, workday, excused, today: isToday, future, counted, impact, kind };
}

// Неделя целиком: дни, отработано всего, сальдо (сумма влияний).
// data: { segmentsByDate, daysByDate }
export function weekInfo(monday, data, settings, today, now) {
  const startDate = startDateOf(settings, data.segmentsByDate);
  const days = weekDates(monday).map((key) => dayInfo(key, {
    segments: data.segmentsByDate[key], day: data.daysByDate[key], settings, today, startDate, now,
  }));
  return {
    monday,
    days,
    work: days.reduce((sum, d) => sum + d.worked, 0),
    balance: days.reduce((sum, d) => sum + d.impact, 0),
  };
}

// Закрыть неделю можно, когда она прошла: её воскресенье раньше сегодняшнего дня.
export const canCloseWeek = (monday, today) => addDays(monday, 6) < today;

// Общее сальдо = стартовый баланс + сальдо закрытых недель (как их запомнили при закрытии)
export function overallBalance(settings, weeks) {
  return settings.startBalance * HOUR + weeks.reduce((sum, w) => sum + w.balance, 0);
}

// Граница шкалы общего сальдо в часах: ±20, а если не помещается — с запасом до кратного 10.
export function scaleBound(ms) {
  const hours = Math.abs(ms) / HOUR;
  return hours <= 20 ? 20 : Math.ceil(hours / 10) * 10;
}

// ---------- Форматы ----------

// Десятичные часы с округлением до 0,1: 23400000 → '6,5'; 0 → '0'
export function formatHours(ms) {
  const h = Math.round((Math.abs(ms) / HOUR) * 10) / 10;
  return String(h).replace('.', ',');
}

// Сальдо со значком: плюс △, минус ▽. '△ 1,5 ч', '▽ 2,5 ч', '0 ч'
export function formatSaldo(ms) {
  const text = formatHours(ms);
  if (text === '0') return '0 ч';
  return `${ms > 0 ? '△' : '▽'} ${text} ч`;
}
