'use strict';

(function attachPaysheetParser(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SalaryPaysheetParser = api;
})(typeof self !== 'undefined' ? self : this, function createPaysheetParser() {
  function amountCandidates(line) {
    const matches = String(line || '').match(/(?:\d{1,3}(?:[,\s]\d{3})+|\d{4,})(?:\.\d{1,2})?|\d{1,3}\.\d{2}/g) || [];
    return matches.map(value => Number(value.replace(/[,\s]/g, ''))).filter(value => Number.isFinite(value) && value >= 0);
  }
  function lineAmount(line) {
    const amounts = amountCandidates(line);
    return amounts.length ? amounts[amounts.length - 1] : null;
  }
  function money(value) { return Number(Number(value).toFixed(2)); }

  // Prefer the last decimal money token after an allowance label. OCR sometimes
  // joins a nearby serial/column digit with a space-grouped number, e.g.
  // "Travelling 3 700.00" for the printed amount "700.00".
  function labeledMoneyAmount(line, pattern) {
    const match = pattern.exec(line);
    if (!match) return lineAmount(line);
    const tail = line.slice(match.index + match[0].length);
    const decimals = tail.match(/(?:\d{1,3}(?:,\d{3})+|\d{4,}|\d{1,3})\.\d{2}\b/g) || [];
    if (decimals.length) return Number(decimals[decimals.length - 1].replace(/,/g, ''));
    return lineAmount(tail);
  }

  function parse(text) {
    const source = String(text || '');
    const lines = source.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const findLineAmount = (pattern, exclude) => {
      for (const line of lines) {
        if (!pattern.test(line) || (exclude && exclude.test(line))) continue;
        const amount = lineAmount(line);
        if (amount !== null) return amount;
      }
      return null;
    };
    const findFirstAmountAfterLabel = pattern => {
      for (const line of lines) {
        const match = pattern.exec(line);
        if (!match) continue;
        const amounts = amountCandidates(line.slice(match.index + match[0].length));
        if (amounts.length) return amounts[0];
      }
      return null;
    };

    const gross = findLineAmount(/\bfrom\s*pay\b|\bgross(?:\s*pay)?\b/i);
    const languageIndex = lines.findIndex(line => /\blang(?:uage)?\b/i.test(line));
    const incentiveIndex = lines.findIndex(line => /\bincentive\b|\bbonus\b/i.test(line));
    const colaPattern = /(?:\b(?:c|e|€)\s*\.?\s*(?:o|0)\s*\.?\s*(?:l|1|i|b)\s*\.?\s*a?\b|\bcost\s+of\s+living\b)/i;
    let cola = findLineAmount(colaPattern);
    let colaInferred = false;

    // Railway C.O.L. is printed between Language and Incentive. If OCR mangles
    // the label, read only the intervening earnings row, never a later balance.
    if (cola === null && languageIndex >= 0 && incentiveIndex > languageIndex) {
      for (let i = languageIndex + 1; i < incentiveIndex; i++) {
        const candidate = lineAmount(lines[i]);
        if (candidate !== null && candidate >= 1000) {
          cola = candidate;
          colaInferred = true;
          break;
        }
      }
    }

    const result = {
      basic: findLineAmount(/\bbasic\b/i),
      cola,
      inc: findLineAmount(/\bincentive\b|\bbonus\b/i),
      ot: null,
      bata: null,
      epf: findLineAmount(/\be\s*\.?\s*p\s*\.?\s*f\b|\bprovident\s+fund\b/i),
      ded: findLineAmount(/\btot(?:al)?\s*\.?\s*ded(?:uctions?)?\b/i),
      net: findLineAmount(/\bnet\s*(?:salary|pay)\b|\bn\s*\.?\s*i\s*\.?\s*pay\b|\bn\s*\.?\s*e\s*\.?\s*t\s*\.?\s*p\s*\.?\s*a\s*\.?\s*y\b|\btake\s*home\b/i),
      gross,
      month: null,
      otDerived: false,
      otEstimate: null,
      otExpected: null,
      otMismatch: false,
      otIssue: null,
      dedDerived: false,
      dedEstimate: null,
      dedExpected: null,
      dedMismatch: false,
      dedIssue: null,
      colaInferred,
      colaCorrected: false
    };

    // Allowance rows must be inside Earnings and before Gross Pay. This stops
    // unrelated deduction / previous-balance lines from inflating the total.
    const grossIndex = lines.findIndex(line => /\bfrom\s*pay\b|\bgross(?:\s*pay)?\b/i.test(line));
    const earningsLines = lines.slice(0, grossIndex >= 0 ? grossIndex : lines.length);
    const allowanceLabelPattern = /\blang(?:uage)?\b|\btravell?ing\b|\btravel(?:ing)?\b|\bbata\b|\bbatta\b|\bspecial\s+allowance\b/i;
    const allowanceValues = [];
    for (const line of earningsLines) {
      if (!allowanceLabelPattern.test(line)) continue;
      const value = labeledMoneyAmount(line, allowanceLabelPattern);
      if (value !== null) allowanceValues.push(value);
    }
    // Each matching source row is a separate earning. Equal amounts on two
    // different rows are valid and must both contribute to the allowance total.
    const distinctAllowances = allowanceValues;
    result.bata = distinctAllowances.length
      ? money(distinctAllowances.reduce((sum, value) => sum + value, 0))
      : null;

    // OI / O1 are common OCR confusions for the printed OT label.
    // Ignore hours and days; only payment rows are included.
    const otAmounts = [];
    for (const line of earningsLines) {
      if (!/\b(?:ot|overtime|o[i1])\b/i.test(line) || /\b(?:hrs?|hours|days?)\b/i.test(line)) continue;
      const amount = lineAmount(line);
      if (amount !== null) otAmounts.push(amount);
    }
    // Count each OT source row once. Do not deduplicate by amount: repeated
    // hourly/payment entries can legitimately have the same value.
    const uniqueOtAmounts = otAmounts;
    if (uniqueOtAmounts.length) result.ot = money(uniqueOtAmounts.reduce((sum, value) => sum + value, 0));

    // Correct a leading OCR "1" in C.O.L. (17,800 -> 117,800) only when
    // the uncorrected value cannot fit below Gross Pay and removing that
    // character leaves a valid non-negative OT remainder. Flag for review.
    if (result.cola !== null && result.gross !== null &&
        result.basic !== null && result.inc !== null && result.bata !== null) {
      const knownOt = result.ot || 0;
      const maxCola = money(result.gross - result.basic - result.inc - result.bata - knownOt);
      const rawDigits = String(Math.round(result.cola));
      if (result.cola > maxCola && rawDigits.length >= 5 && rawDigits[0] === '1') {
        const corrected = Number(rawDigits.slice(1));
        if (corrected > 0 && corrected <= maxCola) {
          result.cola = money(corrected);
          result.colaCorrected = true;
        }
      }
    }

    // Gross Pay can provide a cross-check estimate for OT only when all
    // non-OT earnings are known. Never overwrite an OCR-read OT amount, and
    // never place an inferred amount into the employee's confirmed OT field.
    const nonOtEarnings = [result.basic, result.cola, result.inc, result.bata];
    if (result.gross !== null && nonOtEarnings.every(value => value !== null)) {
      const expectedOt = money(result.gross - nonOtEarnings.reduce((sum, value) => sum + value, 0));
      if (expectedOt >= 0) {
        result.otExpected = expectedOt;
        if (result.ot === null) {
          result.otDerived = true;
          result.otEstimate = expectedOt;
        } else if (Math.abs(result.ot - expectedOt) > 0.02) {
          result.otMismatch = true;
        }
      } else {
        result.otIssue = 'known_earnings_exceed_gross';
        result.otMismatch = result.ot !== null;
      }
    }

    // N.I.PAY may be unreadable while "PAID: amount" is clear. Take the first
    // amount after PAID, not the trailing C/R balance.
    if (result.net === null) result.net = findFirstAmountAfterLabel(/\bpaid\b\s*[:=]?/i);

    // Gross minus Net can provide a cross-check estimate for deductions.
    // Preserve any OCR-read deduction value; a disagreement must be reviewed.
    if (result.otIssue === 'known_earnings_exceed_gross') {
      // Gross Pay cannot safely reconcile deductions when it is already below
      // the known non-OT earnings total. Preserve the OCR row but skip the guess.
      result.dedIssue = 'gross_below_known_earnings';
    } else if (result.gross !== null && result.net !== null) {
      const expectedDed = money(result.gross - result.net);
      if (expectedDed >= 0) {
        result.dedExpected = expectedDed;
        if (result.ded === null) {
          result.dedDerived = true;
          result.dedEstimate = expectedDed;
        } else if (Math.abs(result.ded - expectedDed) > 0.02) {
          result.dedMismatch = true;
        }
      } else {
        result.dedIssue = 'net_exceeds_gross';
        result.dedMismatch = result.ded !== null;
      }
    }

    const monthMatch = source.match(/\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)\b[\s,./-]*(20\d{2})\b/i);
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
