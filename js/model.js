// Модель рабочего дня: только «чистые» функции.
// Они ничего не читают из базы и не трогают страницу — получают данные и возвращают результат.
// Поэтому их легко проверять тестами (tests/test.html).

// Состояния дня
export const IDLE = 'idle';         // ещё не начал
export const WORKING = 'working';   // работаю
export const PAUSED = 'paused';     // на паузе
export const FINISHED = 'finished'; // день закончен

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const pad = (n) => String(n).padStart(2, '0');

// ---- Настройки нормы ----

// Значения по умолчанию: действуют, пока в настройках ничего не сохранено.
// workWeekdays — номера дней недели как в JS: 0 — воскресенье, 1 — понедельник … 6 — суббота.
// startDate: null — учёт с первой записи.
export const DEFAULT_SETTINGS = { weeklyHours: 30, workWeekdays: [1, 2, 3, 4, 5], startBalance: 0, startDate: null };

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0]; // порядок дней недели у нас: с понедельника

// Сохранённые настройки поверх значений по умолчанию.
export function withDefaults(saved) {
  const settings = { ...DEFAULT_SETTINGS, ...saved };
  // Шаг 1 этапа 4 хранил только ЧИСЛО дней (workDays). Превращаем его в первые N дней
  // с понедельника, если дни недели ещё не выбраны.
  if (!saved.workWeekdays && typeof saved.workDays === 'number') {
    settings.workWeekdays = MONDAY_FIRST.slice(0, saved.workDays);
  }
  delete settings.workDays;
  return settings;
}

// Цель дня = недельная норма / число рабочих дней (30 ч / 5 = 6 ч), в миллисекундах.
export function dayGoal(settings) {
  return Math.round((settings.weeklyHours / settings.workWeekdays.length) * HOUR);
}

// Текст «Стартовый баланс» → часы (можно минус и запятую), или null при неверном вводе.
export function parseBalance(text) {
  const clean = String(text).trim().replace(',', '.').replace('−', '-');
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  const hours = Number(clean);
  return Math.abs(hours) <= 1000 ? hours : null;
}

// Текст из поля «Недельная норма» → число часов, или null, если ввод неверный.
// Принимаем и запятую, и точку: '37,5' и '37.5' → 37.5
export function parseWeeklyHours(text) {
  const clean = String(text).trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const hours = Number(clean);
  return hours >= 1 && hours <= 80 ? hours : null;
}

// 37.5 → '37,5'; 30 → '30' (десятичная запятая, как принято у нас)
export function formatNumber(n) {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}
// Дольше этого смена считается слишком длинной: таймер краснеет.
export const LONG_SHIFT = 10 * HOUR;

// Положенный перерыв: 30 мин, после 9 ч работы — 45 мин. Это полный круг внутреннего кольца.
export function pauseRequired(work) {
  return work > 9 * HOUR ? 45 * MINUTE : 30 * MINUTE;
}

// Подсказка о перерыве (время не вычитается, только напоминание) или null.
export function pauseWarning(work, pause) {
  if (work > 9 * HOUR && pause < 45 * MINUTE) {
    return `После 9 ч работы положено 45 мин перерыва. Сейчас: ${formatDuration(pause)}.`;
  }
  if (work > 6 * HOUR && pause < 30 * MINUTE) {
    return `После 6 ч работы положено 30 мин перерыва. Сейчас: ${formatDuration(pause)}.`;
  }
  return null;
}

// Проверка записи при правке и добавлении. Возвращает текст ошибки или null.
// candidate: { id (null — новая запись), start, end (null — отрезок идёт сейчас) }
export function checkSegment(segments, candidate, now) {
  const { id, start, end } = candidate;
  if (end !== null && end <= start) return 'Конец должен быть позже начала.';
  if (start > now || (end !== null && end > now)) return 'Время не может быть позже текущего.';
  const myEnd = end ?? now;
  for (const other of sortSegments(segments)) {
    if (other.id === id) continue;
    const otherEnd = other.end ?? now;
    // Два отрезка пересекаются, если каждый начинается раньше, чем кончается другой
    if (start < otherEnd && other.start < myEnd) {
      const until = other.end === null ? 'сейчас' : formatTime(other.end);
      return `Пересекается с записью ${formatTime(other.start)}–${until}.`;
    }
  }
  return null;
}

// Ключ дня 'ГГГГ-ММ-ДД' по МЕСТНОМУ времени телефона.
// (toISOString() не годится: он даёт дату по Гринвичу, и после полуночи ошибся бы на день.)
export function dateKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Момент времени 'ЧЧ:ММ' в заданный день → миллисекунды.
export function timeOnDate(date, hhmm) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}

// Отрезки по порядку начала (база отдаёт их по id, это не всегда то же самое).
export function sortSegments(segments) {
  return [...segments].sort((a, b) => a.start - b.start);
}

// Состояние дня вычисляется из записей, отдельно оно не хранится.
export function dayState(segments, day) {
  if (segments.length === 0) return IDLE;
  const last = sortSegments(segments).at(-1);
  if (last.end === null) return WORKING;
  if (day && day.closedAt !== null) return FINISHED;
  return PAUSED;
}

// Список для «Записи за день»: рабочие отрезки и паузы между ними.
// end: null у последней записи значит «идёт сейчас».
export function dayEntries(segments, day, now) {
  const sorted = sortSegments(segments);
  const entries = [];
  sorted.forEach((seg, i) => {
    if (i > 0) {
      const prevEnd = sorted[i - 1].end;
      entries.push({ type: 'pause', start: prevEnd, end: seg.start, duration: seg.start - prevEnd });
    }
    const end = seg.end;
    entries.push({ type: 'work', start: seg.start, end, duration: (end ?? now) - seg.start, segment: seg });
  });
  // Хвост-пауза после последнего отрезка
  const state = dayState(segments, day);
  const last = sorted.at(-1);
  if (state === PAUSED) {
    entries.push({ type: 'pause', start: last.end, end: null, duration: now - last.end });
  } else if (state === FINISHED && day.closedAt > last.end) {
    entries.push({ type: 'pause', start: last.end, end: day.closedAt, duration: day.closedAt - last.end });
  }
  return entries;
}

// Итоги дня, накопительно с начала дня.
export function dayTotals(segments, day, now) {
  let work = 0;
  let pause = 0;
  for (const e of dayEntries(segments, day, now)) {
    if (e.type === 'work') work += e.duration; else pause += e.duration;
  }
  return { work, pause };
}

// Прошлые дни, где смена не закрыта («Стоп» не нажат). Самый старый — первым.
// segmentsByDate: { 'ГГГГ-ММ-ДД': [отрезки] }, daysByDate: { 'ГГГГ-ММ-ДД': день }
export function unclosedDays(segmentsByDate, daysByDate, today) {
  return Object.keys(segmentsByDate)
    .filter((date) => date < today) // строки ГГГГ-ММ-ДД сравниваются как даты
    .filter((date) => {
      const state = dayState(segmentsByDate[date], daysByDate[date]);
      return state === WORKING || state === PAUSED;
    })
    .sort();
}

// Проверка времени окончания для незакрытой смены. Возвращает текст ошибки или null.
export function checkClosingTime(segments, ts) {
  const last = sortSegments(segments).at(-1);
  if (last.end === null && ts <= last.start) {
    return `Конец должен быть позже начала работы (${formatTime(last.start)}).`;
  }
  if (last.end !== null && ts < last.end) {
    return `Конец не может быть раньше последней записи (${formatTime(last.end)}).`;
  }
  return null;
}

// ---- Форматы ----

// 5025000 мс → '01:23:45' (таймер)
export function formatClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

// 6600000 мс → '1 ч 50 мин', 3900000 → '1 ч 05 мин', 300000 → '5 мин'
// (минуты отбрасываются вниз, как у таймера)
export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / MINUTE));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} ч ${pad(m)} мин` : `${m} мин`;
}

// Всегда с часами: '8 ч 00 мин', '0 ч 25 мин' (подпись под таймером)
export function formatHoursMinutes(ms) {
  const total = Math.max(0, Math.floor(ms / MINUTE));
  return `${Math.floor(total / 60)} ч ${pad(total % 60)} мин`;
}

const WEEKDAYS = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

// '2026-12-16' → 'Среда, 16.12.2026'
export function formatDayTitle(date) {
  const [y, m, d] = date.split('-').map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${formatDate(date)}`;
}

// момент → '08:05'
export function formatTime(ts) {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// '2026-12-16' → '16.12.2026'
export function formatDate(date) {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}
