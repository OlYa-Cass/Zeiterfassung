// Резервная копия файлом (SPEC §2, §13b). Чистые функции: собрать копию, проверить файл,
// посчитать напоминание. Работа с базой — в db.js, кнопки и файлы — в app.js.
import * as M from './model.js';
import * as W from './week.js';
import { t } from './i18n.js';

const APP = 'zeiterfassung';
const FORMAT = 1;     // версия формата файла: если когда-нибудь поменяем структуру, повысим
const REMIND_DAYS = 7;

// Копия: все хранилища плюс «шапка», по которой файл узнаётся при восстановлении.
// Дату последней копии в файл не кладём: это свойство телефона, а не данных.
export function makeBackup(dump, now) {
  return {
    app: APP,
    format: FORMAT,
    createdAt: now,
    segments: dump.segments,
    days: dump.days,
    weeks: dump.weeks,
    settings: dump.settings.filter((row) => row.key !== 'lastBackup'),
  };
}

export const backupFileName = (now) => `Zeiterfassung_Kopie_${M.dateKey(now)}.json`;

// ---------- Проверка файла перед восстановлением ----------
// Восстановление стирает данные на телефоне, поэтому чужой или испорченный файл
// нужно отбросить ДО этого, с понятным сообщением.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v) => typeof v === 'string' && DATE.test(v);
const isTime = (v) => typeof v === 'number' && Number.isFinite(v);

function badRecord(name, r) {
  if (!r || typeof r !== 'object') return true;
  switch (name) {
    case 'segments':
      return !Number.isInteger(r.id) || !isDate(r.date) || !isTime(r.start) ||
        !(r.end === null || (isTime(r.end) && r.end > r.start));
    case 'days': return !isDate(r.date);
    case 'weeks': return !isDate(r.week) || !isTime(r.balance);
    case 'settings': return typeof r.key !== 'string';
    default: return true;
  }
}

// Текст файла → { backup } или { error: 'понятное сообщение' }
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return { error: t('bkNotJson') };
  }
  if (!data || data.app !== APP) return { error: t('bkForeign') };
  if (data.format !== FORMAT) return { error: t('bkFormat') };
  for (const name of ['segments', 'days', 'weeks', 'settings']) {
    if (!Array.isArray(data[name]) || data[name].some((r) => badRecord(name, r))) {
      return { error: t('bkBroken') };
    }
  }
  return { backup: data };
}

// Короткое описание копии для окна подтверждения
export function describeBackup(backup) {
  const dates = [...new Set(backup.segments.map((s) => s.date))].sort();
  return {
    created: `${M.formatDate(M.dateKey(backup.createdAt))} ${M.formatTime(backup.createdAt)}`,
    days: dates.length === 0 ? t('bkNoDays')
      : t('bkDays', { n: dates.length, from: M.formatDate(dates[0]), to: M.formatDate(dates.at(-1)) }),
  };
}

// ---------- Напоминание ----------

// Сколько дней без копии, если пора напомнить; иначе null.
// Отсчёт — от последней копии, а если копий не было — от первой записи.
export function backupDue(lastBackup, segmentsByDate, today) {
  const dates = Object.keys(segmentsByDate).filter((d) => segmentsByDate[d].length > 0).sort();
  if (dates.length === 0) return null; // записей нет — беречь нечего
  const from = lastBackup ? M.dateKey(lastBackup) : dates[0];
  const days = Math.round((W.parseDate(today) - W.parseDate(from)) / 86400000);
  return days >= REMIND_DAYS ? days : null;
}

// «9 дней» / «9 Tagen» — склонение в словаре (i18n.js)
export function daysText(n) {
  return t('days', n);
}
