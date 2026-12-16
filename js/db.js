// Работа с IndexedDB — базой данных внутри браузера на телефоне.
// IndexedDB старый и «событийный»: каждый запрос сообщает о результате через onsuccess/onerror.
// Здесь мы оборачиваем это в Promise, чтобы дальше писать обычный async/await.

let dbName = 'zeiterfassung';
// Версия СТРУКТУРЫ базы (не приложения). Повышается только при изменении хранилищ,
// и тогда в upgrade() добавляется новый шаг миграции. Старые шаги не трогаем никогда.
const DB_VERSION = 3; // 1 — отрезки и дни (этап 2); 2 — настройки; 3 — закрытые недели (этап 4)

let dbPromise = null;

// Только для тестов: работать с отдельной базой, чтобы не задеть записи приложения.
// Вызывать до первого обращения к базе.
export function useDatabase(name) {
  dbName = name;
  dbPromise = null;
}

// Создание и обновление структуры. Браузер вызывает это, когда версия на телефоне меньше DB_VERSION.
// oldVersion = 0 — базы ещё нет; шаги идут по порядку, поэтому телефон с любой старой версией
// пройдёт все недостающие шаги, и данные сохранятся.
function upgrade(db, oldVersion) {
  if (oldVersion < 1) {
    const segments = db.createObjectStore('segments', { keyPath: 'id', autoIncrement: true });
    segments.createIndex('byDate', 'date');
    db.createObjectStore('days', { keyPath: 'date' });
  }
  if (oldVersion < 2) {
    // Миграция 1 → 2: только ДОБАВЛЯЕМ хранилище настроек, старые не трогаем.
    // Записей в нём нет — пока пусто, действуют значения по умолчанию из model.js.
    db.createObjectStore('settings', { keyPath: 'key' });
  }
  if (oldVersion < 3) {
    // Миграция 2 → 3: закрытые недели. Ключ — дата понедельника.
    db.createObjectStore('weeks', { keyPath: 'week' });
  }
  // if (oldVersion < 4) { ... } — следующая миграция будет здесь
}

export function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, DB_VERSION);
      request.onupgradeneeded = (event) => upgrade(request.result, event.oldVersion);
      request.onsuccess = () => {
        const db = request.result;
        // Если новая версия приложения в другой вкладке хочет обновить структуру,
        // закрываем своё соединение, чтобы не мешать ей.
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

// Один запрос IndexedDB → Promise
function done(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Транзакция: всё внутри work() записывается целиком или не записывается вовсе.
// Например, «Старт» пишет и отрезок, и день — половинчатого состояния не будет.
// Важно: внутри work() ждать (await) можно только запросы этой же транзакции,
// иначе браузер решит, что работа окончена, и закроет транзакцию.
async function transaction(storeNames, mode, work) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Транзакция отменена'));
    work(tx).then(
      (value) => { result = value; },
      (error) => { tx.abort(); reject(error); }
    );
  });
}

const emptyDay = (date) => ({ date, closedAt: null, excused: false, note: '' });

// Отрезки и запись дня за одну дату
export function loadDay(date) {
  return transaction(['segments', 'days'], 'readonly', async (tx) => {
    const segments = await done(tx.objectStore('segments').index('byDate').getAll(date));
    const day = (await done(tx.objectStore('days').get(date))) || emptyDay(date);
    return { segments, day };
  });
}

// Все отрезки и дни, сгруппированные по дате (для проверки незакрытых смен).
// Записей немного (около тысячи в год), поэтому читаем всё разом.
export function loadAll() {
  return transaction(['segments', 'days'], 'readonly', async (tx) => {
    const segments = await done(tx.objectStore('segments').getAll());
    const days = await done(tx.objectStore('days').getAll());
    const segmentsByDate = {};
    for (const s of segments) (segmentsByDate[s.date] ||= []).push(s);
    const daysByDate = {};
    for (const d of days) daysByDate[d.date] = d;
    return { segmentsByDate, daysByDate };
  });
}

// «Старт» и «Закончить паузу»: новый рабочий отрезок; день снова открыт.
export function startSegment(date, now) {
  return transaction(['segments', 'days'], 'readwrite', async (tx) => {
    const segments = tx.objectStore('segments');
    // Защита: если отрезок уже идёт, второй не открываем
    const existing = await done(segments.index('byDate').getAll(date));
    if (existing.some((s) => s.end === null)) return;
    const days = tx.objectStore('days');
    const day = (await done(days.get(date))) || emptyDay(date);
    day.closedAt = null;
    await done(days.put(day));
    await done(segments.add({ date, start: now, end: null, project: null, edited: null }));
  });
}

// Закрыть открытый отрезок дня (если он есть). edited — пометка «исправлено» или null.
async function closeOpenSegment(tx, date, end, edited) {
  const store = tx.objectStore('segments');
  const segments = await done(store.index('byDate').getAll(date));
  const open = segments.find((s) => s.end === null);
  if (open) {
    open.end = end;
    if (edited) open.edited = { at: edited, original: { start: open.start, end: null } };
    await done(store.put(open));
  }
}

// «Пауза»: рабочий отрезок заканчивается сейчас.
export function pauseSegment(date, now) {
  return transaction(['segments'], 'readwrite', (tx) => closeOpenSegment(tx, date, now, null));
}

// ---- Настройки (этап 4) ----

// Все сохранённые настройки: { weeklyHours: 30, workDays: 5 }.
// Чего нет в базе — того нет и здесь; значения по умолчанию добавляет model.js.
export function loadSettings() {
  return transaction(['settings'], 'readonly', async (tx) => {
    const rows = await done(tx.objectStore('settings').getAll());
    const settings = {};
    for (const row of rows) settings[row.key] = row.value;
    return settings;
  });
}

export function saveSetting(key, value) {
  return transaction(['settings'], 'readwrite', async (tx) => {
    await done(tx.objectStore('settings').put({ key, value }));
  });
}

// ---- Статистика (этап 4) ----

// Всё сразу: отрезки и дни по датам, закрытые недели, настройки — одной транзакцией.
export function loadEverything() {
  return transaction(['segments', 'days', 'weeks', 'settings'], 'readonly', async (tx) => {
    const segments = await done(tx.objectStore('segments').getAll());
    const days = await done(tx.objectStore('days').getAll());
    const weeks = await done(tx.objectStore('weeks').getAll());
    const rows = await done(tx.objectStore('settings').getAll());
    const segmentsByDate = {};
    for (const s of segments) (segmentsByDate[s.date] ||= []).push(s);
    const daysByDate = {};
    for (const d of days) daysByDate[d.date] = d;
    const settings = {};
    for (const row of rows) settings[row.key] = row.value;
    return { segmentsByDate, daysByDate, weeks, settings };
  });
}

// Галочка «Уважительная причина» и заметка к ней
export function setExcused(date, excused, note) {
  return transaction(['days'], 'readwrite', async (tx) => {
    const days = tx.objectStore('days');
    const day = (await done(days.get(date))) || emptyDay(date);
    day.excused = excused;
    day.note = excused ? note : '';
    await done(days.put(day));
  });
}

// «Закрыть неделю»: запомнить сальдо и норму на момент закрытия
export function closeWeek(record) {
  return transaction(['weeks'], 'readwrite', async (tx) => {
    await done(tx.objectStore('weeks').put(record));
  });
}

// «Открыть снова»: запись недели удаляется, её сальдо уходит из общего
export function reopenWeek(monday) {
  return transaction(['weeks'], 'readwrite', async (tx) => {
    await done(tx.objectStore('weeks').delete(monday));
  });
}

// ---- Резервная копия (этап 6) ----

const ALL_STORES = ['segments', 'days', 'weeks', 'settings'];

// Содержимое всех хранилищ как есть — для файла копии
export function dumpAll() {
  return transaction(ALL_STORES, 'readonly', async (tx) => {
    const dump = {};
    for (const name of ALL_STORES) dump[name] = await done(tx.objectStore(name).getAll());
    return dump;
  });
}

// Заменить ВСЕ данные данными из копии. Одна транзакция: если что-то не запишется,
// не запишется ничего, и на телефоне останутся старые данные, а не половина новых.
// Дата последней копии — свойство этого телефона, она из копии не берётся и не стирается.
export function replaceAll(dump) {
  return transaction(ALL_STORES, 'readwrite', async (tx) => {
    const old = await done(tx.objectStore('settings').get('lastBackup'));
    for (const name of ALL_STORES) {
      const store = tx.objectStore(name);
      await done(store.clear());
      for (const record of dump[name]) await done(store.put(record));
    }
    // Дата последней копии — более поздняя из двух: с телефона или дата самой копии.
    // Данные только что взяты из этой копии, значит, на момент её создания они сохранены
    // (иначе после «Удалить все данные» + восстановления сразу висело бы «копия не делалась N дней»).
    const lastBackup = Math.max(old ? old.value : 0, dump.createdAt || 0);
    if (lastBackup) await done(tx.objectStore('settings').put({ key: 'lastBackup', value: lastBackup }));
  });
}

// «Удалить все данные»: очистить все хранилища одной транзакцией.
// Язык остаётся — иначе интерфейс сам переключился бы на русский.
export function wipeAll() {
  return transaction(ALL_STORES, 'readwrite', async (tx) => {
    const lang = await done(tx.objectStore('settings').get('lang'));
    for (const name of ALL_STORES) await done(tx.objectStore(name).clear());
    if (lang) await done(tx.objectStore('settings').put(lang));
  });
}

// ---- Правка записей (этап 3) ----

// Общая обёртка для правки, добавления и удаления: после изменения отрезков
// согласуем момент закрытия дня (closedAt).
// Если день был «не начат» или «закончен», он и после правки закончен,
// а конец дня = конец последней записи. Иначе ручная запись в пустой день
// включила бы «паузу», которая тикает до сих пор.
function changeDay(date, change) {
  return transaction(['segments', 'days'], 'readwrite', async (tx) => {
    const store = tx.objectStore('segments');
    const days = tx.objectStore('days');
    const before = await done(store.index('byDate').getAll(date));
    const day = (await done(days.get(date))) || emptyDay(date);
    const wasClosed = before.length === 0 || day.closedAt !== null;

    await change(store, before);

    const after = await done(store.index('byDate').getAll(date));
    if (after.length === 0) {
      day.closedAt = null; // всё удалено — день снова «не начат»
    } else if (wasClosed && after.every((s) => s.end !== null)) {
      day.closedAt = Math.max(...after.map((s) => s.end));
    }
    await done(days.put(day));
  });
}

// Исправить отрезок. Исходные значения запоминаются при ПЕРВОЙ правке и дальше не меняются.
// У записи, добавленной вручную, исходных значений нет (original: null).
export function updateSegment(date, id, start, end, now) {
  return changeDay(date, async (store, segments) => {
    const seg = segments.find((s) => s.id === id);
    if (!seg || (seg.start === start && seg.end === end)) return; // ничего не изменилось
    const original = seg.edited ? seg.edited.original : { start: seg.start, end: seg.end };
    seg.start = start;
    seg.end = end;
    seg.edited = { at: now, original };
    await done(store.put(seg));
  });
}

// «+ Добавить запись»: готовый рабочий отрезок, сразу с пометкой «исправлено».
export function addSegment(date, start, end, now) {
  return changeDay(date, async (store) => {
    await done(store.add({ date, start, end, project: null, edited: { at: now, original: null } }));
  });
}

export function deleteSegment(date, id) {
  return changeDay(date, async (store) => {
    await done(store.delete(id));
  });
}

// «Стоп» (и ответ на «Во сколько ты закончил?»): отрезок закрыт, день закрыт.
// editedAt задан — время введено вручную, отрезок получает пометку «исправлено».
export function closeDay(date, at, editedAt = null) {
  return transaction(['segments', 'days'], 'readwrite', async (tx) => {
    await closeOpenSegment(tx, date, at, editedAt);
    const days = tx.objectStore('days');
    const day = (await done(days.get(date))) || emptyDay(date);
    day.closedAt = at;
    await done(days.put(day));
  });
}
