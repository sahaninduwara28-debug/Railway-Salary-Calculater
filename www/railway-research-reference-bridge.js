/* Lazily connect read-only Railway research answers to Sally without changing existing handlers. */
(function (global) {
  'use strict';
  const original = global.sallyHandleMessage;
  if (typeof original !== 'function' || original.__railwayResearchBridge) return;

  function looksLikeRailwayResearchQuestion(query) {
    const text = String(query || '');
    return /railway|sri lanka rail|department of railways|circular|circulars|service minute|establishment code|public administration|transport ministry|railway regulation|railway policy|දුම්රිය|චක්‍රලේඛ|සේවා ව්‍යවස්ථා|බඳවාගැනීම්|උසස්වීම්|දීමනා|පරිපාලන චක්‍රලේඛ/i.test(text);
  }

  const wrapped = async function (query) {
    try {
      let reference = global.SalaryProRailwayResearch;
      if ((!reference || typeof reference.handleSallyQuery !== 'function') &&
          looksLikeRailwayResearchQuestion(query)) {
        const loader = global.SalaryProRailwayResearchLoader;
        if (loader && typeof loader.load === 'function') {
          await loader.load();
          reference = global.SalaryProRailwayResearch;
        }
      }
      if (reference && typeof reference.handleSallyQuery === 'function' &&
          reference.handleSallyQuery(query)) return;
    } catch (error) {
      console.warn('Sally Railway Research lookup failed; using the standard assistant:', error);
    }
    return original.apply(this, arguments);
  };
  wrapped.__railwayResearchBridge = true;
  global.sallyHandleMessage = wrapped;
})(window);
