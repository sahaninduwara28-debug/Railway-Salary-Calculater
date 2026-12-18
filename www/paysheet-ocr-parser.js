'use strict';

(function attachPaysheetParser(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.SalaryPaysheetParser = api;
  }
})(typeof self !== 'undefined' ? self : this, function createPaysheetParser() {
  function amountCandidates(line) {
    const matches = String(line || '').match(
      /(?:\d{1,3}(?:[,\s]\d{3})+|\d{4,})(?:\.\d{1,2})?|\d{1,3}\.\d{2}/g
    ) || [];
    return matches
      .map(value => Number(value.replace(/[,\s]/g, '')))
      .filter(value => Number.isFinite(value) && value >= 0);
  }

  function parse(text) {
    const source = String(text || '');
    const lines = source.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);

    const findLineAmount = (pattern, exclude) => {
      for (const line of lines) {
        if (!pattern.test(line) || (exclude && exclude.test(line))) continue;
        const amounts = amountCandidates(line);
        if (amounts.length) return amounts[amounts.length - 1];
      }
      return null;
    };

    const sumLineAmounts = pattern => {
      const values = [];
      for (const line of lines) {
        if (!pattern.test(line)) continue;
        const amounts = amountCandidates(line);
        if (amounts.length) values.push(amounts[amounts.length - 1]);
      }
      const distinctValues = Array.from(new Set(values));
      return distinctValues.length
        ? Number(distinctValues.reduce((sum, value) => sum + value, 0).toFixed(2))
        : null;
    };

    const result = {
      basic: findLineAmount(/\bbasic\b/i),
      cola: findLineAmount(/\bc\s*\.?\s*o\s*\.?\s*l\s*\.?\s*a\b|cost\s+of\s+living/i),
      inc: findLineAmount(/\bincentive\b|\bbonus\b/i),
      ot: null,
      bata: sumLineAmounts(/\bbata\b|\bbatta\b|\btravell?ing\b|\btravel(?:ing)?\s+allowance\b|\bspecial\s+allowance\b|\blanguage\s*(?:all(?:owance)?)\b/i),
      epf: findLineAmount(/\be\s*\.?\s*p\s*\.?\s*f\b|\bprovident\s+fund\b/i),
      ded: findLineAmount(/\btot(?:al)?\s*\.?\s*ded(?:uctions?)?\b/i),
      net: findLineAmount(/\bnet\s*(?:salary|pay)\b|\bn\s*\.?\s*i\s*\.?\s*pay\b|\btake\s*home\b/i),
      gross: findLineAmount(/\bfrom\s*pay\b|\bgross(?:\s*pay)?\b/i),
      month: null
    };

    // OT rates are printed on separate rows. Sum only the currency amount at
    // the end of each OT payment row; ignore OT Hrs / hours / days rows.
    const otAmounts = [];
    for (const line of lines) {
      if (!/\bot\b|\bovertime\b/i.test(line) || /\b(?:hrs?|hours|days?)\b/i.test(line)) continue;
      const amounts = amountCandidates(line);
      if (amounts.length) otAmounts.push(amounts[amounts.length - 1]);
    }
    const uniqueOtAmounts = Array.from(new Set(otAmounts));
    if (uniqueOtAmounts.length) {
      result.ot = Number(uniqueOtAmounts.reduce((sum, value) => sum + value, 0).toFixed(2));
    }

    const monthMatch = source.match(
      /\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)\b[\s,./-]*(20\d{2})\b/i
    );
    if (monthMatch) {
      const monthNumbers = {
        jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
        apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
        aug: 8, august: 8, sep: 9, sept: 9, september: 9,
        oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
      };
      const key = monthMatch[1].toLowerCase();
      result.month = monthMatch[2] + '-' + String(monthNumbers[key]).padStart(2, '0');
    }

    return result;
  }

  return { parse, amountCandidates };
});
