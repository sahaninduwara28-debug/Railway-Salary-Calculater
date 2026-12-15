/* Railway OT & Holiday Pay rules engine V1.
 * Reference-only. Does not read or mutate Salary Pro payroll state.
 * Establishments Code Vol I Chapter VIII; PA Circulars 21/2013 and 10/2025.
 */
(function (g) {
  'use strict';
  const FRACTIONS = Object.freeze([
    { denominator:80, factor:2/3, previous:'1/80', revised:'2/3 of the previously approved amount' },
    { denominator:120, factor:3/4, previous:'1/120', revised:'3/4 of the previously approved amount' },
    { denominator:160, factor:4/5, previous:'1/160', revised:'4/5 of the previously approved amount' },
    { denominator:200, factor:5/6, previous:'1/200', revised:'5/6 of the previously approved amount' },
    { denominator:240, factor:1, previous:'1/240', revised:'full amount' }
  ]);
  const okNumber = value => Number.isFinite(Number(value));
  const positive = value => okNumber(value) && Number(value) > 0;
  const nonNegative = value => okNumber(value) && Number(value) >= 0;

  function parseMinuteSegments(input) {
    const values = Array.isArray(input) ? input : String(input == null ? '' : input).split(/[,\s;]+/);
    return values.map(value => {
      if (value === '' || value == null) return null;
      const n = Number(value);
      if (!Number.isInteger(n) || n < 0 || n > 1440) {
        throw new Error('Enter whole-minute stretches from 0 to 1,440.');
      }
      return n;
    }).filter(value => value !== null && value > 0);
  }

  function countDailyOvertime(input) {
    const value = input || {};
    const segments = parseMinuteSegments(value.stretchesMinutes || []);
    const lost = Number(value.timeLostMinutes || 0);
    if (!nonNegative(lost)) throw new Error('Late attendance / leave time must be zero or more minutes.');
    const qualifying = segments.filter(minutes => minutes >= 30);
    const rounded = qualifying.map(minutes => Math.floor(minutes / 15) * 15);
    const rawMinutes = rounded.reduce((sum, minutes) => sum + minutes, 0);
    const offset = Math.min(rawMinutes, Math.floor(lost));
    const afterOffset = Math.max(0, rawMinutes - offset);
    const roundedAfterOffset = Math.floor(afterOffset / 15) * 15;
    const fullTurn = value.fullNormalDutyCompleted === true;
    const oneHourMinimum = roundedAfterOffset >= 60;
    return {
      stretches:segments,
      qualifyingStretches:qualifying,
      excludedStretches:segments.filter(minutes => minutes < 30),
      roundedStretchesMinutes:rounded,
      minutesBeforeOffset:rawMinutes,
      lateOrLeaveOffsetMinutes:offset,
      minutesAfterOffset:afterOffset,
      countableMinutes:fullTurn && oneHourMinimum ? roundedAfterOffset : 0,
      countableHours:fullTurn && oneHourMinimum ? roundedAfterOffset / 60 : 0,
      fullNormalDutyCompleted:fullTurn,
      oneHourAggregateMinimumMet:oneHourMinimum,
      ruleChecksPassed:fullTurn && oneHourMinimum
    };
  }

  function weeklyRosterExcess(input) {
    const actual = Number(input && input.actualMinutes);
    const prescribed = Number(input && input.prescribedMinutes);
    if (!nonNegative(actual) || !nonNegative(prescribed)) {
      throw new Error('Enter actual and prescribed weekly hours as zero or more minutes.');
    }
    return {
      actualMinutes:Math.floor(actual),
      prescribedMinutes:Math.floor(prescribed),
      excessMinutes:Math.max(0, Math.floor(actual) - Math.floor(prescribed)),
      excessHours:Math.max(0, Math.floor(actual) - Math.floor(prescribed)) / 60,
      note:'For a fixed weekly roster/shift, Chapter VIII clause 5:6 compares actual hours with the prescribed weekly hours. This is a time comparison, not an automatic payment approval.'
    };
  }

  function calculateHourlyRate(input) {
    const value = input || {};
    if (value.method === 'pa105_51') {
      if (value.confirmed !== true) {
        throw new Error('Confirm the exact previously approved 1/x charge for this post from a written authority or pay record.');
      }
      if (!positive(value.scheduleIISalary)) throw new Error('Enter the applicable Schedule II salary basis.');
      const row = FRACTIONS.find(item => item.denominator === Number(value.denominator));
      if (!row) throw new Error('Select the exact denominator that was already approved for this post.');
      const hourlyRate = Number(value.scheduleIISalary) / row.denominator * row.factor;
      return {
        method:value.method,
        denominator:row.denominator,
        factor:row.factor,
        hourlyRate,
        salaryBasis:Number(value.scheduleIISalary),
        formula:'(Schedule II salary ÷ ' + row.denominator + ') × ' + row.factor,
        source:'PA Circular 10/2025, paragraph 5.1',
        paymentStatus:'Conditional / deferred under paragraph 5.3',
        deferred:true,
        warning:'This conversion applies only where the relevant 1/x hourly charge was already approved for the officer/post. Paragraph 5.3 states that the total value under 5.1 and 5.2 will be paid once the public financial situation turns preferable.'
      };
    }
    if (value.method === 'pa105_54') {
      if (value.confirmed !== true) {
        throw new Error('Confirm that paragraph 5.4 applies to this officer and that no other institution-approved hourly method is in force.');
      }
      if (!positive(value.consolidatedMonthlySalary)) throw new Error('Enter the applicable consolidated monthly salary, excluding COLA.');
      return {
        method:value.method,
        hourlyRate:Number(value.consolidatedMonthlySalary) / 240,
        salaryBasis:Number(value.consolidatedMonthlySalary),
        formula:'Consolidated monthly salary ÷ 240',
        source:'PA Circular 10/2025, paragraph 5.4; Establishments Code Chapter VIII 6:1',
        paymentStatus:'Reference estimate; applicable approval still required',
        deferred:false,
        warning:'Only for officers within paragraph 5.4. If a different properly approved institutional method exists, paragraph 5.4 requires DG Establishments approval of revised rates; until then, the circular refers to the last salary received under PA Circular 03/2016 and subsequent circulars. COLA is excluded.'
      };
    }
    if (value.method === 'transitional_last_rate') {
      if (value.confirmed !== true) {
        throw new Error('Confirm the last payable hourly charge from the existing written approval / pay record.');
      }
      if (!positive(value.lastApprovedHourlyRate)) throw new Error('Enter the actual last-approved hourly amount from the pay record.');
      return {
        method:value.method,
        hourlyRate:Number(value.lastApprovedHourlyRate),
        salaryBasis:null,
        formula:'Last approved hourly amount entered from the existing pay record',
        source:'PA Circular 10/2025, paragraph 5.4 transitional provision',
        paymentStatus:'Manual reference only',
        deferred:false,
        warning:'The app cannot verify the historical approval or last salary. Do not infer this amount from a current scale; check the existing approval and applicable PA Circular 03/2016 amendments.'
      };
    }
    throw new Error('Choose a rate method only after confirming the applicable written authority.');
  }

  function estimateOvertime(input) {
    const value = input || {};
    const preconditions = [];
    if (value.employeeEligible !== true) preconditions.push('The post/category must be confirmed eligible for overtime under Chapter VIII 4:1–4:3 and relevant Railway instructions.');
    if (value.specificallyOrdered !== true) preconditions.push('The work must be specifically ordered by the competent authority.');
    if (value.outsideNormalHours !== true) preconditions.push('The work must be outside normal working hours.');
    if (value.urgentSpecialWork !== true) preconditions.push('The work must be urgent, special and not reasonably performable within normal hours; routine/accumulated work is excluded.');
    if (preconditions.length) throw new Error(preconditions.join(' '));
    const hours = Number(value.countableHours);
    const previous = Number(value.monthlyHoursBefore || 0);
    if (!nonNegative(hours) || !nonNegative(previous)) throw new Error('Countable OT hours and previous monthly OT hours must be zero or more.');
    const rate = calculateHourlyRate(value);
    const standby = value.standby === true;
    const appliedHourlyRate = rate.hourlyRate * (standby ? 0.5 : 1);
    const monthlyHours = previous + hours;
    const overCap = monthlyHours > 20;
    return {
      ...rate,
      standby,
      appliedHourlyRate,
      countableHours:hours,
      estimatedAmount:appliedHourlyRate * hours,
      monthlyHours,
      exceedsTwentyHourLimit:overCap,
      secretaryExceptionConfirmed:value.secretaryExceptionConfirmed === true,
      limitWarning:overCap
        ? (value.secretaryExceptionConfirmed === true
          ? 'You have marked the Secretary’s exceptional authorization as obtained. Retain that written approval; the app has not verified it.'
          : 'This exceeds the 20-hour monthly limit in Establishments Code Chapter VIII 7:1. Payment above the limit requires exceptional authorization by the Secretary under 7:2.')
        : 'Within the 20-hour monthly reference limit. Prior orders, budget controls and post eligibility still apply.'
    };
  }

  function section10Eligibility(input) {
    const value = input || {};
    const failures = [];
    if (value.dayType !== 'saturday' && value.dayType !== 'sunday' && value.dayType !== 'public_holiday') {
      failures.push('The Section 10 route is for Saturday, Sunday or a Public Holiday workday.');
    }
    if (value.staffOrTechnicalOfficer !== true || value.notEligibleForOT !== true) {
      failures.push('The route is for a Staff Officer or Technical Officer who is not entitled to claim overtime.');
    }
    if (value.programType === 'priority_continuous') {
      if (Number(value.programmeMonths) < 3) failures.push('The priority programme must be continuous and require at least three months for completion.');
    } else if (value.programType !== 'emergency') {
      failures.push('Select a qualifying priority/continuous programme or emergency work; routine departmental work is excluded.');
    }
    if (Number(value.hoursWorked) < 8) failures.push('At least eight hours of work on the day is required.');
    const days = Number(value.daysThisMonth);
    if (!Number.isInteger(days) || days < 1) failures.push('Enter the qualifying number of days for this calendar month.');
    if (days >= 1 && days <= 2 && value.headOfDepartmentApproval !== true) {
      failures.push('Prior approval of the Head of Department is required for up to two days per calendar month.');
    }
    if (days > 2 && value.secretaryApproval !== true) {
      failures.push('Prior personal approval of the Secretary is required for more than two days per calendar month.');
    }
    return { eligible:failures.length === 0, failures };
  }

  function section10HolidayReference(input) {
    const eligibility = section10Eligibility(input);
    if (!eligibility.eligible) return { ...eligibility, nominalOneTwentieth:null, revisedTwoThirds:null };
    const salary = Number(input.consolidatedMonthlySalary);
    if (!positive(salary)) throw new Error('Enter the confirmed consolidated monthly salary (Schedule II salary basis) excluding COLA.');
    const nominal = salary / 20;
    return {
      ...eligibility,
      nominalOneTwentieth:nominal,
      revisedTwoThirds:nominal * (2/3),
      paymentStatus:'Conditional / deferred under PA Circular 10/2025 paragraph 5.3',
      warning:'PA Circular 10/2025 paragraphs 5.2–5.3: the Section 10 holiday-pay amount is based on Schedule II salary, then 2/3; the total value is stated to be paid once the public financial situation turns preferable. Confirm current departmental instructions and approvals.'
    };
  }

  function holidayGuidance(input) {
    const value = input || {};
    if (value.dayType === 'weekly_off' || value.publicHolidayAlsoWeeklyOff === true) {
      return { code:'WEEKLY_OFF', heading:'Normal weekly off-day',
        advice:'Chapter VIII 9:9 says that where a Public Holiday falls on the officer’s normal weekly off-day, weekly-off concessions apply instead of Public Holiday concessions. Check the officer’s actual roster/off-day rule; the advisor does not assume the applicable off-day payment.' };
    }
    if (value.partTime === true) {
      return { code:'PART_TIME_SCOPE', heading:'Part-time officer – public holiday scope warning',
        advice:'Establishments Code Chapter VIII 8:3 says part-time officers are not eligible for the general Public Holiday provisions described there. Check the specific Railway appointment/service conditions.' };
    }
    if (value.rosterRelief === true) {
      return { code:'ROSTER_RELIEF_SCOPE', heading:'Roster / relief / substitute scope warning',
        advice:'Chapter VIII 8:3 excludes officers employed on roster or as relief/substitutes for a few days from the general Public Holiday provision described there. Check the applicable Railway roster and departmental instructions; do not infer an entitlement.' };
    }
    if (value.dayType === 'saturday') {
      return { code:'SATURDAY_SCOPE', heading:'Saturday / weekend work',
        advice:'Saturday is included in the separate Section 10 route for qualifying Staff/Technical Officers who are not entitled to OT. It is not by itself a Public Holiday under Chapter VIII 8:1. Otherwise check the officer’s normal weekly roster and Railway-specific instructions.' };
    }
    if (value.dayType === 'sunday') {
      return { code:'SUNDAY_SCOPE', heading:'Sunday – check normal weekly off-day',
        advice:'Sunday is generally treated as a weekly off-day under Chapter VIII 8:2. If Sunday is the officer’s normal off-day, apply the weekly-off route, not Public Holiday concessions. If it is a normal working day in the roster, confirm the exact applicable holiday provisions.' };
    }
    if (value.dayType === 'normal') {
      return { code:'NORMAL_DAY', heading:'Normal working day',
        advice:'No Public Holiday concession is selected. Only specifically ordered work outside normal hours may be relevant as overtime, subject to eligibility and approvals.' };
    }
    if (value.dayType !== 'public_holiday') throw new Error('Choose a valid day classification.');
    if (value.serviceConditions === 'unknown') {
      return { code:'SERVICE_CONDITIONS_UNKNOWN', heading:'Service conditions not confirmed',
        advice:'The Public Holiday result depends on whether the officer was required to work by the conditions of service, pay basis, overtime eligibility and roster. Confirm those points before interpreting the rule.' };
    }
    if (value.serviceConditions === 'required') {
      if (value.payBasis === 'monthly') {
        return { code:'MONTHLY_REQUIRED', heading:'Monthly-paid officer required to work',
          advice:'Chapter VIII 9:1 states that a monthly-paid officer required by the conditions of service to work on a Public Holiday is not entitled to additional remuneration under that general rule. Check any separate Section 10 or Railway-specific approved instruction.' };
      }
      if (value.payBasis === 'daily') {
        if (value.adjacentAttendance === 'unknown') {
          return { code:'DAILY_ATTENDANCE_UNKNOWN', heading:'Daily-paid officer – adjacent attendance not confirmed',
            advice:'Under Chapter VIII 9:1, a daily-paid officer must have one day’s attendance on the working day immediately before or after the holiday. If on sick/medical/no-pay leave on both adjacent working days, the day’s pay is not available under this rule. Confirm the attendance record.' };
        }
        if (value.adjacentAttendance === 'no' || value.absentBothSides === true) {
          return { code:'DAILY_NOT_ELIGIBLE', heading:'Adjacent attendance condition not met',
            advice:'Chapter VIII 9:1 says a daily-paid officer on sick/medical/no-pay leave on both the working day before and after the Public Holiday is not eligible for the day’s pay under this rule.' };
        }
        return { code:'DAILY_REQUIRED_PAY', heading:'Daily-paid officer required to work',
          advice:'Chapter VIII 9:1 provides a day’s pay if the officer has attendance on the working day immediately before or after the Public Holiday, subject to the stated absence exception. Verify the attendance record.' };
      }
      return { code:'PAY_BASIS_UNKNOWN', heading:'Pay basis not confirmed', advice:'Select daily-paid or monthly-paid before interpreting this rule.' };
    }
    if (value.serviceConditions === 'not_required') {
      if (value.payBasis === 'daily') {
        if (value.dailyChoice === 'lieu') {
          return { code:'DAILY_LIEU', heading:'Daily-paid officer – lieu leave option',
            advice:'Under Chapter VIII 9:2, a daily-paid officer not required by service conditions to work on a Public Holiday may opt for a day’s paid leave, to be taken when the employee can conveniently be spared.' };
        }
        if (value.dailyChoice === 'pay') {
          return { code:'DAILY_EXTRA_PAY', heading:'Daily-paid officer – additional day’s pay option',
            advice:'Under Chapter VIII 9:2, a daily-paid officer not required by service conditions to work may opt for a day’s pay at the normal rate in addition to pay actually earned for that day. Enter the normal daily pay only if taken from an approved pay record.' };
        }
        return { code:'DAILY_CHOICE', heading:'Daily-paid officer – choose a concession',
          advice:'Chapter VIII 9:2 permits the daily-paid officer to opt for paid leave in lieu or an additional day’s pay at the normal rate. Select the option only after checking the service conditions.' };
      }
      if (value.payBasis === 'monthly') {
        if (value.staffFieldOrOTIneligible === true) {
          return { code:'MONTHLY_LIEU_ONLY', heading:'Monthly-paid Staff / Field / OT-ineligible officer',
            advice:'Chapter VIII 9:3 allows lieu leave only; it does not provide extra remuneration under this general route. The lieu leave should be taken before one year under 9:5.' };
        }
        if (value.monthlyChoice === 'lieu') {
          return { code:'MONTHLY_LIEU', heading:'Monthly-paid officer – lieu leave option',
            advice:'Chapter VIII 9:2 permits an eligible monthly-paid officer to choose leave in lieu. Under 9:5, it should be taken before one year from the date it was earned.' };
        }
        if (value.monthlyChoice === 'pay') {
          const salary = Number(value.consolidatedMonthlySalary);
          if (!positive(salary)) throw new Error('Enter the approved consolidated monthly salary to estimate 1/30 day’s pay.');
          return { code:'MONTHLY_DAY_PAY', heading:'Monthly-paid officer – additional day’s pay reference',
            additionalDayPay:salary/30,
            advice:'Chapter VIII 9:2 states an additional day’s pay at 1/30 of monthly salary for a monthly-paid officer who is not a Staff Officer, Field Officer or otherwise OT-ineligible, and was not required by service conditions to work.' };
        }
        return { code:'MONTHLY_CHOICE', heading:'Monthly-paid officer – choose a concession',
          advice:'Chapter VIII 9:2 permits an eligible monthly-paid officer to choose leave in lieu or additional day’s pay at 1/30 of monthly salary. Confirm the classification and conditions before selecting.' };
      }
      return { code:'PAY_BASIS_UNKNOWN', heading:'Pay basis not confirmed', advice:'Select daily-paid or monthly-paid before interpreting this rule.' };
    }
    return { code:'CHECK_CONDITIONS', heading:'Check service conditions', advice:'The available information does not establish the applicable public holiday concession.' };
  }

  g.SalaryProRailwayOT = Object.freeze({
    fractions:FRACTIONS.map(item => ({...item})),
    parseMinuteSegments,
    countDailyOvertime,
    weeklyRosterExcess,
    calculateHourlyRate,
    estimateOvertime,
    section10Eligibility,
    section10HolidayReference,
    holidayGuidance
  });
})(window);
