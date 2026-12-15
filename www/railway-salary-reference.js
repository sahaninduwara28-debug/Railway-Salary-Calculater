/* Railway Salary Scale Finder + Paysheet Audit V1.
 * Read-only presentation over the canonical offline Research Database v1.2.3.
 * It never writes salary settings, pay codes or payroll records.
 */
(function (global) {
  'use strict';

  const PARTS = [
    './data/railway-reference-v1.2.3.part1.b64',
    './data/railway-reference-v1.2.3.part2.b64',
    './data/railway-reference-v1.2.3.part3.b64',
    './data/railway-reference-v1.2.3.part4.b64'
  ];
  let databasePromise = null;
  let wired = false;

  const $ = id => document.getElementById(id);
  const clean = value => String(value == null ? '' : value).trim();
  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));
  const money = value => Number.isFinite(Number(value))
    ? 'Rs. ' + Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 })
    : 'Not available';

  function getAppState() {
    try { return typeof state !== 'undefined' && state ? state : null; }
    catch (_) { return null; }
  }

  function readBlobAsJson(bytes) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('This Android System WebView does not support offline gzip decompression. Update Android System WebView and reopen the app.');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).json();
  }

  async function loadDatabase() {
    if (databasePromise) return databasePromise;
    databasePromise = (async () => {
      const responses = await Promise.all(PARTS.map(path => fetch(path, { cache: 'no-store' })));
      for (let i = 0; i < responses.length; i++) {
        if (!responses[i].ok) throw new Error('Railway Research data part ' + (i + 1) + ' is unavailable (HTTP ' + responses[i].status + ').');
      }
      const encoded = (await Promise.all(responses.map(response => response.text()))).map(value => value.trim()).join('');
      if (!encoded || !/^[A-Za-z0-9+/=]+$/.test(encoded)) throw new Error('Railway Research data is incomplete or malformed.');
      const binary = atob(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const data = await readBlobAsJson(bytes);
      if (data.version !== '1.2.3' || !Array.isArray(data.designations) ||
          !Array.isArray(data.salary_scales_2025) || !Array.isArray(data.sources)) {
        throw new Error('Unsupported Railway Research Database version or structure.');
      }
      if (data.integration_safety?.production_ready !== false ||
          data.integration_safety?.salary_calculation_enabled !== false) {
        throw new Error('Research safety flags are missing. Salary calculation integration has been blocked.');
      }
      return data;
    })().catch(error => {
      databasePromise = null;
      throw error;
    });
    return databasePromise;
  }

  function mappingLabel(role) {
    const status = clean(role && role.salary_mapping_status).toLowerCase();
    const labels = {
      direct: 'Direct role mapping',
      direct_category_crosswalk: 'Direct + category crosswalk',
      category_crosswalk: 'Category crosswalk only',
      category_scale_verified_grade_pending: 'Category / scale found · grade pending',
      pending: 'Pending · no verified salary code'
    };
    return labels[status] || 'Unclassified · verify manually';
  }

  function mappingTone(role) {
    const status = clean(role && role.salary_mapping_status).toLowerCase();
    if (status === 'direct' || status === 'direct_category_crosswalk') return 'railway-status-good';
    if (status === 'category_crosswalk' || status === 'category_scale_verified_grade_pending') return 'railway-status-warn';
    return 'railway-status-pending';
  }

  function buildPaysheetAudit(sheet, calculation) {
    if (!sheet || !sheet.values || !calculation) {
      return { rows: [], missingFields: 8, flaggedRows: 0, comparableRows: 0 };
    }
    const values = sheet.values;
    const rows = [
      { key: 'basic', label: 'Basic salary', expected: calculation.base },
      { key: 'cola', label: 'COLA', expected: calculation.cola },
      { key: 'inc', label: 'Incentive', expected: calculation.inc },
      { key: 'ot', label: 'OT pay', expected: calculation.otPay },
      { key: 'bata', label: 'Bata / allowance', expected: calculation.bataPay },
      { key: 'epf', label: 'EPF deduction', expected: calculation.epf },
      { key: 'ded', label: 'Other deductions', expected:
        (Number(calculation.configuredDeductions) || 0) +
        (Number(calculation.advance) || 0) +
        (Number(calculation.leaveCut) || 0) },
      { key: 'net', label: 'Net salary', expected: calculation.net }
    ].filter(row => values[row.key] !== null && values[row.key] !== undefined &&
      Number.isFinite(Number(values[row.key])));

    const compared = rows.map(row => {
      const actual = Number(values[row.key]);
      const expected = Number(row.expected) || 0;
      const difference = actual - expected;
      return {
        ...row,
        actual,
        expected,
        difference,
        matched: Math.abs(difference) < 1
      };
    });
    const missingFields = ['basic','cola','inc','ot','bata','epf','ded','net']
      .filter(key => values[key] === null || values[key] === undefined).length;
    return {
      rows: compared,
      missingFields,
      flaggedRows: compared.filter(row => !row.matched).length,
      comparableRows: compared.length
    };
  }

  function getScale(database, code) {
    return database.salary_scales_2025.find(scale => scale.code === code) || null;
  }

  function findRole(database, id) {
    return database.designations.find(role => role.id === id) || null;
  }

  function normaliseDesignationName(value) {
    return clean(value).normalize('NFKC').toLocaleLowerCase()
      .replace(/[(){}.,;:_-]+/g, ' ')
      .replace(/\\//g, ' ')
      .replace(/\\s+/g, ' ').trim();
  }

  function matchProfileDesignation(database, profile) {
    const p = profile || {};
    const byId = findRole(database, clean(p.railwayDesignationId));
    if (byId) return byId;
    const names = [
      p.railwayDesignationName, p.designation, p.designationName, p.jobTitle
    ].map(normaliseDesignationName).filter(Boolean);
    if (!names.length) return null;
    return database.designations.find(role => {
      const roleNames = [
        role.name_en, role.name, role.title, role.designation,
        ...(Array.isArray(role.aliases_en) ? role.aliases_en : [])
      ].map(normaliseDesignationName).filter(Boolean);
      return roleNames.some(name => names.includes(name));
    }) || null;
  }

  function renderScaleSummary(database) {
    const summary = database.data_quality || {};
    const counts = summary.salary_mapping_status_counts || {};
    const el = $('railwaySalaryDataStatus');
    if (!el) return;
    el.textContent =
      'Research v' + database.version + ' · ' + database.designations.length +
      ' designations · ' + database.salary_scales_2025.length + ' salary scales · ' +
      (counts.direct || 0) + ' direct mappings · ' +
      (counts.category_crosswalk || 0) + ' category crosswalks · ' +
      (counts.pending || 0) + ' pending. Reference only; not production payroll data.';
  }

  function renderCategoryFilter(database) {
    const select = $('railwaySalaryCategory');
    if (!select) return;
    const current = select.value;
    const categories = database.service_categories.slice().sort((a,b) =>
      clean(a.name_en || a.name).localeCompare(clean(b.name_en || b.name)));
    select.innerHTML = '<option value="">All service categories</option>' +
      categories.map(category => '<option value="' + escapeHtml(category.id) + '">' +
        escapeHtml(category.name_en || category.name || category.id) + '</option>').join('');
    if (categories.some(category => category.id === current)) select.value = current;
  }

  function filteredRoles(database) {
    const query = clean($('railwaySalarySearch') && $('railwaySalarySearch').value).toLocaleLowerCase();
    const categoryId = clean($('railwaySalaryCategory') && $('railwaySalaryCategory').value);
    return database.designations.filter(role => {
      if (categoryId && role.service_category_id !== categoryId) return false;
      if (!query) return true;
      const haystack = [
        role.name_en, role.name_si_working, role.id, role.salary_code,
        role.recruitment_scheme_code, ...(role.aliases_en || []),
        role.service_category_id, role.classification_notes
      ].filter(Boolean).join(' ').toLocaleLowerCase();
      return haystack.includes(query);
    }).sort((a,b) => clean(a.name_en).localeCompare(clean(b.name_en)));
  }

  function renderRoleOptions(database) {
    const select = $('railwaySalaryDesignation');
    const status = $('railwaySalarySearchStatus');
    if (!select) return;
    const current = select.value;
    const rows = filteredRoles(database);
    select.innerHTML = '<option value="">Select a designation</option>' +
      rows.slice(0, 100).map(role => '<option value="' + escapeHtml(role.id) + '">' +
        escapeHtml(role.name_en || role.id) + ' · ' + escapeHtml(role.salary_code || mappingLabel(role)) +
        '</option>').join('');
    if (rows.some(role => role.id === current)) select.value = current;
    else if (rows.length === 1) select.value = rows[0].id;
    if (status) status.textContent = rows.length + ' designation(s) found' +
      (rows.length > 100 ? ' · showing first 100' : '') + '.';
    renderSelectedRole(database, select.value);
    renderScaleTable(database);
  }

  function renderSourceLinks(database, sourceIds) {
    const sourcesById = new Map(database.sources.map(source => [source.id, source]));
    const ids = Array.isArray(sourceIds) ? sourceIds : [];
    if (!ids.length) return '<p class="subtle text-xs">No linked source IDs in this record.</p>';
    return '<div class="railway-source-list">' + ids.map(id => {
      const source = sourcesById.get(id);
      if (!source) return '';
      const url = String(source.url || '');
      const safeUrl = /^https:\/\/[^/]+/i.test(url) ? url : '';
      return '<div class="railway-source-row"><span class="pill">' + escapeHtml(id) +
        '</span><span class="railway-source-copy"><b>' + escapeHtml(source.title || id) +
        '</b><small>' + escapeHtml(source.publisher || '') + ' · ' +
        escapeHtml(source.date || '') + '</small></span>' +
        (safeUrl ? '<a href="' + escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer">Open source ↗</a>' : '') +
        '</div>';
    }).join('') + '</div>';
  }

  function renderSelectedRole(database, roleId) {
    const panel = $('railwaySalaryRoleDetails');
    if (!panel) return;
    const role = findRole(database, roleId);
    if (!role) {
      panel.innerHTML = '<div class="railway-empty-state">Select a designation to view its salary reference.</div>';
      return;
    }
    const category = database.service_categories.find(item => item.id === role.service_category_id);
    const scale = role.salary_code ? getScale(database, role.salary_code) : null;
    const grades = Array.isArray(role.verified_grades) ? role.verified_grades : [];
    const candidates = Array.isArray(role.candidate_salary_codes) ? role.candidate_salary_codes : [];
    let html = '<div class="railway-role-detail-head"><div><span class="subtle text-xs">' +
      escapeHtml(role.id) + '</span><h3>' + escapeHtml(role.name_en || role.id) +
      '</h3><p class="subtle text-xs">' + escapeHtml(role.name_si_working || '') +
      '</p></div><span class="railway-status ' + mappingTone(role) + '">' +
      escapeHtml(mappingLabel(role)) + '</span></div>';
    html += '<div class="railway-reference-grid">';
    html += '<div><small>Service category</small><b>' +
      escapeHtml(category && (category.name_en || category.name) || role.service_category_id || 'Not mapped') +
      '</b></div>';
    html += '<div><small>Recruitment scheme</small><b>' +
      escapeHtml(role.recruitment_scheme_code || 'Not separately confirmed') + '</b></div>';
    html += '<div><small>Salary code</small><b>' +
      escapeHtml(role.salary_code || 'Not verified') + '</b></div>';
    html += '<div><small>Grades recorded in research</small><b>' +
      escapeHtml(grades.length ? grades.join(' · ') : 'Not verified') + '</b></div>';
    html += '</div>';

    if (scale) {
      html += '<div class="railway-scale-card"><div class="flex items-center justify-between gap-2 flex-wrap">' +
        '<b>' + escapeHtml(scale.code) + '</b><span class="pill">2025 scale</span></div>' +
        '<p class="subtle text-xs mt-1">' + escapeHtml(scale.service_category || '') + '</p>' +
        '<div class="railway-scale-range"><div><small>Scale minimum</small><b>' +
        money(scale.initial_salary_rs) + '</b></div><div><small>Scale maximum</small><b>' +
        money(scale.maximum_salary_rs) + '</b></div></div>' +
        '<p class="text-sm mt-2"><b>Step formula</b><br>' + escapeHtml(scale.step_formula || 'Not listed') + '</p>';
      if (scale.grade_entry_salaries) {
        html += '<div class="railway-grade-entry-list"><b class="text-xs">Grade-entry scale values</b>' +
          Object.entries(scale.grade_entry_salaries).map(([grade,amount]) =>
            '<div><span>' + escapeHtml(grade) + '</span><b>' + money(amount) + '</b></div>').join('') +
          '</div><p class="subtle text-xs mt-1">Grade-entry values are scale references, not the employee’s current step or take-home pay.</p>';
      }
      const paid2026 = scale.step_1_paid_amount_2026_01_01_rs;
      const paid2027 = scale.step_1_paid_amount_2027_01_01_rs;
      if (paid2026 || paid2027) {
        html += '<div class="railway-phased-pay"><b class="text-xs">Schedule III · Grade III · Step 1 only</b>' +
          (paid2026 ? '<div><span>From 01 Jan 2026</span><b>' + money(paid2026) + '</b></div>' : '') +
          (paid2027 ? '<div><span>From 01 Jan 2027</span><b>' + money(paid2027) + '</b></div>' : '') +
          '<p class="subtle text-xs mt-1">' + escapeHtml(scale.step_1_payment_note || 'This is a basic paid amount for the stated grade/step only; not net salary.') + '</p></div>';
      }
      html += '</div>';
    } else {
      html += '<div class="railway-no-scale"><b>No verified current salary scale is linked to this post.</b>' +
        '<p class="subtle text-xs mt-1">A missing salary code is not zero. Do not infer a scale from a similar designation or category.</p></div>';
    }
    if (candidates.length) {
      html += '<div class="railway-candidate-note"><b>Candidate comparator(s) only — NOT approved for Railway payroll</b><p>' +
        escapeHtml(candidates.join(' · ')) +
        '</p><small>These candidate salary codes are research comparisons only and must not be used as the employee’s salary code.</small></div>';
    }
    if (role.historical_salary_reference) {
      const historic = role.historical_salary_reference;
      html += '<div class="railway-historical-note"><b>Historical salary reference · not current</b><p>' +
        escapeHtml(historic.salary_code || '') + ' · ' + escapeHtml(historic.scale_text || '') +
        '</p><small>Source: ' + escapeHtml(historic.source_id || '') + '</small></div>';
    }
    if (role.notes) {
      html += '<details class="railway-evidence-details"><summary>Research notes and limitations</summary><p>' +
        escapeHtml(role.notes) + '</p></details>';
    }
    html += '<details class="railway-evidence-details"><summary>Evidence and source links</summary>' +
      renderSourceLinks(database, role.source_ids) + '</details>';
    panel.innerHTML = html;
  }

  function renderScaleTable(database) {
    const panel = $('railwayAllScales');
    if (!panel) return;
    const query = clean($('railwaySalarySearch') && $('railwaySalarySearch').value).toLocaleLowerCase();
    const rows = database.salary_scales_2025.filter(scale => {
      if (!query) return true;
      return [scale.code, scale.service_category, scale.linked_status]
        .filter(Boolean).join(' ').toLocaleLowerCase().includes(query);
    });
    if (!rows.length) {
      panel.innerHTML = '<div class="railway-empty-state">No salary scales match this search.</div>';
      return;
    }
    panel.innerHTML = '<div class="overflow-x-auto"><table class="w-full text-xs"><thead><tr>' +
      '<th>Code</th><th>Service category</th><th>Range</th><th>Mapping note</th>' +
      '</tr></thead><tbody>' + rows.map(scale =>
        '<tr><td><b>' + escapeHtml(scale.code) + '</b></td><td>' +
        escapeHtml(scale.service_category || '') + '</td><td>' +
        money(scale.initial_salary_rs) + ' – ' + money(scale.maximum_salary_rs) +
        '</td><td>' + escapeHtml(scale.linked_status || '') + '</td></tr>'
      ).join('') + '</tbody></table></div>';
  }

  function renderAuditMonths() {
    const stateData = getAppState();
    const sheets = stateData && Array.isArray(stateData.paysheets) ? stateData.paysheets.slice() : [];
    const select = $('railwayAuditMonth');
    const status = $('railwayAuditStatus');
    if (!select) return;
    sheets.sort((a,b) => clean(b.month).localeCompare(clean(a.month)));
    select.innerHTML = '<option value="">Select a saved paysheet month</option>' +
      sheets.filter(sheet => sheet && /^\d{4}-\d{2}$/.test(sheet.month || '')).map(sheet =>
        '<option value="' + escapeHtml(sheet.month) + '">' + escapeHtml(sheet.month) + '</option>'
      ).join('');
    if (status) status.textContent = sheets.length
      ? sheets.length + ' saved paysheet month(s) available on this device.'
      : 'No saved paysheets yet. Scan or enter one in Paysheet Scan first.';
  }

  function renderAuditResult(audit, month) {
    const panel = $('railwayAuditResult');
    if (!panel) return;
    if (!audit.comparableRows) {
      panel.innerHTML = '<div class="railway-empty-state">This paysheet has no entered values to compare.</div>';
      return;
    }
    panel.innerHTML = '<div class="railway-audit-summary"><div><small>Compared</small><b>' +
      audit.comparableRows + '</b></div><div><small>Matching</small><b>' +
      (audit.comparableRows - audit.flaggedRows) + '</b></div><div><small>Check</small><b>' +
      audit.flaggedRows + '</b></div><div><small>Missing</small><b>' +
      audit.missingFields + '</b></div></div>' +
      '<div class="overflow-x-auto mt-3"><table class="w-full text-xs"><thead><tr>' +
      '<th>Component</th><th>Paysheet</th><th>App estimate</th><th>Difference</th><th>Status</th>' +
      '</tr></thead><tbody>' + audit.rows.map(row =>
        '<tr><td>' + escapeHtml(row.label) + '</td><td>' + money(row.actual) +
          '</td><td>' + money(row.expected) + '</td><td>' +
          (row.difference >= 0 ? '+' : '−') + money(Math.abs(row.difference)) +
          '</td><td>' + (row.matched ? '<span class="railway-status railway-status-good">Match</span>' :
            '<span class="railway-status railway-status-warn">Check</span>') + '</td></tr>'
      ).join('') + '</tbody></table></div>' +
      (audit.missingFields ? '<p class="subtle text-xs mt-2">' + audit.missingFields +
        ' field(s) were not entered and were excluded from comparison.</p>' : '') +
      '<p class="subtle text-xs mt-2">This is a read-only comparison against current Salary Pro settings and saved records for ' +
      escapeHtml(month) + '. A difference is not proof of a payroll error. Verify against the official paysheet and your individual service/pay record.</p>';
  }

  function runAudit() {
    const month = clean($('railwayAuditMonth') && $('railwayAuditMonth').value);
    const panel = $('railwayAuditResult');
    if (!panel) return;
    const stateData = getAppState();
    const sheet = stateData && (stateData.paysheets || []).find(item => item && item.month === month);
    if (!month || !sheet) {
      panel.innerHTML = '<div class="railway-empty-state">Choose a saved paysheet month first.</div>';
      return;
    }
    try {
      if (typeof calc !== 'function') throw new Error('The existing Salary Pro calculator is not available.');
      const result = calc(month);
      const audit = buildPaysheetAudit(sheet, result);
      renderAuditResult(audit, month);
      global.SalaryProDiagnostics?.record?.('info', 'railway_salary.paysheet_audit.completed', {
        month,
        compared: audit.comparableRows,
        flagged: audit.flaggedRows,
        missing: audit.missingFields
      });
    } catch (error) {
      panel.textContent = 'Audit could not run: ' + (error && error.message || 'Unknown error');
    }
  }

  function setCurrentProfileDesignation(database, manual = false) {
    const stateData = getAppState();
    const profile = stateData && stateData.profile || {};
    const name = clean(profile.railwayDesignationName || profile.designation);
    const id = clean(profile.railwayDesignationId);
    if (!id && !name) {
      if (manual) {
        const panel = $('railwaySalaryRoleDetails');
        if (panel) panel.innerHTML = '<div class="railway-empty-state">No designation is saved in My Profile yet. Add and save your Railway designation in My Profile, or choose a reference manually.</div>';
      }
      return;
    }
    const role = matchProfileDesignation(database, profile);
    if (!role) {
      const panel = $('railwaySalaryRoleDetails');
      if (panel) panel.innerHTML = '<div class="railway-empty-state">No Research Database match was found for the saved Profile designation: <b>' + escapeHtml(name || 'not set') + '</b>. Check and save the Designation in My Profile, or choose a reference manually. Your saved Profile will not be changed.</div>';
      const status = $('railwaySalarySearchStatus');
      if (status) status.textContent = 'No exact Research Database match for the saved Profile designation.';
      return;
    }
    const search = $('railwaySalarySearch');
    const category = $('railwaySalaryCategory');
    if (search) search.value = '';
    if (category) category.value = '';
    renderRoleOptions(database);
    const select = $('railwaySalaryDesignation');
    if (select) select.value = role.id;
    const status = $('railwaySalarySearchStatus');
    if (status) status.textContent = 'Loaded saved Profile designation: ' + (role.name_en || role.name || role.id) + '.';
    renderSelectedRole(database, role.id);
  }

  function wire(database) {
    if (wired) return;
    wired = true;
    $('railwaySalarySearch')?.addEventListener('input', () => renderRoleOptions(database));
    $('railwaySalaryCategory')?.addEventListener('change', () => renderRoleOptions(database));
    $('railwaySalaryDesignation')?.addEventListener('change', event =>
      renderSelectedRole(database, event.target.value));
    $('railwayUseProfile')?.addEventListener('click', () => setCurrentProfileDesignation(database, true));
    $('railwayAuditRun')?.addEventListener('click', runAudit);
    $('railwayAuditMonth')?.addEventListener('change', () => {
      const panel = $('railwayAuditResult');
      if (panel) panel.innerHTML = '<div class="railway-empty-state">Press “Run audit” to compare this saved paysheet.</div>';
    });
    $('railwayOpenPaysheet')?.addEventListener('click', () => {
      if (typeof global.tab === 'function') global.tab('paysheet');
    });
    $('railwayAuditSally')?.addEventListener('click', () => {
      const month = clean($('railwayAuditMonth') && $('railwayAuditMonth').value);
      if (typeof global.sallyQuick === 'function') global.sallyQuick('paysheet audit ' + month);
      if (typeof global.tab === 'function') global.tab('sally');
    });
  }

  async function render() {
    const status = $('railwaySalaryLoadStatus');
    if (status) status.textContent = 'Loading offline Railway salary reference…';
    try {
      const database = await loadDatabase();
      renderScaleSummary(database);
      renderCategoryFilter(database);
      wire(database);
      renderRoleOptions(database);
      setCurrentProfileDesignation(database);
      renderAuditMonths();
      if (status) status.textContent = 'Offline Research Database v' + database.version + ' loaded successfully. Read-only reference mode.';
      return true;
    } catch (error) {
      if (status) status.textContent = 'Could not load offline salary reference: ' + (error && error.message || 'Unknown error');
      global.SalaryProDiagnostics?.record?.('warn', 'railway_salary.reference.load_failed', {
        reason: error && error.name || 'Error'
      });
      return false;
    }
  }

  function open() {
    if (typeof global.tab === 'function') global.tab('railwaySalaryTools');
    void render();
  }

  global.SalaryProRailwaySalaryTools = {
    open,
    render,
    runAudit,
    loadDatabase,
    buildPaysheetAudit,
    mappingLabel,
    matchProfileDesignation,
    getScale,
    findRole
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      // Do not eagerly download Research data. It is loaded when the user opens the page.
    }, { once: true });
  }
})(window);
