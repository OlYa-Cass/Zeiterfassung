// Выгрузка CSV для работодателя (SPEC §13b).
// Только чистые функции: на входе данные, на выходе текст. Экран и файл — в app.js.
import * as M from './model.js';
import * as W from './week.js';

const HOUR = 3600000;
const TAG = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']; // getDay(): 0 = воскресенье
const HEADER = ['Datum', 'Tag', 'Beginn', 'Ende', 'Pause', 'Arbeitszeit', 'Soll', 'Saldo', 'Bemerkung'];

// Часы для немецкого Excel: два знака и запятая. 7,87 / -0,50
export function decimalHours(ms) {
  const text = (ms / HOUR).toFixed(2);
  return (text === '-0.00' ? '0.00' : text).replace('.', ',');
}

// Одно поле CSV: текст с «;», кавычкой или переносом строки берём в кавычки,
// а кавычки внутри удваиваем. Иначе «;» в заметке разрезал бы строку на лишние колонки.
// (Заметка всегда идёт после «Entschuldigt: », поэтому Excel не примет её за формулу.)
export function csvField(value) {
  const text = String(value);
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Настройки для дня: у закрытой недели — норма, запомненная при закрытии
function settingsFor(key, settings, weeks) {
  const closed = weeks.find((w) => w.week === W.weekStart(key));
  return closed ? { ...settings, weeklyHours: closed.weeklyHours, workWeekdays: closed.workWeekdays } : settings;
}

// Строки таблицы за период [from, to] (обе даты включительно).
// Каждая строка — массив значений; последняя — «Summe».
export function exportRows(from, to, data, settings, today, now) {
  const startDate = W.startDateOf(settings, data.segmentsByDate);
  const rows = [];
  const sum = { pause: 0, work: 0, goal: 0, saldo: 0 };

  for (let key = from; key <= to && key <= today; key = W.addDays(key, 1)) {
    const daySettings = settingsFor(key, settings, data.weeks);
    const segments = M.sortSegments(data.segmentsByDate[key] || []);
    const day = data.daysByDate[key] || null;
    const info = W.dayInfo(key, { segments, day, settings: daySettings, today, startDate, now });

    if (!info.workday && info.worked === 0) continue; // пустой выходной — не нужен

    const { pause } = M.dayTotals(segments, day, now);
    const goal = info.workday && !info.excused ? info.goal : 0;
    const last = segments.at(-1);
    const running = last && last.end === null;

    const notes = [];
    if (info.excused) notes.push(day.note ? `Entschuldigt: ${day.note}` : 'Entschuldigt');
    if (!info.workday) notes.push('Arbeitsfreier Tag');
    if (running) notes.push('läuft noch');

    rows.push([
      M.formatDate(key),
      TAG[W.weekday(key)],
      segments.length ? M.formatTime(segments[0].start) : '',
      segments.length && !running ? M.formatTime(last.end) : '',
      decimalHours(pause),
      decimalHours(info.worked),
      info.counted ? decimalHours(goal) : '',
      info.counted ? decimalHours(info.impact) : '',
      notes.join(', '),
    ]);

    sum.pause += pause;
    sum.work += info.worked;
    if (info.counted) { sum.goal += goal; sum.saldo += info.impact; }
  }

  rows.push(['Summe', '', '', '', decimalHours(sum.pause), decimalHours(sum.work),
    decimalHours(sum.goal), decimalHours(sum.saldo), '']);
  return rows;
}

// Весь файл: заголовок, строки, переносы строк Windows (\r\n) — так ждёт Excel.
// BOM (невидимый знак в начале) добавляется при создании файла: по нему Excel узнаёт UTF-8.
export function buildCsv(from, to, data, settings, today, now) {
  const rows = [HEADER, ...exportRows(from, to, data, settings, today, now)];
  return rows.map((row) => row.map(csvField).join(';')).join('\r\n') + '\r\n';
}

export const fileName = (from, to) => `Arbeitszeit_${from}_bis_${to}.csv`;

// Месяц со сдвигом от сегодняшнего: 0 — этот (по сегодня), -1 — прошлый (целиком).
export function monthRange(today, offset) {
  const d = W.parseDate(today);
  const first = new Date(d.getFullYear(), d.getMonth() + offset, 1, 12);
  const last = new Date(d.getFullYear(), d.getMonth() + offset + 1, 0, 12); // день 0 = последний день прошлого месяца
  const from = M.dateKey(first.getTime());
  const to = M.dateKey(last.getTime());
  return [from, to > today ? today : to];
}
