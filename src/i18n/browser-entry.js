import i18next from 'i18next';
import enCommon from './locales/en/common.json';
import siCommon from './locales/si/common.json';

const i18n = i18next.createInstance();
const STORAGE_KEY = 'salaryProLanguage';
const INDEX_SELECTOR = '[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria-label]';
const indexedElements = new Set();

function readSavedLanguage() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'si' ? 'si' : 'en';
  } catch {
    return 'en';
  }
}

const resources = {
  en: { translation: enCommon },
  si: { translation: siCommon }
};

const ready = i18n.init({
  lng: readSavedLanguage(),
  fallbackLng: 'en',
  resources,
  defaultNS: 'translation',
  ns: ['translation'],
  interpolation: { escapeValue: false },
  returnNull: false,
  returnEmptyString: false,
  initImmediate: false
});

function languageCode() {
  return i18n.language === 'si' || i18n.language?.startsWith('si-') ? 'si' : 'en';
}

function isElement(value) {
  return typeof Element !== 'undefined' && value instanceof Element;
}

function registerElement(element) {
  if (!isElement(element) || indexedElements.has(element)) return false;
  if (typeof element.matches !== 'function' || !element.matches(INDEX_SELECTOR)) return false;
  indexedElements.add(element);
  return true;
}

function applyElement(element) {
  if (!isElement(element)) return;

  const textKey = element.getAttribute('data-i18n');
  if (textKey) {
    const translated = i18n.t(textKey);
    if (element.textContent !== translated) element.textContent = translated;
  }

  const attributes = [
    ['data-i18n-placeholder', 'placeholder'],
    ['data-i18n-title', 'title'],
    ['data-i18n-aria-label', 'aria-label']
  ];

  for (const [dataAttribute, targetAttribute] of attributes) {
    const key = element.getAttribute(dataAttribute);
    if (!key) continue;
    const translated = i18n.t(key);
    if (element.getAttribute(targetAttribute) !== translated) {
      element.setAttribute(targetAttribute, translated);
    }
  }
}

function registerSubtree(root = document) {
  if (!root) return 0;
  let count = 0;
  if (isElement(root) && registerElement(root)) count++;

  if (typeof root.querySelectorAll === 'function') {
    root.querySelectorAll(INDEX_SELECTOR).forEach(element => {
      if (registerElement(element)) count++;
    });
  }
  return count;
}

function applyIndexed() {
  let applied = 0;
  for (const element of indexedElements) {
    if (element.isConnected === false) {
      indexedElements.delete(element);
      continue;
    }
    applyElement(element);
    applied++;
  }

  document.documentElement.lang = languageCode();
  document.documentElement.dataset.appLanguage = languageCode();
  return applied;
}

function apply(root = document) {
  if (!i18n.isInitialized || !root) return false;
  registerSubtree(root);

  if (isElement(root)) applyElement(root);
  if (typeof root.querySelectorAll === 'function') {
    root.querySelectorAll(INDEX_SELECTOR).forEach(applyElement);
  }

  document.documentElement.lang = languageCode();
  document.documentElement.dataset.appLanguage = languageCode();
  return true;
}

async function changeLanguage(language) {
  const next = language === 'si' ? 'si' : 'en';
  await ready;
  if (languageCode() !== next) {
    await i18n.changeLanguage(next);
  }

  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Language still changes for this session when storage is unavailable.
  }

  // The initial document scan is done once by ready/apply. Language switches
  // only revisit the small set of already indexed, keyed UI elements.
  applyIndexed();
  return next;
}

function locale() {
  return languageCode() === 'si' ? 'si-LK' : 'en-LK';
}

function formatNumber(value, options = {}) {
  return new Intl.NumberFormat(locale(), options).format(value);
}

function formatDate(value, options = { year: 'numeric', month: 'long', day: 'numeric' }) {
  return new Intl.DateTimeFormat(locale(), options).format(value instanceof Date ? value : new Date(value));
}

function observeDynamicContent() {
  if (!document.body || typeof MutationObserver === 'undefined') return;

  const observer = new MutationObserver(records => {
    if (!i18n.isInitialized) return;
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (isElement(node)) apply(node);
        const parent = node.parentElement;
        const keyedParent = parent?.closest?.(INDEX_SELECTOR);
        if (keyedParent) {
          registerElement(keyedParent);
          applyElement(keyedParent);
        }
      }
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

ready.then(() => {
  apply(document);
  observeDynamicContent();
}).catch(error => {
  console.error('[SalaryProI18n] Initialization failed; legacy translations remain available.', error);
});

window.SalaryProI18n = Object.freeze({
  ready,
  t: (key, options) => i18n.t(key, options),
  changeLanguage,
  apply,
  applyIndexed,
  get indexedElementCount() { return indexedElements.size; },
  get language() { return languageCode(); },
  locale,
  formatNumber,
  formatDate
});
