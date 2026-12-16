import i18next from 'i18next';
import enCommon from './locales/en/common.json';
import siCommon from './locales/si/common.json';
import enLegacyUi from './locales/en/legacy-ui.json';
import siLegacyUi from './locales/si/legacy-ui.json';

const i18n = i18next.createInstance();
const STORAGE_KEY = 'salaryProLanguage';

function readSavedLanguage() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'si' ? 'si' : 'en';
  } catch {
    return 'en';
  }
}

const resources = {
  en: { translation: { ...enCommon, legacyUi: enLegacyUi } },
  si: { translation: { ...siCommon, legacyUi: siLegacyUi } }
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

function applyElement(element) {
  if (!(element instanceof Element)) return;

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
    if (key) {
      const translated = i18n.t(key);
      // The observer watches these attributes. Avoid writing an unchanged value,
      // otherwise each observer pass can schedule another identical pass forever.
      if (element.getAttribute(targetAttribute) !== translated) {
        element.setAttribute(targetAttribute, translated);
      }
    }
  }
}

function apply(root = document) {
  if (!i18n.isInitialized || !root) return false;

  if (root instanceof Element) applyElement(root);
  if (typeof root.querySelectorAll === 'function') {
    root.querySelectorAll('[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria-label]')
      .forEach(applyElement);
  }

  document.documentElement.lang = languageCode();
  document.documentElement.dataset.appLanguage = languageCode();
  return true;
}

async function changeLanguage(language) {
  const next = language === 'si' ? 'si' : 'en';
  await ready;
  await i18n.changeLanguage(next);

  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Language still changes for this session when storage is unavailable.
  }

  apply(document);
  document.documentElement.lang = next;
  document.documentElement.dataset.appLanguage = next;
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
      const legacyRoots = new Set();
      if (record.type === 'attributes') {
        apply(record.target);
        legacyRoots.add(record.target);
      } else if (record.type === 'characterData' && record.target.parentElement) {
        legacyRoots.add(record.target);
      }
      for (const node of record.addedNodes || []) {
        if (node instanceof Element) {
          apply(node);
          legacyRoots.add(node);
        } else if (node.nodeType === 3 && node.parentElement) {
          legacyRoots.add(node);
        }
        const parent = node.parentElement;
        const keyedParent = parent?.closest?.('[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria-label]');
        if (keyedParent) apply(keyedParent);
      }
      for (const root of legacyRoots) window.applyLanguage?.(root);
    }
  });

  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title', 'aria-label'] });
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
  get language() { return languageCode(); },
  locale,
  formatNumber,
  formatDate,
  legacyDictionary: language => i18n.getResource(language === 'si' ? 'si' : 'en', 'translation', 'legacyUi') || {}
});
