/* Salary Pro Ultimate – optional Sri Lanka Railways profile reference.
 * Offline-first. This module does not set salary rules, pay codes, payroll
 * grades, or required profile fields.
 */
(function () {
  'use strict';
  const DATA_URL = './data/railway-profile-reference-v1.json';
  const DATASET_VERSION = '1.0.2';
  let referenceData = null;
  const byId = (id) => document.getElementById(id);

  function setStatus(message, isError) {
    const el = byId('p_railwayMasterStatus');
    if (!el) return;
    el.textContent = message;
    el.dataset.state = isError ? 'error' : 'ready';
  }
  function populateDatalist(id, values) {
    const list = byId(id);
    if (!list) return;
    list.replaceChildren();
    [...new Set((values || []).filter((value) => typeof value === 'string' && value.trim()))]
      .forEach((value) => {
        const option = document.createElement('option');
        option.value = value;
        list.appendChild(option);
      });
  }
  function normalize(value) { return String(value || '').trim().toLocaleLowerCase(); }
  function findDesignation(value) {
    if (!referenceData || !value) return null;
    const target = normalize(value);
    const matches = referenceData.roles.filter((role) =>
      normalize(role.n) === target ||
      (Array.isArray(role.aliases) && role.aliases.some((alias) => normalize(alias) === target))
    );
    if (matches.length > 1) return { ambiguous: true };
    return matches[0] || null;
  }
  function restoreSavedProfileFields() {
    if (typeof window.loadProfile === 'function') {
      try { window.loadProfile(); }
      catch (error) { console.warn('[Railway profile reference] Existing profile reload skipped:', error); }
    }
  }
  function clearPreviousAutoFill(input) {
    if (!input) return;
    const previousAutoValue = input.dataset.railwayAutoValue;
    if (previousAutoValue && input.value === previousAutoValue) input.value = '';
    delete input.dataset.railwayAutoValue;
  }
  function setAutoFillValue(input, value) {
    if (!input || !value) return;
    if (input.value.trim()) return; // Never overwrite an employee-entered value.
    input.value = value;
    input.dataset.railwayAutoValue = value;
  }
  function bindManualFieldProtection() {
    ['p_railwayServiceCategory', 'p_railwayRecruitmentSchemeCode', 'p_railwayGrade']
      .forEach((id) => {
        const input = byId(id);
        if (!input || input.dataset.railwayManualBound === '1') return;
        input.dataset.railwayManualBound = '1';
        input.addEventListener('input', () => { delete input.dataset.railwayAutoValue; });
      });
  }
  function clearIfEqualToPreviousMapping(input, previousValue) {
    if (input && previousValue && input.value === previousValue) input.value = '';
  }
  function applyDesignationMatch(showStatus) {
    const designationInput = byId('p_designation');
    if (!designationInput || !referenceData) return;
    const lookup = findDesignation(designationInput.value);
    const ambiguous = !!(lookup && lookup.ambiguous);
    const role = ambiguous ? null : lookup;
    const idInput = byId('p_railwayDesignationId');
    const categoryInput = byId('p_railwayServiceCategory');
    const schemeInput = byId('p_railwayRecruitmentSchemeCode');
    const gradeInput = byId('p_railwayGrade');
    const previousRoleId = idInput && idInput.value;
    const previousRole = previousRoleId
      ? referenceData.roles.find((item) => item.i === previousRoleId)
      : null;

    // Persisted designation IDs also let us clear an old mapped value after
    // an app restart, without clearing a value that was changed manually.
    if (previousRole && (!role || previousRole.i !== role.i)) {
      clearIfEqualToPreviousMapping(categoryInput, previousRole.c);
      clearIfEqualToPreviousMapping(schemeInput, previousRole.s);
      clearIfEqualToPreviousMapping(gradeInput,
        Array.isArray(previousRole.g) && previousRole.g.length === 1 ? previousRole.g[0] : null);
    }
    if (idInput) idInput.value = role ? role.i : '';
    clearPreviousAutoFill(categoryInput);
    clearPreviousAutoFill(schemeInput);
    clearPreviousAutoFill(gradeInput);

    if (role) {
      setAutoFillValue(categoryInput, role.c);
      setAutoFillValue(schemeInput, role.s);
      if (Array.isArray(role.g) && role.g.length === 1) setAutoFillValue(gradeInput, role.g[0]);
      populateDatalist('railwayGradeOptions', role.g && role.g.length ? role.g : referenceData.grades);
      if (showStatus) setStatus('Matched official reference: ' + role.n + '. Unverified fields remain editable. This does not affect salary calculations. / නිල නාමාවලියට ගැළපුණා. තහවුරු නොකළ ක්ෂේත්‍ර වෙනස් කළ හැකියි.', false);
    } else {
      populateDatalist('railwayGradeOptions', referenceData.grades);
      if (showStatus && designationInput.value.trim()) {
        if (ambiguous) {
          setStatus('This designation appears in multiple official records. No category or grade was auto-selected; please verify manually. / මෙම තනතුරු නාමය නිල වාර්තා කිහිපයක ඇති නිසා කාණ්ඩය හෝ ශ්‍රේණිය ස්වයංක්‍රීයව තෝරා නැත.', false);
        } else {
          setStatus('No exact reference match. You can keep the designation as free text. / නිශ්චිත ගැළපීමක් නැත. ඔබට තනතුර අතින් ඇතුළත් කළ හැකියි.', false);
        }
      }
    }
  }
  function bindDesignationInput() {
    const input = byId('p_designation');
    if (!input || input.dataset.railwayMasterBound === '1') return;
    input.dataset.railwayMasterBound = '1';
    input.addEventListener('input', () => applyDesignationMatch(false));
    input.addEventListener('change', () => applyDesignationMatch(true));
    input.addEventListener('blur', () => applyDesignationMatch(true));
  }
  function validateReferenceData(data) {
    if (!data || data.v !== DATASET_VERSION || !Array.isArray(data.roles) ||
        !Array.isArray(data.categories) || !Array.isArray(data.departments) ||
        !Array.isArray(data.units) || !Array.isArray(data.grades)) {
      throw new Error('Unsupported or incomplete Railway reference data.');
    }
    const ids = new Set();
    for (const role of data.roles) {
      if (!role || typeof role.i !== 'string' || typeof role.n !== 'string' ||
          !Array.isArray(role.g)) throw new Error('Invalid designation record.');
      if (ids.has(role.i)) throw new Error('Duplicate designation identifier: ' + role.i);
      ids.add(role.i);
      if (role.c && !data.categories.includes(role.c)) throw new Error('Unknown service category on ' + role.i);
    }
    return true;
  }
  async function init() {
    const designationInput = byId('p_designation');
    if (!designationInput) return;
    bindDesignationInput();
    bindManualFieldProtection();
    try {
      const response = await fetch(DATA_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      validateReferenceData(data);
      referenceData = data;
      populateDatalist('railwayDesignationOptions', data.roles.flatMap((role) => [role.n, ...(Array.isArray(role.aliases) ? role.aliases : [])]));
      populateDatalist('railwaySubdepartmentOptions', data.departments);
      populateDatalist('railwayUnitOptions', data.units);
      populateDatalist('railwayServiceCategoryOptions', data.categories);
      populateDatalist('railwayGradeOptions', data.grades);
      restoreSavedProfileFields();
      applyDesignationMatch(false);
      setStatus('Railway reference v' + data.v + ' loaded offline. These are optional profile details only; salary calculations are unchanged. / Railway නාමාවලිය සූදානම්. මෙය විකල්ප පැතිකඩ තොරතුරු පමණයි.', false);
      window.SalaryProRailwayProfileReference = Object.freeze({
        version: data.v, designationCount: data.roles.length,
        lookupDesignation: (name) => findDesignation(name)
      });
    } catch (error) {
      console.warn('[Railway profile reference] Optional offline list unavailable:', error);
      setStatus('Railway reference list is unavailable. Manual designation entry remains available; no salary calculation is affected. / නාමාවලිය ලබාගත නොහැකියි. අතින් ඇතුළත් කිරීම කළ හැකියි.', true);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
