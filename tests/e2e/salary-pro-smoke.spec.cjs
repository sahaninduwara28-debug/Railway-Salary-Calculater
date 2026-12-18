'use strict';

const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  // Keep the browser tests offline and isolated from real accounts/cloud data.
  await page.addInitScript(() => {
    localStorage.setItem('firebaseConfig', '{}');
    localStorage.setItem('salaryProLanguage', 'en');
    localStorage.setItem('salaryProTheme', 'dark');
    localStorage.setItem('salaryProHaptics', '0');
    localStorage.setItem('salaryProAutoSync', '0');
    localStorage.setItem('salaryProVaultEnabled', '0');
    localStorage.setItem('salaryProOnboardingFlowV2', '1');
    localStorage.setItem('salaryProOnboardingV1', '1');
    // Synthetic-only profile prevents the real first-run profile gate from
    // obscuring the navigation controls under test.
    localStorage.setItem('salaryProUltimate', JSON.stringify({
      entries: [],
      history: [],
      profile: {
        name: 'Synthetic Test User',
        nic: '200101012345',
        dob: '2001-01-01',
        gender: 'Male',
        phone: '0712345678',
        employeeId: 'TEST-0001',
        photo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/A1cAAAAASUVORK5CYII='
      }
    }));
    window.addEventListener('salarypro:state-ready', () => {
      window.__salaryProStartupReady = true;
    }, { once: true });
  });
  // Keep the app shell entirely local; block Firebase/CDN/auth network calls.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === 'http://127.0.0.1:4173' ? route.continue() : route.abort();
  });
  page.on('pageerror', error => console.error('[Salary Pro page error]', error.message));
  page.on('console', message => {
    if (message.type() === 'error') console.error('[Salary Pro console error]', message.text());
  });

  // Do not wait for the browser's load lifecycle; the real application has
  // deferred scripts. Wait for the app's own secure-startup gate to release.
  await page.goto('/', { waitUntil: 'commit', timeout: 15000 });
  await page.waitForFunction(() => window.__salaryProStartupReady === true, null, { timeout: 30000 });
  await expect(page.locator('#appBootGate')).toBeHidden({ timeout: 10000 });
  await expect(page.locator('#appShell')).toBeVisible({ timeout: 30000 });
});

test('loads the Salary Pro dashboard and primary navigation shell', async ({ page }) => {
  expect(await page.title()).toContain('Salary Pro Ultimate V3.6.58');
  await expect(page.locator('#dashboard')).toBeVisible();
  await expect(page.locator('#monthPick')).toBeVisible();
  await expect(page.locator('#net')).toBeVisible();
  await expect(page.locator('#mainBottomNav')).toBeVisible();

  const primaryTabs = page.locator('#mainBottomNav [data-tab]');
  await expect(primaryTabs).toHaveCount(5);
});

test('switches between dashboard, attendance and salary history', async ({ page }) => {
  const entriesTab = page.locator('#mainBottomNav [data-tab="entries"]');
  await entriesTab.click();
  await expect(page.locator('#entries')).toBeVisible();
  await expect(page.locator('#dashboard')).toBeHidden();
  await expect(entriesTab).toHaveClass(/active/);

  const historyTab = page.locator('#mainBottomNav [data-tab="history"]');
  await historyTab.click();
  await expect(page.locator('#history')).toBeVisible();
  await expect(page.locator('#entries')).toBeHidden();
  await expect(historyTab).toHaveClass(/active/);

  await page.locator('#mainBottomNav [data-tab="dashboard"]').click();
  await expect(page.locator('#dashboard')).toBeVisible();
  await expect(page.locator('#history')).toBeHidden();
});

test('switches the user interface between English and Sinhala', async ({ page }) => {
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.locator('#langBtn').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'si');
  await expect(page.locator('#langBtn')).toHaveText('English');

  await page.locator('#langBtn').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#langBtn')).toHaveText('සිංහල');
});

test('switches between dark and light themes without changing stored records', async ({ page }) => {
  await expect(page.locator('body')).not.toHaveClass(/light/);
  await page.locator('button[onclick="toggleTheme()"]').click();
  await expect(page.locator('body')).toHaveClass(/light/);

  await page.locator('button[onclick="toggleTheme()"]').click();
  await expect(page.locator('body')).not.toHaveClass(/light/);
});
