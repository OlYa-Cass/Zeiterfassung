// Общие помощники интерфейса: нужны и экрану «Сегодня», и «Статистике».
import * as M from './model.js';
import { t } from './i18n.js';

export const $ = (id) => document.getElementById(id);

// Создать элемент с классом и текстом.
// textContent (а не innerHTML) — текст никогда не станет кодом.
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Значок из набора в index.html: <svg class="icon"><use href="#i-play"/></svg>
const SVG = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

export const timeRange = (start, end) => `${M.formatTime(start)}–${end === null ? t('now') : M.formatTime(end)}`;

// «Исправлено 16.12.2026 в 01:10. Было: 08:00–09:45»
function editedText(edited) {
  const when = t('editedAt', { date: M.formatDate(M.dateKey(edited.at)), time: M.formatTime(edited.at) });
  if (!edited.original) return `${when} ${t('addedManually')}`;
  const { start, end } = edited.original;
  return `${when} ${t('wasBefore', `${M.formatTime(start)}–${end === null ? t('notClosed') : M.formatTime(end)}`)}`;
}

// id записей, у которых раскрыто «исправлено» (общее для всех списков)
export const expanded = new Set();

// Список «Записи за день». Строки строятся один раз, а каждую секунду меняется только текст:
// иначе нажатие на ✎ могло бы попасть в момент, когда кнопку как раз заменили новой.
export class EntryList {
  // onEdit(segment) — нажали ✎; readOnly — без ✎ (закрытая неделя)
  constructor(listEl, emptyEl, onEdit) {
    this.listEl = listEl;
    this.emptyEl = emptyEl;
    this.onEdit = onEdit;
    this.readOnly = false;
    this.shown = [];
  }

  render(entries) {
    this.listEl.replaceChildren(...entries.map((e, i) => this.item(e, i)));
    this.emptyEl.hidden = entries.length > 0;
    this.shown = entries;
  }

  // Та же раскладка (те же строки, та же «текущая») — меняем только цифры
  update(entries) {
    const same = entries.length === this.shown.length &&
      entries.every((e, i) => e.type === this.shown[i].type && (e.end === null) === (this.shown[i].end === null));
    if (!same) { this.render(entries); return; }
    const items = this.listEl.children;
    entries.forEach((e, i) => {
      items[i].querySelector('.entry-dur').textContent = M.formatDuration(e.duration);
    });
  }

  item(entry, index) {
    const li = el('li', `entry entry-${entry.type}`);
    li.append(
      el('span', 'entry-num', String(index + 1)),
      el('span', 'entry-what', entry.type === 'work' ? t('workTime') : t('pause')),
      el('span', 'entry-dur', M.formatDuration(entry.duration)),
    );

    if (entry.type === 'work' && !this.readOnly) {
      const edit = el('button', 'icon-btn entry-edit');
      edit.type = 'button';
      edit.setAttribute('aria-label', t('editAria', timeRange(entry.start, entry.end)));
      edit.append(icon('pencil'));
      edit.addEventListener('click', () => this.onEdit(entry.segment));
      li.append(edit);
    }

    const time = el('span', 'entry-time', timeRange(entry.start, entry.end));
    li.append(time);

    const seg = entry.segment;
    if (seg && seg.edited) {
      const badge = el('button', 'edited', t('editedBadge'));
      badge.type = 'button';
      badge.setAttribute('aria-expanded', String(expanded.has(seg.id)));
      badge.addEventListener('click', () => {
        if (expanded.has(seg.id)) expanded.delete(seg.id); else expanded.add(seg.id);
        this.render(this.shown);
      });
      time.append(badge);
      if (expanded.has(seg.id)) li.append(el('p', 'edited-detail', editedText(seg.edited)));
    }
    return li;
  }
}
