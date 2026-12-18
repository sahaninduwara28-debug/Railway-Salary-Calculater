'use strict';

const { test, expect } = require('@playwright/test');

test('a persisted encrypted-vault marker opens recovery controls before IndexedDB access', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('salaryProVaultEnabled', '1');
    localStorage.setItem('firebaseConfig', '{}');
    window.__vaultIndexedDbOpenCount = 0;
    const originalOpen = indexedDB.open.bind(indexedDB);
    indexedDB.open = function (...args) {
      window.__vaultIndexedDbOpenCount += 1;
      return originalOpen(...args);
    };
  });

  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === 'http://127.0.0.1:4173' ? route.continue() : route.abort();
  });

  await page.goto('/', { waitUntil: 'commit', timeout: 15000 });
  await expect(page.locator('#vaultUnlockDialog')).toBeVisible({ timeout: 8000 });
  expect(await page.evaluate(() => window.__vaultIndexedDbOpenCount)).toBe(0);
  await expect(page.locator('#vaultUnlockPassword')).toBeVisible();
});
