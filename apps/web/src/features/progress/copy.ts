/**
 * Every user-visible string of the Progress screens. The initial route's strings (palette labels, the Today card's
 * title, the lazy-chunk failure) live in `copy.nav.ts`, which this file re-exports. B7b lists all of it in
 * `docs/notes/B7b.md` under "Copy for content.md".
 */
import type { Muscle } from '@castiron/core/schema';
import type { StrengthLevel } from '@castiron/core/training';
import { MINUS_SIGN } from '@/lib/format';
import { NAV_COPY } from './copy.nav';

export * from './copy.nav';

/** Core's `strengthLevel` returns these keys; the labels are the only copy. No other level names exist. */
export const LEVEL_LABELS: Readonly<Record<StrengthLevel, string>> = {
  beginner: 'Beginner',
  novice: 'Novice',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  elite: 'Elite',
};

export const MUSCLE_NAMES: Readonly<Record<Muscle, string>> = {
  abdominals: 'Abdominals',
  abductors: 'Abductors',
  adductors: 'Adductors',
  biceps: 'Biceps',
  calves: 'Calves',
  chest: 'Chest',
  forearms: 'Forearms',
  glutes: 'Glutes',
  hamstrings: 'Hamstrings',
  lats: 'Lats',
  'lower-back': 'Lower back',
  'middle-back': 'Middle back',
  neck: 'Neck',
  quadriceps: 'Quadriceps',
  shoulders: 'Shoulders',
  traps: 'Traps',
  triceps: 'Triceps',
};

export const GROUP_LABELS = {
  legs: 'Legs',
  back: 'Back',
  chest: 'Chest',
  shoulders: 'Shoulders',
  arms: 'Arms',
} as const;

export const ANCHOR_LABELS = {
  squat: 'Back Squat',
  bench: 'Bench Press',
  deadlift: 'Deadlift',
  ohp: 'Overhead Press',
  pullup: 'Pull-Up',
  row: 'Barbell Row',
  curl: 'Barbell Curl',
} as const;

export const COPY = {
  ...NAV_COPY,
  pageTitle: 'Progress',
  subNavLabel: 'Progress sections',
  nav: {
    overview: 'Overview',
    strength: 'Strength Score',
    volume: 'Volume & Freshness',
    volumePill: 'Volume',
    nutrition: 'Nutrition',
    targets: 'Targets',
  },
  back: { progress: 'Progress', train: 'Exercise details' },
  loading: 'Loading your progress',
  estimateBadge: 'Heuristic estimates',
  seeDetails: 'See details',
  openTargets: 'Open Targets',
  cardError: {
    title: (name: string) => `${name} couldn't load`,
    description:
      'Your data is still stored on this device. Retry, or open diagnostics to see what happened.',
    retry: 'Retry',
    diagnostics: 'Open diagnostics',
  },
  range: {
    label: 'Time range',
    threeMonths: '3M',
    sixMonths: '6M',
    oneYear: '1Y',
    all: 'All',
    days7: '7D',
    days30: '30D',
    days90: '90D',
  },
  strength: {
    cardTitle: 'Strength Score',
    pageTitle: 'Strength Score',
    summaryBuilding: (score: number, scored: number) =>
      `${String(score)} · Building · ${String(scored)}/5 groups`,
    summaryLevel: (score: number, level: string) => `${String(score)} · ${level}`,
    buildingHint:
      'Train every group to see your level. A group you have not trained counts as 0, so adding one never lowers your score.',
    noWeighInTitle: 'No weigh-in yet',
    noWeighIn:
      'The Strength Score normalises each lift by your body weight, so it needs one weigh-in.',
    logWeighIn: 'Log a weigh-in',
    noSexTitle: 'Strength Score needs a male or female curve',
    noSex:
      'The DOTS polynomials that normalise lifts by body weight exist for a male or a female curve. Set the one you want to use in Targets and the score will appear.',
    noLiftsTitle: 'No scored lifts yet',
    noLifts: 'Log a working set of any of these lifts and your score starts building:',
    unavailable: 'The score is not available for this week.',
    gapWeek: 'No weigh-in yet',
    gapWeekNoSex: 'Pick a male or female curve in Targets',
    chartTitle: 'Strength Score over time',
    chartSeries: 'Strength Score',
    chartEmpty: 'Log a few weeks of lifts and a weigh-in to plot your Strength Score.',
    chartSummary: (first: number, last: number, weeks: number) =>
      weeks <= 1
        ? `Strength Score ${String(last)} this week.`
        : `Strength Score ${first === last ? `stayed at ${String(last)}` : `went from ${String(first)} to ${String(last)}`} over ${String(weeks)} weeks.`,
    breakdownTitle: 'Strength by group',
    groupNotTrained: 'Not trained yet',
    groupScore: (score: number) => `${String(score)} of 600`,
    anchorLine: (name: string, score: number) => `${name}: ${String(score)}`,
    bestE1rm: 'Best e1RM',
    dotsFactor: 'Body-weight factor',
    normalised: 'Normalised by your body weight',
    contributing: 'Contributing lifts',
    noContributing: 'No contributing lifts logged yet',
    explainTitle: 'How the score works',
    explainIntro:
      'Each anchor lift is converted to an estimated one-rep max (e1RM), divided by a body-weight factor from the DOTS polynomial, and compared with strength standards for your sex. These are heuristic estimates, not a test of anything.',
    explainDecay: (graceDays: number, weeklyPct: number, floorPct: number, windowDays: number) =>
      `A lift counts in full for ${String(graceDays)} days, then loses ${String(weeklyPct)}% a week down to ${String(floorPct)}% of its value, and drops out after ${String(windowDays)} days. The score follows what you can do now.`,
    explainKx:
      'Variations of an anchor lift count at a fraction of it (the kx factor), so a dumbbell press feeds the bench score at a discount.',
    explainGroups: (weights: string) =>
      `Five groups (Legs, Back, Chest, Shoulders, Arms) each score 0 to 600 and count in your overall score as ${weights}. A group you have not trained counts as 0.`,
    bandsTitle: 'Levels',
    bandsHeading: { level: 'Level', range: 'Score' },
    bandRange: (from: number, to: number) => `${String(from)}–${String(to)}`,
    bandsNote: 'A level shows once all five groups have a score. Until then you see Building.',
    thresholdsTitle: 'Strength standards',
    thresholdsIntro:
      'The ratio of your estimated one-rep max to body weight (adjusted for body size) that earns each score on a lift.',
    thresholdsFor: (sex: string) => `Standards for the ${sex} curve`,
    thresholdsBoth: 'No sex set yet, so both curves are shown',
    thresholdsHeading: { lift: 'Lift', points: (n: number) => `${String(n)} points` },
    male: 'Male',
    female: 'Female',
    multiple: (ratio: string) => `${ratio}×`,
    historyTitle: 'Weekly history',
    tableWeek: 'Week ending',
    tableScore: 'Score',
    tableGroups: 'Groups scored',
    historyShowAll: (weeks: number) => `Show all ${String(weeks)} weeks`,
    historyShowRecent: (weeks: number) => `Show the last ${String(weeks)} weeks`,
  },
  exercise: {
    notFoundTitle: 'Exercise not found',
    notFound: "This exercise isn't in your library any more. Its logged sets are still stored.",
    back: 'Back to Progress',
    pageTitle: (name: string) => name,
    info: 'Exercise info',
    prTitle: 'Personal records',
    bestE1rm: 'Best e1RM',
    est: 'est.',
    heaviest: 'Heaviest set',
    bestVolume: 'Best set volume',
    bestDuration: 'Longest duration',
    bestDistance: 'Longest distance',
    repMaxes: 'Best load at each rep count',
    repMaxesToggle: 'Best load at 1–12 reps',
    repMaxesEmpty: 'No rep records yet',
    repLabel: (reps: number) => `${String(reps)} ${reps === 1 ? 'rep' : 'reps'}`,
    metricLabel: 'Chart metric',
    metrics: { e1rm: 'e1RM', topSet: 'Top set', volume: 'Volume' },
    chartTitle: (metric: string) => `${metric} over time`,
    chartEmpty: 'Log a completed session to start your history.',
    oneSession: 'Log 2 sessions to plot a trend line',
    chartSummary: (metric: string, first: string, last: string, sessions: number) =>
      `${metric}: ${first === last ? last : `${first} to ${last}`} across ${String(sessions)} sessions.`,
    chartSummaryOne: (metric: string, value: string) => `${metric}: ${value} in your one session.`,
    footnote:
      'e1RM is an estimate: RTS tables for sets of 1–10 reps at RIR, Epley otherwise. It is a guide, and it moves with how hard each set was.',
    sessionsTitle: 'Sessions',
    sessionsEmpty: 'No completed sessions yet',
    colDate: 'Date',
    colWorkout: 'Workout',
    colSets: 'Sets',
    colReps: 'Reps',
    colLoad: 'Best load',
    colBestTime: 'Longest',
    colTopSet: 'Top set',
    colBest: 'Best e1RM',
    colVolume: 'Volume',
    openWorkout: (name: string) => `Open workout ${name}`,
    sets: (n: number) => `${String(n)} ${n === 1 ? 'set' : 'sets'}`,
    noWeighIn: 'No weigh-in yet, so body-weight lifts cannot show a load.',
    metricUnavailable: 'No loads for this metric yet',
    durationUnit: 'min',
  },
  volume: {
    pageTitle: 'Volume & Freshness',
    modeLabel: 'View',
    modes: { volume: 'Weekly volume', freshness: 'Freshness (est.)' },
    weekLabel: 'Week',
    prevWeek: 'Previous week',
    nextWeek: 'Next week',
    thisWeek: 'This week',
    heading: {
      muscle: 'Muscle',
      sets: 'Hard sets',
      band: 'Against 6–20',
      fresh: 'Fresh (est.)',
      action: 'Reset',
    },
    emptyTitle: 'No sets this week yet',
    empty: 'Complete working sets this week to see volume by muscle',
    emptyWeek: 'No working sets were logged this week',
    legendTitle: 'Legend',
    legend: {
      0: 'None',
      1: 'Under 6 sets',
      2: '6 to 10 sets',
      3: '10 to 20 sets',
      4: 'More than 20 sets',
    },
    targetBand: 'Target band: 6–20 hard sets',
    inBand: 'In the 6–20 band',
    belowBand: 'Below the 6–20 band',
    aboveBand: 'More volume, diminishing returns',
    sets: (n: string) => `${n} sets`,
    setsOne: '1 set',
    summary: (sets: string, inBand: number) =>
      `${sets} hard sets · ${String(inBand)} ${inBand === 1 ? 'muscle' : 'muscles'} in 6–20`,
    summaryNone: 'No hard sets this week',
    method:
      'Hard sets count working sets within 4 reps of failure. A muscle trained as a secondary mover counts half a set.',
    freshnessBanner:
      'Estimated recovery — exponential decay model based on recent hard sets. Reset any muscle that feels ready.',
    freshnessValue: (pct: number) => `${String(pct)}% fresh (est.)`,
    freshnessTitle: 'Estimated freshness',
    freshnessTableLabel: 'Estimated freshness by muscle',
    freshnessLegend: {
      0: 'Fully fresh',
      1: '76 to 99% fresh',
      2: '51 to 75% fresh',
      3: '26 to 50% fresh',
      4: '25% fresh or less',
    },
    resetLabel: 'Reset to 100%',
    resetAria: (muscle: string) => `Reset to 100%: ${muscle}`,
    resetDone: (muscle: string) => `Reset ${muscle} to 100% fresh`,
    undo: 'Undo',
    undone: 'Restored your previous freshness',
    resetFailed: "Couldn't save that reset. Your freshness estimates are unchanged. Try again.",
    undoFailed: "Couldn't undo that reset. Try again.",
    mapLabel: 'Muscle map',
    tableLabel: 'Hard sets and freshness by muscle',
  },
  nutrition: {
    pageTitle: 'Nutrition trends',
    rangeLabel: 'Days shown',
    emptyTitle: 'Not enough food logged yet',
    empty: 'Log at least 3 days of food to see nutrition trends',
    logFood: 'Open the food diary',
    daysLogged: (logged: number, range: number) =>
      `${String(logged)} of ${String(range)} days logged`,
    caloriesTitle: 'Daily calories vs target',
    caloriesIntake: 'Calories',
    caloriesTarget: 'Target',
    caloriesSummary: (average: string, target: string | null) =>
      target === null
        ? `Average ${average} per logged day.`
        : `Average ${average} per logged day, against a target of ${target}.`,
    macrosTitle: 'Macro split over time',
    macroProtein: 'Protein',
    macroCarbs: 'Carbs',
    macroFat: 'Fat',
    macrosSummary: (p: string, c: string, f: string) =>
      `Average per logged day: protein ${p}, carbs ${c}, fat ${f}.`,
    chartEmpty: 'Log a few days of food to plot this chart.',
    averagesTitle: 'Daily averages',
    energy: 'Energy',
    protein: 'Protein',
    carbs: 'Carbs',
    fat: 'Fat',
    fiber: 'Fiber',
    water: 'Water',
    perDay: 'per logged day',
    /** `single`: Numbers-light hides the calorie chart, so one chart is left. */
    todayLeftOut: (single: boolean) =>
      `The ${single ? 'chart' : 'charts'} and averages leave out today until you mark its diary complete.`,
    /** With too few days to show: today is logged but left out. Also on the overview card. */
    todayCounts: 'Today counts once you mark its diary complete.',
    notRecorded: 'Not recorded',
    expenditureTitle: 'Adaptive expenditure',
    expenditureUnit: 'kcal/day',
    expenditureConfidence: {
      adaptive: 'Estimated from your intake and weight trend over recent weeks.',
      bounded: 'Estimated from your profile, adjusted a little by your recent weight trend.',
    },
    /**
     * What the warm-up still needs. `daysNeeded` is core's earliest day if you log food and weigh in every day; when it
     * is the longer wait (or nothing else is missing) the line says how many more days of logging, never an empty list.
     */
    expenditureWarmup: (completeDays: number, weighIns: number, daysNeeded: number) => {
      const days = Math.max(1, Math.ceil(daysNeeded));
      if (days > Math.max(completeDays, weighIns) || (completeDays <= 0 && weighIns <= 0)) {
        return `Keep logging for ${String(days)} more ${days === 1 ? 'day' : 'days'} to unlock adaptive expenditure`;
      }
      const parts: string[] = [];
      if (completeDays > 0) {
        parts.push(`${String(completeDays)} more complete ${completeDays === 1 ? 'day' : 'days'}`);
      }
      if (weighIns > 0) {
        parts.push(`${String(weighIns)} more ${weighIns === 1 ? 'weigh-in' : 'weigh-ins'}`);
      }
      return `Log ${parts.join(' and ')} to unlock adaptive expenditure`;
    },
    expenditureWarmupHeld: (kcal: string) => `Until then your last estimate stays at ${kcal}.`,
    expenditureSuspended:
      'During pregnancy and lactation Castiron uses a published energy formula and does not adapt from weight changes.',
    expenditureIncompleteProfile:
      'Complete your profile (sex, birth month, height, activity) and log a weigh-in to estimate your expenditure.',
    expenditureUnderAge: 'Adaptive expenditure is only calculated for adults.',
    microTitle: 'Micronutrient averages',
    microBasis: (logged: number) =>
      `${String(logged)} logged ${logged === 1 ? 'day' : 'days'}. Each average uses only the days that recorded that nutrient.`,
    microRowBasis: (known: number, logged: number) =>
      `${String(known)} of ${String(logged)} logged days`,
    microHeading: {
      nutrient: 'Nutrient',
      average: 'Average',
      goal: 'Reference',
    },
    microNoData: 'No data',
    microNoRefs: 'Add your birth month and sex in Targets to compare with reference values.',
    microOver: 'Above the upper limit',
    microGoalAtLeast: (v: string) => `at least ${v}`,
    microUpperAtMost: (v: string) => `up to ${v}`,
    microFootnote:
      'Foods without a label for a nutrient leave it out of that day. Missing never counts as zero. Reference values are general guides, not medical advice.',
    micro: {
      sodiumMg: 'Sodium',
      potassiumMg: 'Potassium',
      calciumMg: 'Calcium',
      ironMg: 'Iron',
      vitaminDMcg: 'Vitamin D',
      vitaminCMg: 'Vitamin C',
      cholesterolMg: 'Cholesterol',
      sugarsG: 'Sugars',
      addedSugarsG: 'Added sugars',
      satFatG: 'Saturated fat',
      transFatG: 'Trans fat',
    },
    numbersLightNote: 'Energy figures are hidden while Numbers-light is on.',
  },
  overview: {
    strengthCard: 'Strength Score',
    volumeCard: 'Weekly volume',
    nutritionCard: 'Nutrition, last 7 days',
    bodyCard: 'Body trends',
    calendarCard: 'Last 12 weeks',
    strengthEmpty: 'Log a weigh-in and a few lifts to see your Strength Score.',
    volumeEmpty: 'Complete working sets this week to see volume by muscle',
    nutritionEmpty: 'Log at least 3 days of food to see nutrition trends',
    /** `range`: the days the card counts (6 when an unfinished today is left out). */
    nutritionLine: (logged: number, range: number, protein: string | null) =>
      protein === null
        ? `${String(logged)} of ${String(range)} days logged`
        : `${String(logged)} of ${String(range)} days logged · protein ${protein} per day`,
    bodyEmpty: 'Log a weigh-in and Castiron will draw your trend here.',
    bodyChartTitle: 'Weight trend',
    bodyTrend: 'Trend',
    bodyWeight: 'Weight',
    bodyRate: (sign: '+' | typeof MINUS_SIGN | '', amount: string, unit: string) =>
      sign === '' ? 'no change per week' : `${sign}${amount} ${unit} per week`,
    bodySummary: (trend: string, rate: string | null) =>
      rate === null ? `Trend ${trend}` : `Trend ${trend}, ${rate}`,
    bodyLatestMeasure: (label: string, value: string, date: string) =>
      `Latest ${label}: ${value} (${date})`,
    bodyLink: 'Open Body',
    readinessCard: 'Readiness & volume',
    readinessEmpty:
      'Rate how ready you feel before a workout to see readiness alongside session volume.',
    readinessBand: 'Readiness',
    readinessVolumeBand: 'Volume',
    readinessWorkoutFallback: 'Workout',
    readinessValue: (score: number, label: string) => `${String(score)}/5 · ${label}`,
    readinessSummaryCount: (count: number, firstDate: string, lastDate: string) =>
      count === 1
        ? `1 check-in, ${firstDate}.`
        : firstDate === lastDate
          ? `${String(count)} check-ins, ${firstDate}.`
          : `${String(count)} check-ins, ${firstDate}–${lastDate}.`,
    readinessSummaryAvg: (avg: string, latestScore: number, latestLabel: string) =>
      `Average readiness ${avg} of 5; latest ${String(latestScore)}/5 (${latestLabel}).`,
    readinessSummarySingle: (score: number, label: string) =>
      `Readiness ${String(score)}/5 (${label}).`,
    readinessSummaryGroups: (high: string, other: string) =>
      `Sessions rated Good or Great averaged ${high}; the others ${other}.`,
    readinessTable: {
      date: 'Date',
      workout: 'Workout',
      readiness: 'Readiness',
      volume: 'Volume',
    },
    calendarSummary: (days: number, weeks: number) =>
      days === 0
        ? `No workouts in the last ${String(weeks)} weeks.`
        : `${String(days)} ${days === 1 ? 'day' : 'days'} with a workout in the last ${String(weeks)} weeks.`,
    calendarLabel: 'Workout days, last 12 weeks',
    calendarTableToggle: 'Show as a table',
    calendarDay: (label: string, count: number) =>
      count === 0
        ? `${label}: no workout`
        : `${label}: ${String(count)} ${count === 1 ? 'workout' : 'workouts'}`,
    calendarTable: { week: 'Week of', days: 'Days trained', workouts: 'Workouts' },
    recentPrs: 'Recent personal records',
    recentPrsEmpty: 'No personal records yet',
    recentPrsError: 'Your recent records could not be loaded.',
    prLine: (name: string, value: string) => `${name}: ${value}`,
    prEst: 'est.',
  },
  today: {
    empty: 'Open Progress to see your trends.',
    strength: (line: string) => `Strength ${line}`,
    volume: (line: string) => line,
    open: 'Open Progress',
  },
  body: {
    kinds: {
      weight: 'Weight',
      bodyFat: 'Body fat',
      waist: 'Waist',
      hips: 'Hips',
      chest: 'Chest',
      neck: 'Neck',
      arm: 'Arm',
      thigh: 'Thigh',
      calf: 'Calf',
    },
  },
} as const;
