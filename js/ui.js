import { getState, setState, subscribe } from './state.js';
import * as db from './db.js';

const $ = (sel) => document.querySelector(sel);
const fmt = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2 });
const monthKey = (d) => (d || '').slice(0, 7); // YYYY-MM

function currentMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function catName(id) {
  const c = getState().categories.find((c) => c.id === id);
  return c ? c.name : (id ? '—' : 'Без категории');
}

export async function reload() {
  const [transactions, categories] = await Promise.all([db.getAllTransactions(), db.getAllCategories()]);
  transactions.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt - a.updatedAt));
  setState({ transactions, categories });
}

export function setupUi() {
  // тема
  const savedTheme = localStorage.getItem('theme');
  if (savedTheme) document.documentElement.dataset.theme = savedTheme;
  $('#theme-toggle').addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = cur;
    localStorage.setItem('theme', cur);
  });

  // дата по умолчанию
  const today = new Date().toISOString().slice(0, 10);
  $('#tx-date').value = today;
  $('#filter-month').value = currentMonthKey();

  // форма транзакции
  $('#tx-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editingId = $('#tx-id').value || null;
    const data = {
      id: editingId || undefined,
      amount: $('#tx-amount').value,
      type: $('#tx-type').value,
      categoryId: $('#tx-category').value,
      date: $('#tx-date').value,
      note: $('#tx-note').value.trim(),
    };
    await db.putTransaction(data);
    resetForm();
    await reload();
  });
  $('#tx-cancel').addEventListener('click', resetForm);

  // фильтры
  $('#search').addEventListener('input', (e) => {
    setState({ filters: { ...getState().filters, search: e.target.value.trim().toLowerCase() } });
  });
  $('#filter-type').addEventListener('change', (e) => {
    setState({ filters: { ...getState().filters, type: e.target.value } });
  });
  $('#filter-month').addEventListener('change', (e) => {
    setState({ filters: { ...getState().filters, month: e.target.value } });
  });

  // удаление/редактирование через делегирование
  $('#tx-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === 'delete') {
      if (confirm('Удалить запись?')) {
        await db.deleteTransaction(id);
        await reload();
      }
    }
    if (btn.dataset.action === 'edit') {
      const t = getState().transactions.find((x) => x.id === id);
      if (!t) return;
      $('#tx-id').value = t.id;
      $('#tx-amount').value = t.amount;
      $('#tx-type').value = t.type;
      $('#tx-category').value = t.categoryId || '';
      $('#tx-date').value = t.date;
      $('#tx-note').value = t.note || '';
      $('#tx-submit').textContent = 'Сохранить';
      $('#tx-cancel').classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  // категории — модалка
  $('#manage-cats').addEventListener('click', () => {
    renderCats();
    $('#cats-dialog').showModal();
  });
  $('#cats-close').addEventListener('click', () => $('#cats-dialog').close());
  $('#cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#cat-name').value.trim();
    if (!name) return;
    try {
      await db.putCategory(name);
      $('#cat-name').value = '';
      await reload();
      renderCats();
    } catch {
      alert('Такая категория уже есть');
    }
  });
  $('#cats-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-cat]');
    if (!btn) return;
    if (confirm('Удалить категорию? У записей она станет «Без категории».')) {
      await db.deleteCategory(btn.dataset.delCat);
      await reload();
      renderCats();
    }
  });

  // экспорт/импорт
  $('#export-btn').addEventListener('click', async () => {
    const data = await db.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `budget-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('#import-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!confirm('Импорт заменит все текущие данные. Продолжить?')) { e.target.value = ''; return; }
    try {
      const text = await file.text();
      await db.importData(JSON.parse(text));
      await reload();
      alert('Импорт завершён');
    } catch (err) {
      alert('Ошибка импорта: ' + err.message);
    } finally {
      e.target.value = '';
    }
  });

  subscribe(render);
  render(getState());
}

function resetForm() {
  $('#tx-form').reset();
  $('#tx-id').value = '';
  $('#tx-date').value = new Date().toISOString().slice(0, 10);
  $('#tx-submit').textContent = 'Добавить';
  $('#tx-cancel').classList.add('hidden');
}

function render(state) {
  // категории в селект
  const sel = $('#tx-category');
  const cur = sel.value;
  sel.innerHTML = '<option value="">Без категории</option>' +
    state.categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  sel.value = cur;

  // фильтрация
  const f = state.filters;
  const month = f.month || currentMonthKey();
  const visible = state.transactions.filter((t) => {
    if (f.type && t.type !== f.type) return false;
    if (month && monthKey(t.date) !== month) return false;
    if (f.search) {
      const hay = (t.note || '').toLowerCase() + ' ' + catName(t.categoryId).toLowerCase();
      if (!hay.includes(f.search)) return false;
    }
    return true;
  });

  // дашборд — по всем транзакциям месяца
  const monthTx = state.transactions.filter((t) => monthKey(t.date) === month);
  const income = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const allBalance = state.transactions.reduce(
    (s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0
  );
  $('#balance').textContent = fmt.format(allBalance);
  $('#income-total').textContent = fmt.format(income);
  $('#expense-total').textContent = fmt.format(expense);

  // список
  const list = $('#tx-list');
  list.innerHTML = visible.map((t) => {
    const sign = t.type === 'income' ? '+' : '−';
    const cls = t.type === 'income' ? 'tx-income' : 'tx-expense';
    return `
      <li class="tx-item ${cls}">
        <div class="tx-main">
          <span class="tx-cat">${escapeHtml(catName(t.categoryId))}</span>
          <span class="tx-date">${t.date}</span>
          ${t.note ? `<span class="tx-note">${escapeHtml(t.note)}</span>` : ''}
        </div>
        <span class="tx-amount">${sign}${fmt.format(t.amount)}</span>
        <div class="tx-actions">
          <button class="icon-btn" data-action="edit" data-id="${t.id}" title="Изменить">✏️</button>
          <button class="icon-btn" data-action="delete" data-id="${t.id}" title="Удалить">🗑️</button>
        </div>
      </li>`;
  }).join('');
  $('#empty-state').classList.toggle('hidden', visible.length > 0);
}

function renderCats() {
  const list = $('#cats-list');
  list.innerHTML = getState().categories.map((c) =>
    `<li><span>${escapeHtml(c.name)}</span><button class="icon-btn" data-del-cat="${c.id}">🗑️</button></li>`
  ).join('') || '<li class="empty">Категорий нет</li>';
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
