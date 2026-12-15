/* Railway OT & Holiday Pay Advisor UI – read-only adapter. */
(function (global) {
  'use strict';
  const engine = global.SalaryProRailwayOT;
  if (!engine) return;
  const $ = id => document.getElementById(id);
  const read = id => $ (id) ? $ (id).value : '';
  const checked = id => !!($ (id) && $ (id).checked);
  const number = id => Number(read(id) || 0);
  const safe = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
  const money = value => 'Rs. ' + Number(value).toLocaleString('en-US', { maximumFractionDigits:2 });

  function output(id, html, kind) {
    const node = $(id);
    if (!node) return;
    node.className = 'railway-advisor-output ' + (kind || '');
    node.innerHTML = html;
  }

  function runDailyTime() {
    try {
      const result = engine.countDailyOvertime({
        stretchesMinutes:engine.parseMinuteSegments(read('otAdvisorStretches')),
        timeLostMinutes:number('otAdvisorTimeLost'),
        fullNormalDutyCompleted:checked('otAdvisorFullTurn')
      });
      const stats = [
        ['Stretches entered',result.stretches.length],
        ['Eligible stretches ≥30 min',result.qualifyingStretches.length],
        ['Excluded stretches',result.excludedStretches.length],
        ['Set-off minutes',result.lateOrLeaveOffsetMinutes],
        ['Countable time',result.countableHours.toFixed(2)+' h']
      ];
      output('otAdvisorTimeResult',
        '<div class="railway-advisor-stats">' + stats.map(item =>
          '<div><small>' + safe(item[0]) + '</small><b>' + safe(item[1]) + '</b></div>'
        ).join('') + '</div>' +
        (result.countableMinutes
          ? '<span class="railway-advisor-state good">Rule-pattern time preview: ' + result.countableHours.toFixed(2) + ' hours</span>'
          : '<span class="railway-advisor-state warn">No countable time under the selected inputs</span>') +
        '<p class="subtle text-xs mt-2">Chapter VIII 5:2–5:3 time checks only. Confirm roster, actual ordered work and Railway applicability. This does not authorise or submit an OT claim.</p>');
      if ($('otAdvisorCountableHours')) $('otAdvisorCountableHours').value = result.countableHours.toFixed(2);
      global.SalaryProDiagnostics?.record?.('info','railway_ot_advisor.daily_time_preview',{
        stretches:result.stretches.length,countableMinutes:result.countableMinutes,
        fullNormalDutyCompleted:result.fullNormalDutyCompleted
      });
      return result;
    } catch (error) {
      output('otAdvisorTimeResult','<span class="railway-advisor-state warn">' + safe(error.message) + '</span>');
      return null;
    }
  }

  function updateRateFields() {
    const method = read('otAdvisorRateMethod');
    ['otAdvisorFractionFields','otAdvisorGeneralFields','otAdvisorTransitionFields'].forEach(id => $ (id)?.classList.add('hidden'));
    if (method === 'pa105_51') $ ('otAdvisorFractionFields')?.classList.remove('hidden');
    if (method === 'pa105_54') $ ('otAdvisorGeneralFields')?.classList.remove('hidden');
    if (method === 'transitional_last_rate') $ ('otAdvisorTransitionFields')?.classList.remove('hidden');
  }

  function calculateOTAmount() {
    try {
      const result = engine.estimateOvertime({
        employeeEligible:read('otAdvisorEligibility') === 'yes',
        specificallyOrdered:read('otAdvisorOrdered') === 'yes',
        outsideNormalHours:read('otAdvisorOutsideHours') === 'yes',
        urgentSpecialWork:read('otAdvisorUrgentWork') === 'yes',
        method:read('otAdvisorRateMethod'),
        scheduleIISalary:number('otAdvisorScheduleIISalary'),
        denominator:number('otAdvisorDenominator'),
        consolidatedMonthlySalary:number('otAdvisorConsolidatedSalary'),
        lastApprovedHourlyRate:number('otAdvisorLastRate'),
        confirmed:checked('otAdvisorRateConfirmed'),
        countableHours:number('otAdvisorCountableHours'),
        monthlyHoursBefore:number('otAdvisorMonthlyHoursBefore'),
        standby:read('otAdvisorStandby') === 'yes',
        secretaryExceptionConfirmed:checked('otAdvisorSecretaryException')
      });
      const deferred = result.deferred
        ? '<p class="railway-advisor-deferred mt-2">Conditional / deferred payment wording in PA Circular 10/2025 paragraph 5.3 applies to this paragraph 5.1 reference.</p>'
        : '';
      output('otAdvisorAmountResult',
        '<div class="railway-advisor-stats">' +
        '<div><small>Selected hourly reference</small><b>' + money(result.hourlyRate) + '</b></div>' +
        '<div><small>Applied hourly rate</small><b>' + money(result.appliedHourlyRate) + '</b></div>' +
        '<div><small>Countable hours</small><b>' + result.countableHours.toFixed(2) + ' h</b></div>' +
        '<div><small>Estimated amount</small><b>' + money(result.estimatedAmount) + '</b></div>' +
        '<div><small>Monthly OT total</small><b>' + result.monthlyHours.toFixed(2) + ' h</b></div>' +
        '<div><small>Source</small><b>' + safe(result.source) + '</b></div></div>' +
        '<p class="subtle text-xs mt-2"><b>Formula:</b> ' + safe(result.formula) +
        (result.standby ? ' · Stand-by: half the normal rate under Chapter VIII 6:2.' : '') + '</p>' +
        '<p class="subtle text-xs mt-2">' + safe(result.warning) + '</p>' + deferred +
        '<p class="subtle text-xs mt-2">' + safe(result.limitWarning) + '</p>' +
        '<p class="subtle text-xs mt-2">Preview only. It does not write to Salary Pro settings, salary calculations, attendance entries, paysheets or the OT payout ledger.</p>');
      global.SalaryProDiagnostics?.record?.('info','railway_ot_advisor.amount_preview',{
        method:result.method,countableHours:result.countableHours,monthlyHours:result.monthlyHours,
        standby:result.standby
      });
      return result;
    } catch (error) {
      output('otAdvisorAmountResult','<span class="railway-advisor-state warn">' + safe(error.message) + '</span>');
      return null;
    }
  }

  function calculateWeeklyRoster() {
    try {
      const result = engine.weeklyRosterExcess({
        actualMinutes:number('otWeeklyActualHours')*60,
        prescribedMinutes:number('otWeeklyPrescribedHours')*60
      });
      output('otWeeklyRosterResult',
        '<div class="railway-advisor-stats"><div><small>Actual</small><b>' +
        (result.actualMinutes/60).toFixed(2) + ' h</b></div><div><small>Prescribed</small><b>' +
        (result.prescribedMinutes/60).toFixed(2) + ' h</b></div><div><small>Excess</small><b>' +
        result.excessHours.toFixed(2) + ' h</b></div></div><p class="subtle text-xs">' +
        safe(result.note) + '</p>');
    } catch (error) {
      output('otWeeklyRosterResult','<span class="railway-advisor-state warn">' + safe(error.message) + '</span>');
    }
  }

  function calculateHoliday() {
    try {
      const guidance = engine.holidayGuidance({
        dayType:read('holidayAdvisorDayType'),
        publicHolidayAlsoWeeklyOff:checked('holidayAdvisorAlsoOff'),
        payBasis:read('holidayAdvisorPayBasis'),
        serviceConditions:read('holidayAdvisorRequired'),
        staffFieldOrOTIneligible:checked('holidayAdvisorStaffField'),
        rosterRelief:checked('holidayAdvisorRoster'),
        partTime:checked('holidayAdvisorPartTime'),
        adjacentAttendance:read('holidayAdvisorAdjacentAttendance'),
        absentBothSides:checked('holidayAdvisorAbsentBothSides'),
        dailyChoice:read('holidayAdvisorDailyChoice'),
        monthlyChoice:read('holidayAdvisorMonthlyChoice'),
        consolidatedMonthlySalary:number('holidayAdvisorConsolidatedSalary')
      });
      let html = '<span class="railway-advisor-state ' +
        (/UNKNOWN|SCOPE|CHECK|NOT_ELIGIBLE/.test(guidance.code) ? 'warn':'good') +
        '">' + safe(guidance.heading) + '</span><p class="text-sm mt-2">' + safe(guidance.advice) + '</p>';
      if (guidance.additionalDayPay != null) {
        html += '<div class="railway-advisor-stats mt-3"><div><small>1/30 day-pay reference</small><b>' +
          money(guidance.additionalDayPay) + '</b></div></div>';
      }
      if (guidance.code === 'MONTHLY_LIEU' || guidance.code === 'MONTHLY_LIEU_ONLY' ||
          guidance.code === 'DAILY_LIEU') {
        html += '<p class="railway-advisor-deferred mt-2">Lieu leave under Chapter VIII 9:5 should be taken within one year of earning it.</p>';
      }
      if (guidance.code === 'DAILY_REQUIRED_PAY') {
        html += '<p class="subtle text-xs mt-2">Verify the day’s pay amount and preceding/succeeding attendance in the official pay and attendance records.</p>';
      }
      output('holidayAdvisorResult',html);
      global.SalaryProDiagnostics?.record?.('info','railway_ot_advisor.holiday_preview',{
        dayType:read('holidayAdvisorDayType'),guidance:guidance.code
      });
    } catch (error) {
      output('holidayAdvisorResult','<span class="railway-advisor-state warn">' + safe(error.message) + '</span>');
    }
  }

  function calculateSection10() {
    try {
      const input = {
        dayType:read('section10DayType'),
        staffOrTechnicalOfficer:read('section10Role') === 'yes',
        notEligibleForOT:read('section10OTEligibility') === 'yes',
        programType:read('section10ProgramType'),
        programmeMonths:number('section10ProgrammeMonths'),
        hoursWorked:number('section10Hours'),
        daysThisMonth:number('section10Days'),
        headOfDepartmentApproval:checked('section10HODApproval'),
        secretaryApproval:checked('section10SecretaryApproval'),
        consolidatedMonthlySalary:number('section10Salary')
      };
      const result = engine.section10HolidayReference(input);
      if (!result.eligible) {
        output('section10Result',
          '<span class="railway-advisor-state warn">Conditions not yet established</span><ul class="subtle text-xs mt-2">' +
          result.failures.map(item => '<li>• ' + safe(item) + '</li>').join('') + '</ul>');
        return null;
      }
      output('section10Result',
        '<div class="railway-advisor-stats"><div><small>Nominal 1/20 amount</small><b>' +
        money(result.nominalOneTwentieth) + '</b></div><div><small>2/3 reference amount</small><b>' +
        money(result.revisedTwoThirds) + '</b></div></div>' +
        '<p class="railway-advisor-deferred">' + safe(result.paymentStatus) + '</p>' +
        '<p class="subtle text-xs mt-2">' + safe(result.warning) + '</p>' +
        '<p class="subtle text-xs mt-2">The app has not verified the employee classification, work programme, written approvals or current Railway instructions.</p>');
      global.SalaryProDiagnostics?.record?.('info','railway_ot_advisor.section10_preview',{
        dayType:input.dayType,daysThisMonth:input.daysThisMonth
      });
      return result;
    } catch (error) {
      output('section10Result','<span class="railway-advisor-state warn">' + safe(error.message) + '</span>');
      return null;
    }
  }

  function bind() {
    const root = $('railwayOTAdvisor');
    if (!root || root.dataset.advisorWired === '1') return;
    root.dataset.advisorWired = '1';
    $('otAdvisorRateMethod')?.addEventListener('change',updateRateFields);
    $('otAdvisorTimePreview')?.addEventListener('click',runDailyTime);
    $('otAdvisorCopyTime')?.addEventListener('click',() => {
      const result = runDailyTime();
      if (result && $('otAdvisorCountableHours')) $('otAdvisorCountableHours').value = result.countableHours.toFixed(2);
    });
    $('otAdvisorCalculateAmount')?.addEventListener('click',calculateOTAmount);
    $('otWeeklyRosterCalculate')?.addEventListener('click',calculateWeeklyRoster);
    $('holidayAdvisorCalculate')?.addEventListener('click',calculateHoliday);
    $('section10Calculate')?.addEventListener('click',calculateSection10);
    $('holidayAdvisorAlsoOff')?.addEventListener('change',() => {
      if (checked('holidayAdvisorAlsoOff') && $('holidayAdvisorDayType')) $('holidayAdvisorDayType').value = 'public_holiday';
    });
    $('otAdvisorAskSally')?.addEventListener('click',() => {
      global.tab?.('sally');
      global.sallyQuick?.('Sri Lanka Railway overtime charge and holiday pay rules');
    });
    updateRateFields();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',bind,{once:true});
  else bind();
  global.SalaryProRailwayOTAdvisor = Object.freeze({
    bind,runDailyTime,calculateOTAmount,calculateWeeklyRoster,calculateHoliday,calculateSection10
  });
})(window);
