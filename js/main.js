import { ensureDefaults } from './db.js';
import { setupUi, reload } from './ui.js';
import { setupSwUpdate } from './sw-update.js';

async function boot() {
  await ensureDefaults();
  await reload();
  setupUi();
  setupSwUpdate();
}

boot().catch((e) => console.error(e));
