/* Adds read-only Railway research answers to Sally without changing existing handlers. */
(function (global) {
  'use strict';
  const original = global.sallyHandleMessage;
  if (typeof original !== 'function' || original.__railwayResearchBridge) return;
  const wrapped = async function (query) {
    try {
      const reference = global.SalaryProRailwayResearch;
      if (reference && typeof reference.handleSallyQuery === 'function' && reference.handleSallyQuery(query)) return;
    } catch (error) {
      console.warn('Sally Railway Research lookup failed; using the standard assistant:', error);
    }
    return original.apply(this, arguments);
  };
  wrapped.__railwayResearchBridge = true;
  global.sallyHandleMessage = wrapped;
})(window);
