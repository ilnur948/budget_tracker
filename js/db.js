const DB_NAME = 'budget-db';
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('transactions')) {
        const s = db.createObjectStore('transactions', { keyPath: 'id' });
        s.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('categories')) {
        const s = db.createObjectStore('categories', { keyPath: 'id' });
        s.createIndex('name', 'name', { unique: true });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    try { result = fn(s); } catch (e) { reject(e); return; }
    t.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());

// ---- Транзакции ----
export async function getAllTransactions() {
  return tx('transactions', 'readonly', (s) => s.getAll());
}
export async function putTransaction(data) {
  const record = {
    id: data.id || uid(),
    amount: Number(data.amount),
    type: data.type, // 'income' | 'expense'
    categoryId: data.categoryId || '',
    date: data.date,
    note: data.note || '',
    updatedAt: Date.now(),
  };
  await tx('transactions', 'readwrite', (s) => s.put(record));
  return record;
}
export async function deleteTransaction(id) {
  return tx('transactions', 'readwrite', (s) => s.delete(id));
}

// ---- Категории ----
const DEFAULT_CATEGORIES = [
  'Продукты', 'Транспорт', 'Жильё', 'Развлечения', 'Здоровье', 'Прочее',
];

export async function getAllCategories() {
  return tx('categories', 'readonly', (s) => s.getAll());
}
export async function putCategory(name) {
  const record = { id: uid(), name: name.trim() };
  await tx('categories', 'readwrite', (s) => s.add(record));
  return record;
}
export async function deleteCategory(id) {
  return tx('categories', 'readwrite', (s) => s.delete(id));
}

export async function ensureDefaults() {
  const db = await openDb();
  const count = await new Promise((res) => {
    const t = db.transaction('categories', 'readonly');
    const req = t.objectStore('categories').count();
    req.onsuccess = () => res(req.result);
  });
  if (count === 0) {
    for (const name of DEFAULT_CATEGORIES) {
      await tx('categories', 'readwrite', (s) => s.add({ id: uid(), name }));
    }
  }
}

// ---- Экспорт/импорт ----
export async function exportData() {
  const [transactions, categories] = await Promise.all([getAllTransactions(), getAllCategories()]);
  return { version: 1, exportedAt: new Date().toISOString(), transactions, categories };
}
export async function importData(data) {
  if (!data || !Array.isArray(data.transactions) || !Array.isArray(data.categories)) {
    throw new Error('Неверный формат файла');
  }
  await Promise.all([
    tx('transactions', 'readwrite', (s) => { s.clear(); data.transactions.forEach((r) => s.put(r)); }),
    tx('categories', 'readwrite', (s) => { s.clear(); data.categories.forEach((r) => s.put(r)); }),
  ]);
}
