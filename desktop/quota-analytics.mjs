// Pure quota pace, burn-curve geometry, and subscription expiry helpers.
// createQuotaAnalytics() is self-contained so it can be serialized into the Electron renderer.
export function createQuotaAnalytics() {
  const DAY_MS = 86_400_000;
  const SEVEN_DAYS_MS = 7 * DAY_MS;
  const EARLY_MS = 6 * 3_600_000;
  const MAX_CURVE_POINTS = 48;
  const MIN_CURVE_GAP_MS = 5 * 60_000;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function round2(v) {
    return Math.round(v * 100) / 100;
  }

  function computeWeeklyPace(weekWindow, nowMs = Date.now()) {
    if (!weekWindow || typeof weekWindow !== 'object' || !Number.isFinite(nowMs)) return null;
    const used = Number(weekWindow.used);
    const resetsAt = Number(weekWindow.resetsAt);
    if (!Number.isFinite(used) || !Number.isFinite(resetsAt) || resetsAt <= 0) return null;
    const resetTimeMs = resetsAt * 1000;
    if (resetTimeMs <= nowMs) return null;

    const mins = Number(weekWindow.minutes);
    const cycleDurationMs = Number.isFinite(mins) && mins >= 1440 ? mins * 60_000 : SEVEN_DAYS_MS;
    const cycleStartMs = resetTimeMs - cycleDurationMs;
    const remainingMs = Math.max(0, resetTimeMs - nowMs);
    const elapsedMs = clamp(nowMs - cycleStartMs, 0, cycleDurationMs);
    const elapsedDays = elapsedMs / DAY_MS;
    const totalDays = cycleDurationMs / DAY_MS;
    const remainingDays = remainingMs / DAY_MS;
    const totalCycleDays = Math.max(1, Math.round(totalDays));
    const dayIndex = Math.min(totalCycleDays, Math.max(1, Math.floor(elapsedDays) + 1));

    const leftPct = clamp(round1(100 - used), 0, 100);
    const usedPct = clamp(round1(used), 0, 100);
    const expectedLeftPct = clamp(round1((remainingMs / cycleDurationMs) * 100), 0, 100);
    const deltaPct = round1(leftPct - expectedLeftPct);

    let status = 'steady';
    if (leftPct >= 99.9) status = 'untouched';
    else if (elapsedMs < EARLY_MS) status = 'early';
    else if (deltaPct <= -10) status = 'fast';
    else if (deltaPct >= 5) status = 'surplus';

    const isFinalDay = remainingDays > 0 && remainingDays < 1;
    const dailyBudgetPct = remainingDays >= 1
      ? round1(leftPct / remainingDays)
      : (remainingDays > 0 ? leftPct : 0);

    let projectedDaysLeft = null;
    if (elapsedMs >= EARLY_MS && usedPct >= 2 && elapsedDays > 0) {
      const ratePerDay = usedPct / elapsedDays;
      if (ratePerDay > 0) {
        projectedDaysLeft = round1(Math.min(99, leftPct / ratePerDay));
      }
    }
    const willLastUntilReset = projectedDaysLeft != null && projectedDaysLeft >= remainingDays - 0.05;

    return {
      cycleStartMs,
      resetTimeMs,
      cycleDurationMs,
      elapsedMs,
      remainingMs,
      elapsedDays,
      totalDays,
      remainingDays,
      dayIndex,
      totalCycleDays,
      leftPct,
      usedPct,
      expectedLeftPct,
      deltaPct,
      status,
      dailyBudgetPct,
      isFinalDay,
      projectedDaysLeft,
      willLastUntilReset
    };
  }

  function sanitizeCurvePoints(rawPoints) {
    if (!Array.isArray(rawPoints)) return [];
    const clean = [];
    for (const pt of rawPoints) {
      const atMs = Number(pt?.atMs ?? pt?.t);
      const left = Number(pt?.left ?? pt?.l);
      if (!Number.isFinite(atMs) || atMs <= 0 || !Number.isFinite(left)) continue;
      clean.push({ atMs: Math.floor(atMs), left: clamp(round1(left), 0, 100) });
    }
    clean.sort((a, b) => a.atMs - b.atMs);
    const deduped = [];
    for (const pt of clean) {
      const prev = deduped[deduped.length - 1];
      if (prev && prev.atMs === pt.atMs) deduped[deduped.length - 1] = pt;
      else deduped.push(pt);
    }
    return deduped.slice(-MAX_CURVE_POINTS);
  }

  function appendCurveSample(bucket, { atMs, left, resetsAt = null } = {}) {
    const ts = Number.isFinite(atMs) && atMs > 0 ? Math.floor(atMs) : Date.now();
    const val = Number.isFinite(left) ? clamp(round1(left), 0, 100) : null;
    if (val === null) return bucket || { resetsAt: null, points: [] };

    const nextReset = Number.isFinite(Number(resetsAt)) && Number(resetsAt) > 0 ? Number(resetsAt) : null;
    const prevReset = Number.isFinite(Number(bucket?.resetsAt)) && Number(bucket.resetsAt) > 0 ? Number(bucket.resetsAt) : null;
    let points = sanitizeCurvePoints(bucket?.points);

    // Detect cycle reset: reset timestamp shifted forward significantly (>5 min) or quota jumped up >= 15%.
    const resetShifted = prevReset && nextReset && nextReset - prevReset > 300;
    const last = points[points.length - 1];
    const quotaJumped = last && val - last.left >= 15;
    if (resetShifted || quotaJumped) {
      points = [{ atMs: ts, left: val }];
      return { resetsAt: nextReset ?? prevReset, points };
    }

    if (!points.length) {
      points = [{ atMs: ts, left: val }];
    } else if (ts < last.atMs) {
      return { resetsAt: nextReset ?? prevReset, points };
    } else if (ts === last.atMs) {
      points[points.length - 1] = { atMs: ts, left: val };
    } else {
      const changed = Math.abs(last.left - val) >= 0.2;
      if (changed || ts - last.atMs >= MIN_CURVE_GAP_MS) {
        points.push({ atMs: ts, left: val });
      } else if (
        points.length >= 2 &&
        Math.abs(points[points.length - 2].left - last.left) < 0.2 &&
        Math.abs(last.left - val) < 0.2
      ) {
        points[points.length - 1] = { atMs: ts, left: val };
      } else {
        points.push({ atMs: ts, left: val });
      }
      if (points.length > MAX_CURVE_POINTS) {
        points = [points[0], ...points.slice(-(MAX_CURVE_POINTS - 1))];
      }
    }
    return { resetsAt: nextReset ?? prevReset, points };
  }

  function buildBurnCurveGeometry(rawPoints = [], {
    width = 236,
    height = 66,
    padX = 8,
    padY = 8,
    weekPace = null
  } = {}) {
    const w = Number.isFinite(width) && width >= 40 ? Math.round(width) : 236;
    const h = Number.isFinite(height) && height >= 24 ? Math.round(height) : 66;
    const px = Number.isFinite(padX) && padX >= 0 ? Math.min(padX, w / 4) : 8;
    const py = Number.isFinite(padY) && padY >= 0 ? Math.min(padY, h / 4) : 8;
    const plotW = Math.max(1, w - px * 2);
    const plotH = Math.max(1, h - py * 2);
    const yFor = pct => round2(py + (1 - clamp(pct, 0, 100) / 100) * plotH);

    const refLines = [
      { pct: 100, y: yFor(100) },
      { pct: 50, y: yFor(50) },
      { pct: 0, y: yFor(0) }
    ];

    const deduped = sanitizeCurvePoints(rawPoints);
    let sliceStart = 0;
    for (let i = 1; i < deduped.length; i++) {
      if (deduped[i].left - deduped[i - 1].left >= 15) sliceStart = i;
    }
    const series = sliceStart > 0 ? deduped.slice(sliceStart) : deduped;
    const sampleCount = series.length;
    if (sampleCount === 0) {
      return {
        width: w, height: h, sampleCount: 0, hasCurve: false,
        points: [], linePath: '', areaPath: '', pacePath: '',
        refLines, latestPoint: null,
        firstAtMs: null, lastAtMs: null, startLeft: null, endLeft: null,
        consumedPct: 0, spanMs: 0, tone: 'ok'
      };
    }

    const firstAtMs = series[0].atMs;
    const lastAtMs = series[sampleCount - 1].atMs;
    const spanMs = Math.max(0, lastAtMs - firstAtMs);
    const coords = series.map((pt, index) => {
      const ratio = sampleCount === 1
        ? 0.5
        : (spanMs > 0 ? (pt.atMs - firstAtMs) / spanMs : index / (sampleCount - 1));
      return {
        atMs: pt.atMs,
        left: pt.left,
        x: round2(px + ratio * plotW),
        y: yFor(pt.left)
      };
    });

    const startLeft = series[0].left;
    const endLeft = series[sampleCount - 1].left;
    const consumedPct = round1(Math.max(0, startLeft - endLeft));
    const tone = endLeft <= 15 ? 'critical' : endLeft <= 35 ? 'warning' : 'ok';
    const latestPoint = coords[coords.length - 1];

    let pacePath = '';
    if (weekPace && sampleCount >= 2 && spanMs > 0 && weekPace.cycleDurationMs > 0) {
      const expAt = ts => clamp(((weekPace.resetTimeMs - ts) / weekPace.cycleDurationMs) * 100, 0, 100);
      const y0 = yFor(expAt(firstAtMs));
      const y1 = yFor(expAt(lastAtMs));
      pacePath = `M ${coords[0].x} ${y0} L ${latestPoint.x} ${y1}`;
    }

    if (sampleCount < 2) {
      return {
        width: w, height: h, sampleCount, hasCurve: false,
        points: coords, linePath: '', areaPath: '', pacePath: '',
        refLines, latestPoint,
        firstAtMs, lastAtMs, startLeft, endLeft,
        consumedPct: 0, spanMs: 0, tone
      };
    }

    let linePath = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 1; i < coords.length; i++) {
      const p0 = coords[i - 1];
      const p1 = coords[i];
      const midX = round2((p0.x + p1.x) / 2);
      linePath += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    const baseY = yFor(0);
    const areaPath = `${linePath} L ${latestPoint.x} ${baseY} L ${coords[0].x} ${baseY} Z`;

    return {
      width: w, height: h, sampleCount, hasCurve: true,
      points: coords, linePath, areaPath, pacePath,
      refLines, latestPoint,
      firstAtMs, lastAtMs, startLeft, endLeft,
      consumedPct, spanMs, tone
    };
  }

  function computeExpiryStatus(expiresAt, nowMs = Date.now()) {
    if (typeof expiresAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) return null;
    const [y, m, d] = expiresAt.split('-').map(Number);
    if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const nowDate = new Date(nowMs);
    const todayUtc = Date.UTC(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
    const targetUtc = Date.UTC(y, m - 1, d);
    const daysLeft = Math.round((targetUtc - todayUtc) / DAY_MS);
    const tone = daysLeft < 0 ? 'expired' : daysLeft === 0 ? 'today' : daysLeft <= 3 ? 'soon' : 'ok';
    return { expiresAt, year: y, month: m, day: d, daysLeft, tone };
  }

  return {
    computeWeeklyPace,
    sanitizeCurvePoints,
    appendCurveSample,
    buildBurnCurveGeometry,
    computeExpiryStatus
  };
}

const defaultAnalytics = createQuotaAnalytics();
export const {
  computeWeeklyPace,
  sanitizeCurvePoints,
  appendCurveSample,
  buildBurnCurveGeometry,
  computeExpiryStatus
} = defaultAnalytics;
