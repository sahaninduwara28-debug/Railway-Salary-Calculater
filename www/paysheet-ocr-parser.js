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
      /(?:\\d{1,3}(?:[,\\s]\\d{3})+|\\d{4,})(?:\\.\\d{1,2})?|\\d{1,3}\\.\\d{2}/g
    ) || [];
    return matches
      .map(value => Number(value.replace(/[,\\s]/g, '')))
      .filter(value => Number.isFinite(value) && value >= 0);
  }

  function money(value) {
    return Number(Number(value).toFixed(2));
  }

  function parse(text) {
    const source = String(text || '');
    const lines = source.split(/\\r?\\n/).map(line => line.replace(/\\s+/g, ' ').trim()).filter(Boolean);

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
        ? money(distinctValues.reduce((sum, value) => sum + value, 0))
        : null;
    };

    const result = {
      basic: findLineAmount(/\\bbasic\\b/i),
      // Printed Railway reports commonly use "C.O.L." without a final A.
      // Allow common OCR substitutions for C / L as well.
      cola: findLineAmount(/(?:\\bc\\s*\\.?\\s*o\\s*\\.?\\s*(?:l|1|b)\\s*\\.?\\s*a?\\b|€\\s*\\.?\\s*o\\s*\\.?\\s*(?:l|1|b)\\s*\\.?\\s*a?\\b|cost\\s+of\\s+living)/i),
      inc: findLineAmount(/\\bincentive\\b|\\bbonus\\b/i),
      ot: null,
      bata: sumLineAmounts(/\\bbata\\b|\\bbatta\\b|\\btravell?ing\\b|\\btravel(?:ing)?\\s+allowance\\b|\\bspecial\\s+allowance\\b|\\blang(?:uage)?\\b/i),
      epf: findLineAmount(/\\be\\s*\\.?\\s*p\\s*\\.?\\s*f\\b|\\bprovident\\s+fund\\b/i),
      ded: findLineAmount(/\\btot(?:al)?\\s*\\.?\\s*ded(?:uctions?)?\\b/i),
      net: findLineAmount(/\\bnet\\s*(?:salary|pay)\\b|\\bn\\s*\\.?\\s*i\\s*\\.?\\s*pay\\b|\\btake\\s*home\\b/i),
      gross: findLineAmount(/\\bfrom\\s*pay\\b|\\bgross(?:\\s*pay)?\\b/i),
      month: null,
      otDerived: false,
      dedDerived: false
    };

    // First read the printed OT rows. Hours, days and rate multipliers are not pay.
    const otAmounts = [];
    for (const line of lines) {
      if (!/\\bot\\b|\\bovertime\\b/i.test(line) || /\\b(?:hrs?|hours|days?)\\b/i.test(line)) continue;
      const amounts = amountCandidates(line);
      if (amounts.length) otAmounts.push(amounts[amounts.length - 1]);
    }
    const uniqueOtAmounts = Array.from(new Set(otAmounts));
    if (uniqueOtAmounts.length) {
      result.ot = money(uniqueOtAmounts.reduce((sum, value) => sum + value, 0));
    }

    // Railway earnings are independently printed and must reconcile to From Pay.
    // When OCR misreads one or more OT figures, derive OT only if every other
    // earnings component and the printed gross amount are available.
    const nonOtEarnings = [result.basic, result.cola, result.inc, result.bata];
    if (result.gross !== null && nonOtEarnings.every(value => value !== null)) {
      const derivedOt = money(result.gross - nonOtEarnings.reduce((sum, value) => sum + value, 0));
      const tolerance = Math.max(5, result.gross * 0.001);
      if (derivedOt >= 0 && (result.ot === null || Math.abs(result.ot - derivedOt) > tolerance)) {
        result.ot = derivedOt;
        result.otDerived = true;
      }
    }

    // Total deductions can be reconstructed from the printed gross and net
    // totals when OCR corrupts the Tot.Ded amount. Surface the derivation to UI.
    if (result.gross !== null && result.net !== null) {
      const derivedDed = money(result.gross - result.net);
      const tolerance = Math.max(5, result.gross * 0.001);
      if (derivedDed >= 0 && (result.ded === null || Math.abs(result.ded - derivedDed) > tolerance)) {
        result.ded = derivedDed;
        result.dedDerived = true;
      }
    }

    const monthMatch = source.match(
      /\\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)\\b[\\s,./-]*(20\\d{2})\\b/i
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
