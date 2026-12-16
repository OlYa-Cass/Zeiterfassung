// Языки интерфейса (этап 8, SPEC §13d): русский и немецкий.
// Все тексты — здесь. В коде вместо готовой строки пишем t('ключ'),
// а в HTML у элемента — атрибут data-i18n="ключ".
// Значение в словаре — строка или функция (если в текст подставляются числа и даты).

// Склонение по числу: русскому нужны три формы (1 день, 2 дня, 5 дней), немецкому — две.
function ruPlural(n, one, few, many) {
  if (n % 10 === 1 && n % 100 !== 11) return one;
  if ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)) return few;
  return many;
}

const ru = {
  // ---- Общее ----
  today: 'Сегодня',
  stats: 'Статистика',
  settings: 'Настройки',
  screens: 'Экраны',
  workTime: 'Рабочее время',
  pause: 'Перерыв',
  saldo: 'Сальдо',
  h: 'ч',
  now: 'сейчас',
  cancel: 'Отмена',
  save: 'Сохранить',
  share: 'Поделиться',
  download: 'Скачать',
  saved: 'Сохранено',
  saveFailed: 'Не удалось сохранить. Попробуй ещё раз.',
  loadFailed: 'Не удалось прочитать данные.',
  days: (n) => `${n} ${ruPlural(n, 'день', 'дня', 'дней')}`,

  // ---- Даты ----
  weekdays: ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'],
  weekdayShort: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], // с понедельника
  months: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
  monthsOf: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  longDate: ({ day, month, year }) => `${day} ${month} ${year}`,
  weekTitle: ({ months, week }) => `${months}, неделя ${week}`,
  monthRange: ({ a, b }) => `${a} – ${b.toLowerCase()}`, // 'Декабрь – январь'
  durationHM: ({ h, m }) => `${h} ч ${m} мин`,
  durationM: ({ m }) => `${m} мин`,

  // ---- «Сегодня» ----
  entriesTitle: 'Записи за день',
  noEntriesToday: 'Записей пока нет. Нажми «Старт» или добавь запись вручную.',
  addEntry: '+ Добавить запись',
  btnStart: 'Старт',
  btnStop: 'Стоп',
  btnPause: 'Пауза',
  btnEndPause: 'Закончить паузу',
  holdHint: 'Удерживай «Стоп» 1 секунду',
  goal: (time) => `цель ${time}`,
  overGoal: (time) => `+${time} сверх цели`,
  weekendGoal: 'выходной · всё в плюс',
  pause45: (p) => `После 9 ч работы положено 45 мин перерыва. Сейчас: ${p}.`,
  pause30: (p) => `После 6 ч работы положено 30 мин перерыва. Сейчас: ${p}.`,
  backupHint: (n) => `Копия не делалась ${ru.days(n)} — сохранить`,

  // ---- Записи и правка ----
  editedBadge: 'исправлено',
  editedAt: ({ date, time }) => `Исправлено ${date} в ${time}.`,
  addedManually: 'Добавлено вручную.',
  wasBefore: (range) => `Было: ${range}.`,
  notClosed: 'не закрыто',
  editAria: (range) => `Изменить запись ${range}`,
  editEntry: 'Изменить запись',
  newEntry: 'Новая запись',
  start: 'Начало',
  end: 'Конец',
  runningNow: 'идёт сейчас',
  deleteEntry: 'Удалить запись',
  confirmDelete: 'Точно удалить? Нажми ещё раз',
  deleteFailed: 'Не удалось удалить. Попробуй ещё раз.',
  needStart: 'Укажи время начала.',
  needStartEnd: 'Укажи начало и конец.',
  endAfterStart: 'Конец должен быть позже начала.',
  notFuture: 'Время не может быть позже текущего.',
  overlap: (range) => `Пересекается с записью ${range}.`,

  // ---- Незакрытая смена ----
  finishedAt: 'Закончил в',
  unclosedYesterday: 'Вчера смена не закрыта. Во сколько ты закончил?',
  unclosedDate: (date) => `Смена ${date} не закрыта. Во сколько ты закончил?`,
  unclosedWorking: (time) => `Работа началась в ${time} и не остановлена.`,
  unclosedPaused: (time) => `Пауза с ${time}, «Стоп» не нажат.`,
  needEndTime: 'Укажи время окончания.',
  closeAfterWorkStart: (time) => `Конец должен быть позже начала работы (${time}).`,
  closeAfterLast: (time) => `Конец не может быть раньше последней записи (${time}).`,

  // ---- «Статистика» ----
  prevWeek: 'Предыдущая неделя',
  nextWeek: 'Следующая неделя',
  noEntries: 'Записей нет.',
  excused: 'Уважительная причина',
  note: 'Заметка',
  notePlaceholder: 'Заметка: болезнь, отпуск, праздник',
  overall: 'Общее сальдо',
  closeWeek: 'Закрыть неделю',
  reopenWeek: 'Открыть снова',
  closeLater: 'Закрыть неделю можно с понедельника следующей недели.',
  futureDay: 'Этот день ещё не наступил.',
  weekClosed: 'Неделя закрыта. Чтобы править, нажми «Открыть снова».',
  dayExcused: (date) => `${date} · уважительная причина`,
  dayOf: ({ date, hours, goal }) => `${date} · ${hours} из ${goal}`,
  barEmpty: 'нет записей',
  currentWeek: ({ saldo, closed }) => `Текущая неделя: ${saldo} (${closed ? 'закрыта' : 'не закрыта'})`,
  unclosedWeek: (n) => `Неделя ${n} не закрыта — открыть`,

  // ---- Настройки ----
  back: '‹ Назад',
  norm: 'Норма',
  weeklyHours: 'Недельная норма',
  workdays: 'Рабочие дни',
  dayGoal: 'Цель дня:',
  goalLine: ({ time, n }) => `${time} (${ru.days(n)})`,
  needWorkday: 'Нужен хотя бы один рабочий день.',
  hoursError: 'Введи число часов от 1 до 80, например 30 или 37,5.',
  accounting: 'Учёт',
  startBalance: 'Стартовый баланс',
  balanceError: 'Введи часы, например 12,5 или -3.',
  startDate: 'Дата начала учёта',
  fromFirst: 'С первой записи',
  startHintSet: 'Дни до этой даты на сальдо не влияют.',
  startHintAuto: (date) => `Сейчас: с первой записи${date ? ` — ${date}` : ' (записей пока нет)'}.`,
  language: 'Язык',
  about: 'О приложении',
  version: 'Версия',

  // ---- Резервная копия ----
  backupTitle: 'Резервная копия',
  backupText: 'Все данные одним файлом. Сохрани его в Google Drive, на почту или в «Загрузки» — ' +
    'если телефон потеряется или сломается, данные можно будет вернуть.',
  restoreFromFile: 'Восстановить из файла',
  lastBackup: (when) => `Последняя копия: ${when}`,
  noBackup: 'Копий ещё не было.',
  backupDue: (n) => `Копия не делалась ${ru.days(n)}.`,
  restoreQ: 'Восстановить из копии?',
  restoreFrom: 'Копия от',
  restoreWarn: 'Все данные на этом телефоне будут заменены данными из копии. Отменить это нельзя.',
  replace: 'Заменить',
  restored: 'Данные восстановлены',
  restoreFailed: 'Не удалось восстановить. Данные на телефоне не изменились.',

  // ---- Удаление данных ----
  dataTitle: 'Данные',
  wipeAll: 'Удалить все данные',
  wipeQ: 'Удалить все данные?',
  wipeWarn: 'Записи, недели и настройки на этом телефоне будут удалены. Отменить это нельзя. ' +
    'Если данные нужны — сначала сохрани резервную копию.',
  wipeConfirm: 'Удалить',
  wipeHold: 'Удерживай «Удалить» 3 секунды',
  wiped: 'Все данные удалены',
  wipeFailed: 'Не удалось удалить. Данные на телефоне не изменились.',
  bkNotJson: 'Это не файл копии: его не получается прочитать.',
  bkForeign: 'Это не копия Zeiterfassung.',
  bkFormat: 'Копия сделана другой версией приложения. Обнови приложение.',
  bkBroken: 'Файл копии повреждён. Попробуй другую копию.',
  bkDays: ({ n, from, to }) => `${ru.days(n)} с записями, ${from} – ${to}`,
  bkNoDays: 'записей нет',
  shareFailed: 'Не удалось поделиться. Попробуй «Скачать».',
  fileFailed: 'Не удалось создать файл. Попробуй ещё раз.',

  // ---- Выгрузка CSV ----
  exportTitle: 'Выгрузка для работодателя',
  exportText: 'Таблица CSV для Excel: один день — одна строка, заголовки по-немецки.',
  lastMonth: 'Прошлый месяц',
  thisMonth: 'Этот месяц',
  from: 'с',
  to: 'по',
  needBothDates: 'Укажи обе даты.',
  fromAfterTo: 'Дата «с» позже даты «по».',
  toFuture: 'Дата «по» не может быть в будущем.',

  // ---- Справка «Как пользоваться» ----
  // Пункты: [заголовок, текст]. В немецком — столько же пунктов в том же порядке (проверяет тест).
  helpTitle: 'Как пользоваться',
  help: [
    ['Рабочий день',
      '«Старт» — начать работу. «Пауза» — перерыв, «Закончить паузу» — снова работа. ' +
      '«Стоп» — конец дня: держи кнопку 1 секунду, чтобы не нажать случайно. ' +
      'Пришлось вернуться к работе — снова нажми «Старт».'],
    ['Забыл нажать',
      'Забыл «Стоп» — на следующий день приложение спросит, во сколько ты закончил. ' +
      'Забыл «Старт» — «+ Добавить запись». Время записи исправляется кнопкой ✎; ' +
      'нажми на пометку «исправлено» — увидишь, что было раньше. ' +
      'Перерыв — это промежуток между записями: чтобы его изменить, поправь соседние записи.'],
    ['Кольца и цель дня',
      'Внешнее кольцо — рабочее время до цели дня, внутреннее — перерыв ' +
      '(30 минут, после 9 часов работы — 45). Цель дня = недельная норма, делённая на число ' +
      'рабочих дней (⚙ → «Норма»). В выходной цели нет: всё отработанное идёт в плюс.'],
    ['Статистика',
      'Неделя столбиками. Другая неделя — стрелки или нажатие на заголовок. ' +
      'Нажми на день — увидишь его записи и сможешь их исправить. ' +
      'Болезнь, отпуск, праздник — отметь «Уважительная причина»: день не уйдёт в минус. ' +
      'Между «Сегодня» и «Статистикой» можно листать пальцем влево-вправо.'],
    ['Сальдо',
      '△ — переработка, ▽ — недоработка. Сегодняшний день считается после «Стоп». ' +
      'Когда неделя прошла, нажми «Закрыть неделю»: её сальдо перейдёт в общее. ' +
      'Закрытую неделю нельзя править, пока не нажмёшь «Открыть снова». ' +
      'Часы, накопленные раньше, — в ⚙ → «Учёт» → «Стартовый баланс».'],
    ['Резервная копия',
      'Данные хранятся только на этом телефоне. Раз в неделю сохраняй копию ' +
      '(⚙ → «Резервная копия»): отправь файл себе в Google Drive или на почту. ' +
      'Если копии нет 7 дней, приложение напомнит. ' +
      '«Восстановить из файла» заменит данные на телефоне данными из копии.'],
    ['Для работодателя',
      '⚙ → «Выгрузка для работодателя»: выбери период и нажми «Поделиться» или «Скачать». ' +
      'Получится таблица для Excel, один день — одна строка.'],
    ['Обновления',
      'Приложение работает и без интернета. Когда выходит новая версия, внизу появляется ' +
      'полоска — нажми «Обновить». Записи при этом сохраняются.'],
  ],

  // ---- Обновление ----
  newVersion: 'Новая версия',
  later: 'Позже',
  update: 'Обновить',
};

const de = {
  today: 'Heute',
  stats: 'Statistik',
  settings: 'Einstellungen',
  screens: 'Ansichten',
  workTime: 'Arbeitszeit',
  pause: 'Pause',
  saldo: 'Saldo',
  h: 'h',
  now: 'jetzt',
  cancel: 'Abbrechen',
  save: 'Speichern',
  share: 'Teilen',
  download: 'Herunterladen',
  saved: 'Gespeichert',
  saveFailed: 'Speichern fehlgeschlagen. Versuch es noch einmal.',
  loadFailed: 'Daten konnten nicht gelesen werden.',
  days: (n) => `${n} ${n === 1 ? 'Tag' : 'Tagen'}`, // «seit 9 Tagen», «mit 3 Tagen» — Dativ
  daysNom: (n) => `${n} ${n === 1 ? 'Tag' : 'Tage'}`,

  weekdays: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
  weekdayShort: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
  months: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
    'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  monthsOf: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
    'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  longDate: ({ day, month, year }) => `${day}. ${month} ${year}`,
  weekTitle: ({ months, week }) => `${months}, KW ${week}`,
  monthRange: ({ a, b }) => `${a} – ${b}`, // 'Dezember – Januar'
  durationHM: ({ h, m }) => `${h} h ${m} min`,
  durationM: ({ m }) => `${m} min`,

  entriesTitle: 'Einträge heute',
  noEntriesToday: 'Noch keine Einträge. Tippe auf »Start« oder füge einen Eintrag hinzu.',
  addEntry: '+ Eintrag hinzufügen',
  btnStart: 'Start',
  btnStop: 'Stopp',
  btnPause: 'Pause',
  btnEndPause: 'Pause beenden',
  holdHint: 'Halte »Stopp« 1 Sekunde gedrückt',
  goal: (time) => `Ziel ${time}`,
  overGoal: (time) => `+${time} über dem Ziel`,
  weekendGoal: 'frei · alles ins Plus',
  pause45: (p) => `Nach 9 h Arbeit sind 45 min Pause vorgeschrieben. Bisher: ${p}.`,
  pause30: (p) => `Nach 6 h Arbeit sind 30 min Pause vorgeschrieben. Bisher: ${p}.`,
  backupHint: (n) => `Seit ${de.days(n)} keine Sicherung – jetzt sichern`,

  editedBadge: 'geändert',
  editedAt: ({ date, time }) => `Geändert am ${date} um ${time}.`,
  addedManually: 'Von Hand hinzugefügt.',
  wasBefore: (range) => `Vorher: ${range}.`,
  notClosed: 'offen',
  editAria: (range) => `Eintrag ${range} ändern`,
  editEntry: 'Eintrag ändern',
  newEntry: 'Neuer Eintrag',
  start: 'Beginn',
  end: 'Ende',
  runningNow: 'läuft gerade',
  deleteEntry: 'Eintrag löschen',
  confirmDelete: 'Wirklich löschen? Tippe noch einmal',
  deleteFailed: 'Löschen fehlgeschlagen. Versuch es noch einmal.',
  needStart: 'Gib die Anfangszeit an.',
  needStartEnd: 'Gib Beginn und Ende an.',
  endAfterStart: 'Das Ende muss nach dem Beginn liegen.',
  notFuture: 'Die Zeit darf nicht in der Zukunft liegen.',
  overlap: (range) => `Überschneidet sich mit dem Eintrag ${range}.`,

  finishedAt: 'Feierabend um',
  unclosedYesterday: 'Gestern wurde die Schicht nicht beendet. Wann hattest du Feierabend?',
  unclosedDate: (date) => `Die Schicht am ${date} wurde nicht beendet. Wann hattest du Feierabend?`,
  unclosedWorking: (time) => `Die Arbeit begann um ${time} und wurde nicht gestoppt.`,
  unclosedPaused: (time) => `Pause seit ${time}, »Stopp« nicht gedrückt.`,
  needEndTime: 'Gib die Endzeit an.',
  closeAfterWorkStart: (time) => `Das Ende muss nach dem Arbeitsbeginn liegen (${time}).`,
  closeAfterLast: (time) => `Das Ende darf nicht vor dem letzten Eintrag liegen (${time}).`,

  prevWeek: 'Vorherige Woche',
  nextWeek: 'Nächste Woche',
  noEntries: 'Keine Einträge.',
  excused: 'Entschuldigt',
  note: 'Notiz',
  notePlaceholder: 'Notiz: Krankheit, Urlaub, Feiertag',
  overall: 'Gesamtsaldo',
  closeWeek: 'Woche abschließen',
  reopenWeek: 'Wieder öffnen',
  closeLater: 'Abschließen geht ab Montag der nächsten Woche.',
  futureDay: 'Dieser Tag liegt in der Zukunft.',
  weekClosed: 'Woche abgeschlossen. Zum Bearbeiten tippe auf »Wieder öffnen«.',
  dayExcused: (date) => `${date} · entschuldigt`,
  dayOf: ({ date, hours, goal }) => `${date} · ${hours} von ${goal}`,
  barEmpty: 'keine Einträge',
  currentWeek: ({ saldo, closed }) => `Aktuelle Woche: ${saldo} (${closed ? 'abgeschlossen' : 'offen'})`,
  unclosedWeek: (n) => `KW ${n} nicht abgeschlossen – öffnen`,

  back: '‹ Zurück',
  norm: 'Soll',
  weeklyHours: 'Wochenstunden',
  workdays: 'Arbeitstage',
  dayGoal: 'Tagesziel:',
  goalLine: ({ time, n }) => `${time} (${de.daysNom(n)})`,
  needWorkday: 'Mindestens ein Arbeitstag ist nötig.',
  hoursError: 'Gib eine Stundenzahl von 1 bis 80 ein, z. B. 30 oder 37,5.',
  accounting: 'Zeitkonto',
  startBalance: 'Startsaldo',
  balanceError: 'Gib Stunden ein, z. B. 12,5 oder -3.',
  startDate: 'Beginn der Erfassung',
  fromFirst: 'Ab dem ersten Eintrag',
  startHintSet: 'Tage vor diesem Datum zählen nicht zum Saldo.',
  startHintAuto: (date) => `Aktuell: ab dem ersten Eintrag${date ? ` – ${date}` : ' (noch keine Einträge)'}.`,
  language: 'Sprache',
  about: 'Über die App',
  version: 'Version',

  backupTitle: 'Sicherung',
  backupText: 'Alle Daten in einer Datei. Speichere sie in Google Drive, per E-Mail oder unter »Downloads« – ' +
    'wenn das Handy verloren geht oder kaputtgeht, kannst du die Daten zurückholen.',
  restoreFromFile: 'Aus Datei wiederherstellen',
  lastBackup: (when) => `Letzte Sicherung: ${when}`,
  noBackup: 'Noch keine Sicherung.',
  backupDue: (n) => `Seit ${de.days(n)} keine Sicherung.`,
  restoreQ: 'Aus Sicherung wiederherstellen?',
  restoreFrom: 'Sicherung vom',
  restoreWarn: 'Alle Daten auf diesem Handy werden durch die Sicherung ersetzt. Das lässt sich nicht rückgängig machen.',
  replace: 'Ersetzen',
  restored: 'Daten wiederhergestellt',
  restoreFailed: 'Wiederherstellen fehlgeschlagen. Die Daten auf dem Handy sind unverändert.',

  dataTitle: 'Daten',
  wipeAll: 'Alle Daten löschen',
  wipeQ: 'Alle Daten löschen?',
  wipeWarn: 'Einträge, Wochen und Einstellungen auf diesem Handy werden gelöscht. Das lässt sich nicht rückgängig machen. ' +
    'Wenn du die Daten noch brauchst, erstelle zuerst eine Sicherung.',
  wipeConfirm: 'Löschen',
  wipeHold: 'Halte »Löschen« 3 Sekunden gedrückt',
  wiped: 'Alle Daten gelöscht',
  wipeFailed: 'Löschen fehlgeschlagen. Die Daten auf dem Handy sind unverändert.',
  bkNotJson: 'Das ist keine Sicherungsdatei: Sie lässt sich nicht lesen.',
  bkForeign: 'Das ist keine Sicherung von Zeiterfassung.',
  bkFormat: 'Die Sicherung stammt von einer anderen App-Version. Aktualisiere die App.',
  bkBroken: 'Die Sicherungsdatei ist beschädigt. Versuch eine andere Sicherung.',
  bkDays: ({ n, from, to }) => `${de.daysNom(n)} mit Einträgen, ${from} – ${to}`,
  bkNoDays: 'keine Einträge',
  shareFailed: 'Teilen fehlgeschlagen. Versuch »Herunterladen«.',
  fileFailed: 'Datei konnte nicht erstellt werden. Versuch es noch einmal.',

  exportTitle: 'Export für den Arbeitgeber',
  exportText: 'CSV-Tabelle für Excel: ein Tag pro Zeile, Spaltennamen auf Deutsch.',
  lastMonth: 'Letzter Monat',
  thisMonth: 'Dieser Monat',
  from: 'von',
  to: 'bis',
  needBothDates: 'Gib beide Daten an.',
  fromAfterTo: '»von« liegt nach »bis«.',
  toFuture: '»bis« darf nicht in der Zukunft liegen.',

  helpTitle: 'Anleitung',
  help: [
    ['Arbeitstag',
      '»Start« – Arbeit beginnen. »Pause« – Pause, »Pause beenden« – weiterarbeiten. ' +
      '»Stopp« – Feierabend: Halte die Taste 1 Sekunde gedrückt, damit du sie nicht aus Versehen drückst. ' +
      'Musst du noch einmal ran, tippe wieder auf »Start«.'],
    ['Vergessen?',
      '»Stopp« vergessen – am nächsten Tag fragt die App, wann du Feierabend hattest. ' +
      '»Start« vergessen – »+ Eintrag hinzufügen«. Zeiten änderst du mit ✎; ' +
      'tippe auf »geändert«, um zu sehen, was vorher eingetragen war. ' +
      'Eine Pause ist die Lücke zwischen zwei Einträgen: Um sie zu ändern, passe die Einträge daneben an.'],
    ['Ringe und Tagesziel',
      'Der äußere Ring zeigt die Arbeitszeit bis zum Tagesziel, der innere die Pause ' +
      '(30 Minuten, nach 9 Stunden Arbeit 45). Tagesziel = Wochenstunden geteilt durch die Zahl ' +
      'der Arbeitstage (⚙ → »Soll«). An freien Tagen gibt es kein Ziel: Alles zählt als Plus.'],
    ['Statistik',
      'Die Woche als Balken. Andere Woche – Pfeile oder auf den Titel tippen. ' +
      'Tippe auf einen Tag, um seine Einträge zu sehen und zu ändern. ' +
      'Krankheit, Urlaub, Feiertag – setze »Entschuldigt«: Der Tag geht nicht ins Minus. ' +
      'Zwischen »Heute« und »Statistik« kannst du mit dem Finger nach links und rechts wischen.'],
    ['Saldo',
      '△ – Überstunden, ▽ – Minusstunden. Der heutige Tag zählt erst nach »Stopp«. ' +
      'Ist eine Woche vorbei, tippe auf »Woche abschließen«: Ihr Saldo geht ins Gesamtsaldo. ' +
      'Eine abgeschlossene Woche lässt sich erst nach »Wieder öffnen« ändern. ' +
      'Stunden von früher trägst du unter ⚙ → »Zeitkonto« → »Startsaldo« ein.'],
    ['Sicherung',
      'Die Daten liegen nur auf diesem Handy. Sichere sie einmal pro Woche ' +
      '(⚙ → »Sicherung«): Schick dir die Datei in Google Drive oder per E-Mail. ' +
      'Gibt es 7 Tage lang keine Sicherung, erinnert dich die App. ' +
      '»Aus Datei wiederherstellen« ersetzt die Daten auf dem Handy durch die Sicherung.'],
    ['Für den Arbeitgeber',
      '⚙ → »Export für den Arbeitgeber«: Wähle den Zeitraum und tippe auf »Teilen« oder »Herunterladen«. ' +
      'Du bekommst eine Tabelle für Excel, ein Tag pro Zeile.'],
    ['Updates',
      'Die App funktioniert auch ohne Internet. Gibt es eine neue Version, erscheint unten ' +
      'ein Streifen – tippe auf »Neu laden«. Deine Einträge bleiben erhalten.'],
  ],

  newVersion: 'Neue Version',
  later: 'Später',
  update: 'Neu laden',
};

const STRINGS = { ru, de };
export const LANGS = [['ru', 'Русский'], ['de', 'Deutsch']]; // названия — каждое на своём языке

let lang = 'ru';

export function setLang(code) {
  lang = STRINGS[code] ? code : 'ru';
}
export const getLang = () => lang;

// Текст по ключу. Если ключа в немецком словаре нет — русский (лучше, чем пустота).
// Функции из словаря вызываются с аргументом: t('goal', '6 ч 00 мин').
export function t(key, arg) {
  const value = STRINGS[lang][key] ?? ru[key];
  if (value === undefined) {
    console.warn('Нет перевода:', key);
    return key;
  }
  return typeof value === 'function' ? value(arg) : value;
}

// Переписать все надписи страницы: data-i18n — текст, data-i18n-aria — aria-label,
// data-i18n-ph — подсказка в поле ввода.
export function applyStatic(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
  root.querySelectorAll('[data-i18n-aria]').forEach((node) => { node.setAttribute('aria-label', t(node.dataset.i18nAria)); });
  root.querySelectorAll('[data-i18n-ph]').forEach((node) => { node.placeholder = t(node.dataset.i18nPh); });
}
