import test from 'node:test';
import assert from 'node:assert/strict';
import {
  METRICS_CONFIG,
  computeSleepDurationMinutes,
  formatDurationCompact,
  getActiveSleepForDate,
  mergeMetricsStore,
  normalizeSleepEntry,
  parseShortcutSleepPayload,
} from '../js/metrics.js';

test('computeSleepDurationMinutes handles overnight and same-day ranges', () => {
  assert.equal(computeSleepDurationMinutes('23:30', '07:00'), 450);
  assert.equal(computeSleepDurationMinutes('00:45', '07:15'), 390);
  assert.equal(computeSleepDurationMinutes('22:00', '06:00'), 480);
  assert.equal(computeSleepDurationMinutes('bad', '07:00'), null);
});

test('formatDurationCompact formats hours and minutes cleanly', () => {
  assert.equal(formatDurationCompact(450), '7h 30m');
  assert.equal(formatDurationCompact(480), '8h');
  assert.equal(formatDurationCompact(45), '45m');
  assert.equal(formatDurationCompact(0), '—');
});

test('normalizeSleepEntry accepts manual, shortcut hours, and future healthkit sources', () => {
  const fromShortcut = normalizeSleepEntry({
    hours: 7.5,
    bedtime: '23:30',
    wakeTime: '07:00',
    source: 'shortcut',
    updatedAt: 1000,
  });
  assert.equal(fromShortcut.durationMinutes, 450);
  assert.equal(fromShortcut.source, 'shortcut');

  const fromHealthKit = normalizeSleepEntry({
    durationMinutes: 462,
    source: 'healthkit',
    updatedAt: 2000,
  });
  assert.equal(fromHealthKit.durationMinutes, 462);
  assert.equal(fromHealthKit.source, 'healthkit');
});

test('mergeMetricsStore merges per-day sleep by latest updatedAt and preserves future metric keys', () => {
  const local = {
    schemaVersion: 1,
    app: 'venrin-metrics',
    updatedAt: 2000,
    days: {
      '2026-12-10': {
        sleep: { durationMinutes: 420, bedtime: '00:00', wakeTime: '07:00', source: 'manual', updatedAt: 1000, deletedAt: null },
      },
      '2026-12-11': {
        sleep: { durationMinutes: 450, bedtime: '23:30', wakeTime: '07:00', source: 'manual', updatedAt: 2000, deletedAt: null },
      },
    },
  };

  const remote = {
    schemaVersion: 1,
    app: 'venrin-metrics',
    updatedAt: 3000,
    days: {
      '2026-12-10': {
        sleep: { durationMinutes: 440, bedtime: '23:40', wakeTime: '07:00', source: 'shortcut', updatedAt: 3000, deletedAt: null },
        screenTime: { totalMinutes: 180 },
      },
    },
  };

  const { merged, localChanged, remoteNeedsPush } = mergeMetricsStore(local, remote);
  assert.equal(localChanged, true);
  assert.equal(remoteNeedsPush, true);
  assert.equal(merged.days['2026-12-10'].sleep.durationMinutes, 440);
  assert.equal(merged.days['2026-12-10'].sleep.source, 'shortcut');
  assert.deepEqual(merged.days['2026-12-10'].screenTime, { totalMinutes: 180 });
  assert.equal(merged.days['2026-12-11'].sleep.durationMinutes, 450);
  assert.equal(getActiveSleepForDate(merged, '2026-12-11').durationMinutes, 450);
});

test('METRICS_CONFIG defaults to isolated venrin_metrics.json and enabled true', () => {
  assert.equal(METRICS_CONFIG.enabled, true);
  assert.equal(METRICS_CONFIG.gistFilename, 'venrin_metrics.json');
  assert.equal(METRICS_CONFIG.shortcutSleepFilename, 'venrin_sleep_latest.json');
});

test('parseShortcutSleepPayload handles flat minutes, raw seconds from Shortcuts, and date formats', () => {
  const res1 = parseShortcutSleepPayload(
    { date: '2026/12/11', minutes: 450 },
    { fallbackUpdatedAt: 5000 }
  );
  assert.equal(res1.date, '2026-12-11');
  assert.equal(res1.sleep.durationMinutes, 450);
  assert.equal(res1.sleep.source, 'shortcut');
  assert.equal(res1.sleep.updatedAt, 5000);

  // Raw seconds (> 1440) auto-converted to minutes
  const res2 = parseShortcutSleepPayload(
    { minutes: 27000 },
    { fallbackDate: '2026-12-11', fallbackUpdatedAt: 6000 }
  );
  assert.equal(res2.date, '2026-12-11');
  assert.equal(res2.sleep.durationMinutes, 450);
});
