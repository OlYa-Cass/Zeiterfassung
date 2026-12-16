// Экран «Статистика»: неделя столбиками, карточка дня, сальдо недели и общее сальдо.
// Все расчёты — в week.js; здесь только показ и нажатия.
import * as M from './model.js';
import * as W from './week.js';
import * as DB from './db.js';
import { $, el, EntryList } from './ui.js';
import { t } from './i18n.js';

const HOUR = 3600000;

// app — то, что даёт главный скрипт:
//   getState() → { data, settings, today }  (data: segmentsByDate, daysByDate, weeks)
//   openEditor(segment | null, date)         — панель правки записи
//   act(action)                              — выполнить действие с базой и всё перерисовать
export function createStats(app) {
  let monday = null;    // показанная неделя (дата понедельника)
  let selected = null;  // выбранный день
  let barNodes = [];    // столбики: создаются при смене недели, каждую секунду меняются только размеры

  const list = new EntryList($('st-entries'), $('st-no-entries'), (seg) => app.openEditor(seg, selected));

  const currentMonday = () => W.weekStart(app.getState().today);
  const closedRecord = (week) => app.getState().data.weeks.find((w) => w.week === week) || null;

  function goToWeek(week, day) {
    const { today } = app.getState();
    monday = week > currentMonday() ? currentMonday() : week; // в будущее не уходим
    const dates = W.weekDates(monday);
    selected = dates.includes(day) ? day : (dates.includes(today) ? today : monday);
    barNodes = [];
    render();
  }

  // ---------- Кнопки и поля ----------

  $('st-prev').addEventListener('click', () => goToWeek(W.addDays(monday, -7)));
  $('st-next').addEventListener('click', () => goToWeek(W.addDays(monday, 7)));

  // Календарь: прячем настоящее поле даты и открываем его системный выбор по нажатию на заголовок
  const picker = $('st-date');
  $('st-title').addEventListener('click', () => {
    picker.max = app.getState().today;
    picker.value = selected;
    if (picker.showPicker) picker.showPicker(); else picker.click();
  });
  picker.addEventListener('change', () => {
    if (picker.value) goToWeek(W.weekStart(picker.value), picker.value);
  });

  $('st-unclosed').addEventListener('click', () => goToWeek(W.addDays(currentMonday(), -7)));

  $('st-close').addEventListener('click', () => {
    const { data, settings, today } = app.getState();
    if (closedRecord(monday)) {
      app.act(() => DB.reopenWeek(monday));
      return;
    }
    // Сальдо и норма запоминаются в момент закрытия и дальше не меняются
    const week = W.weekInfo(monday, data, settings, today, Date.now());
    app.act(() => DB.closeWeek({
      week: monday,
      closedAt: Date.now(),
      balance: week.balance,
      weeklyHours: settings.weeklyHours,
      workWeekdays: settings.workWeekdays,
    }));
  });

  $('st-add').addEventListener('click', () => app.openEditor(null, selected));

  const excused = $('st-excused');
  const note = $('st-note');
  excused.addEventListener('change', () => {
    app.act(() => DB.setExcused(selected, excused.checked, note.value.trim()));
  });
  note.addEventListener('change', () => {
    app.act(() => DB.setExcused(selected, true, note.value.trim()));
  });

  // ---------- Показ ----------

  // Полная перерисовка: при открытии экрана и после любых изменений данных
  function render() {
    if (monday === null) { goToWeek(currentMonday()); return; } // goToWeek сама вызовет render
    const { data, settings, today } = app.getState();
    const now = Date.now();
    const week = W.weekInfo(monday, data, settings, today, now);
    const closed = closedRecord(monday);

    $('st-title').textContent = W.weekTitle(monday) + (closed ? ' ✓' : '');
    $('st-next').disabled = monday >= currentMonday();

    renderBars(week);
    renderWeekSums(week, closed, today);
    renderDay(week, closed, now);
    renderOverall(data, settings, today, now);
    renderUnclosedHint(data, settings, today, now);
  }

  // Раз в секунду: идёт сегодняшний день — обновить цифры, не перестраивая кнопки
  function tick() {
    if (monday === null) return;
    const { data, settings, today } = app.getState();
    const now = Date.now();
    const week = W.weekInfo(monday, data, settings, today, now);
    renderBars(week);
    renderWeekSums(week, closedRecord(monday), today);
    const info = week.days.find((d) => d.date === selected);
    list.update(M.dayEntries(data.segmentsByDate[selected] || [], data.daysByDate[selected], now));
    $('st-day-title').textContent = dayTitle(info);
  }

  function renderBars(week) {
    // Шкала столбиков: цель дня или самый длинный день недели, что больше
    const top = Math.max(M.dayGoal(app.getState().settings), ...week.days.map((d) => d.worked));
    if (barNodes.length === 0) {
      barNodes = week.days.map((d, i) => {
        const b = el('button', 'bar');
        b.type = 'button';
        const date = el('span', 'bar-date', String(W.parseDate(d.date).getDate()));
        const col = el('span', 'bar-col');
        const fill = el('span', 'bar-fill');
        col.append(fill);
        const hours = el('span', 'bar-hours');
        b.append(el('span', 'bar-day', W.weekdayShort()[i]), date, col, hours);
        b.addEventListener('click', () => { selected = d.date; render(); });
        return { b, fill, hours };
      });
      $('st-bars').replaceChildren(...barNodes.map((n) => n.b));
    }
    week.days.forEach((d, i) => {
      const { b, fill, hours } = barNodes[i];
      b.className = `bar bar-${d.kind}` + (d.today ? ' bar-today' : '') + (d.date === selected ? ' bar-selected' : '');
      b.setAttribute('aria-pressed', String(d.date === selected));
      fill.style.height = `${top ? Math.min(100, (d.worked / top) * 100) : 0}%`;
      let label = '';
      if (d.kind === 'excused') label = '—';
      else if (d.kind === 'empty') label = '0';
      else if (d.worked > 0) label = W.formatHours(d.worked);
      hours.textContent = label;
      b.setAttribute('aria-label', `${W.weekdayShort()[i]}, ${M.formatDate(d.date)}: ${label || t('barEmpty')}`);
    });
  }

  function renderWeekSums(week, closed, today) {
    $('st-work').textContent = `${W.formatHours(week.work)} ${t('h')}`;
    // У закрытой недели — сальдо, запомненное при закрытии
    const balance = closed ? closed.balance : week.balance;
    const saldo = $('st-balance');
    saldo.textContent = W.formatSaldo(balance);
    saldo.className = balance > 0 ? 'saldo-plus' : 'saldo-minus';

    const btn = $('st-close');
    const hint = $('st-close-hint');
    if (closed) {
      btn.hidden = false;
      btn.className = 'btn btn-outline btn-wide';
      btn.textContent = t('reopenWeek');
      hint.textContent = '';
    } else if (W.canCloseWeek(monday, today)) {
      btn.hidden = false;
      btn.className = 'btn btn-orange btn-wide';
      btn.textContent = t('closeWeek');
      hint.textContent = '';
    } else {
      btn.hidden = true;
      hint.textContent = t('closeLater');
    }
  }

  function dayTitle(info) {
    const hours = `${W.formatHours(info.worked)} ${t('h')}`;
    if (info.excused) return t('dayExcused', W.longDate(info.date));
    if (!info.workday) return `${W.longDate(info.date)} · ${hours}`;
    return t('dayOf', { date: W.longDate(info.date), hours, goal: `${W.formatHours(info.goal)} ${t('h')}` });
  }

  function renderDay(week, closed, now) {
    const { data } = app.getState();
    const info = week.days.find((d) => d.date === selected);
    const day = data.daysByDate[selected];
    $('st-day-title').textContent = dayTitle(info);

    const readOnly = Boolean(closed) || info.future;
    let hint = '';
    if (info.future) hint = t('futureDay');
    else if (closed) hint = t('weekClosed');
    $('st-day-hint').textContent = hint;

    list.readOnly = readOnly;
    list.render(M.dayEntries(data.segmentsByDate[selected] || [], day, now));
    $('st-no-entries').hidden = $('st-entries').children.length > 0 || info.future;
    $('st-add').hidden = readOnly;

    // «Уважительная причина» — только у рабочих дней
    const showExcused = info.workday && !info.future;
    $('st-excused-row').hidden = !showExcused;
    excused.checked = Boolean(day && day.excused);
    excused.disabled = Boolean(closed);
    note.hidden = !showExcused || !excused.checked;
    note.disabled = Boolean(closed);
    if (document.activeElement !== note) note.value = (day && day.note) || '';
  }

  function renderOverall(data, settings, today, now) {
    const total = W.overallBalance(settings, data.weeks);
    const hours = W.formatHours(total);
    const big = $('st-total');
    big.textContent = hours === '0' ? `0 ${t('h')}` : `${total > 0 ? '+' : '−'}${hours} ${t('h')}`;
    big.className = 'overall-number ' + (total > 0 ? 'saldo-plus' : 'saldo-minus');

    // Шкала: половина ширины = граница (±20 ч или больше)
    const bound = W.scaleBound(total);
    const share = Math.min(1, Math.abs(total) / (bound * HOUR)) * 50;
    const fill = $('st-scale-fill');
    fill.style.width = `${share}%`;
    fill.style.left = total >= 0 ? '50%' : `${50 - share}%`;
    fill.className = 'scale-fill ' + (total >= 0 ? 'scale-plus' : 'scale-minus');
    $('st-scale-min').textContent = `−${bound}`;
    $('st-scale-max').textContent = `+${bound}`;

    const current = currentMonday();
    const currentClosed = closedRecord(current);
    const currentWeek = W.weekInfo(current, data, settings, today, now);
    $('st-current').textContent = currentClosed
      ? t('currentWeek', { saldo: W.formatSaldo(currentClosed.balance), closed: true })
      : t('currentWeek', { saldo: W.formatSaldo(currentWeek.balance), closed: false });
  }

  // «Неделя N не закрыта» — если прошлая неделя не закрыта, а в ней есть учтённые дни
  function renderUnclosedHint(data, settings, today, now) {
    const prev = W.addDays(currentMonday(), -7);
    const prevWeek = W.weekInfo(prev, data, settings, today, now);
    const show = !closedRecord(prev) && prevWeek.days.some((d) => d.counted) && monday !== prev;
    const hint = $('st-unclosed');
    hint.hidden = !show;
    hint.textContent = show ? t('unclosedWeek', W.isoWeek(prev)) : '';
  }

  // Открыть экран: каждый раз на текущей неделе с выбранным сегодняшним днём
  function open() {
    goToWeek(currentMonday(), app.getState().today);
  }

  // Сменился язык — столбики с подписями дней создать заново
  const relabel = () => { barNodes = []; };

  return { open, render, tick, relabel };
}
