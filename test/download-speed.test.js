'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DownloadSpeedTracker } = require('../src/common/download-speed');

function fixture() {
  let time = 0;
  const tracker = new DownloadSpeedTracker({ now: () => time });
  const at = (ms, transferred, total = 1000000) => {
    time = ms;
    return tracker.update({ transferred, total, bytesPerSecond: 999999 });
  };
  return { tracker, at };
}

test('download speed uses recent three seconds, not the lifetime average', () => {
  const { at } = fixture();
  assert.equal(at(1000, 9000), 9000);
  assert.equal(at(2000, 18000), 9000);
  assert.equal(at(3000, 27000), 9000);
  assert.equal(at(4000, 30000), 7000);
  assert.equal(at(5000, 33000), 5000);
  assert.equal(at(6000, 36000), 3000);
  assert.equal(at(7000, 45000), 5000);
  assert.equal(at(8000, 54000), 7000);
  assert.equal(at(9000, 63000), 9000);
});

test('download speed weights uneven intervals and interpolates the window boundary', () => {
  const { at } = fixture();
  assert.equal(at(500, 5000), 10000);
  assert.equal(at(2000, 6500), 3250);
  assert.equal(at(4000, 10500), 1667);
});

test('stalled progress ages out old bytes, including long gaps and duplicate counters', () => {
  const { at } = fixture();
  assert.equal(at(1000, 9000), 9000);
  assert.equal(at(2000, 9000), 4500);
  assert.equal(at(4000, 9000), 0);
  assert.equal(at(10000, 9000), 0);
  assert.equal(at(11000, 12000), 1000);
});

test('retries, counter rollback and changed download size start a new speed history', () => {
  const { at, tracker } = fixture();
  at(1000, 9000);
  tracker.reset();
  assert.equal(at(2000, 1000), 1000);
  assert.equal(at(3000, 3000), 1500);
  assert.equal(at(4000, 100), 0);
  assert.equal(at(5000, 600), 500);
  assert.equal(at(6000, 700, 2000000), 0);
  assert.equal(at(7000, 1700, 2000000), 1000);
});

test('same-timestamp events stay finite and invalid counters cannot poison samples', () => {
  const { at, tracker } = fixture();
  assert.equal(at(0, 0), 0);
  assert.equal(at(0, 10), 0);
  assert.equal(at(1000, 1010), 1000);
  assert.equal(at(1000, 1110), 1100);
  for (const transferred of [undefined, NaN, Infinity, -1]) {
    assert.equal(tracker.update({ transferred }), 0);
  }
  assert.equal(at(2000, 2110), 1050);
  assert.equal(at(1000, 2210), 0);
  assert.equal(at(2000, 3210), 1000);
});

test('long downloads only retain recent samples and their boundary point', () => {
  const { at, tracker } = fixture();
  for (let second = 1; second <= 10000; second++) assert.equal(at(second * 1000, second * 100), 100);
  assert.equal(tracker.samples.length, 4);
});

const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
test('main process replaces upstream lifetime speed before both IPC consumers and replay', () => {
  const { tracker, at } = fixture();
  at(1000, 9000); at(2000, 18000); at(3000, 27000);
  at(4000, 30000); at(5000, 33000);
  const updatePromptState = { latestInfo: { updateChannel: 'Synthetic' } };
  const sent = [];
  let handler;
  const start = main.indexOf("autoUpdater.on('download-progress'");
  const end = main.indexOf("autoUpdater.on('update-downloaded'", start);
  vm.runInNewContext(main.slice(start, end), {
    autoUpdater: { on: (_name, callback) => { handler = callback; } },
    updatePromptState,
    updateDownloadSpeed: { update: progress => at(6000, progress.transferred, progress.total) },
    sendUpdateStatusToPrefs: (status, data) => sent.push({ status, data }),
    sendUpdateDownloadStatus: (status, data) => sent.push({ status, data })
  });
  const original = { percent: 36, transferred: 36000, total: 1000000, bytesPerSecond: 6000 };
  handler(original);
  assert.equal(original.bytesPerSecond, 6000);
  assert.deepEqual(sent.map(item => item.status), ['download-progress', 'progress']);
  for (const item of sent) {
    assert.equal(item.data.bytesPerSecond, 3000);
    assert.equal(item.data.percent, 36);
    assert.equal(item.data.updateChannel, 'Synthetic');
    assert.equal(item.data, updatePromptState.latestProgress);
  }
  assert.equal(tracker.samples.length, 4);
});

test('each verified fallback download resets speed immediately before the download call', async () => {
  const calls = [];
  const start = main.indexOf('async function downloadUpdateWithFallback(token)');
  const end = main.indexOf('function cancelUpdateDownload()', start);
  const context = vm.createContext({
    updatePromptState: { latestInfo: { version: 'synthetic' } },
    updateMetadataCandidatesPromise: Promise.resolve(), updateMetadataCandidates: ['source-a', 'source-b'],
    runUpdateSourceFallback: async (sources, attempt) => {
      await assert.rejects(attempt(sources[0], 0), /synthetic source failed/);
      return attempt(sources[1], 1);
    },
    configureUpdateFeed: () => {},
    autoUpdater: {
      checkForUpdates: async () => ({ isUpdateAvailable: true, updateInfo: { version: 'synthetic' } }),
      downloadUpdate: async () => { calls.push('download'); if (calls.length === 2) throw Error('synthetic source failed'); return 'done'; }
    },
    isSameUpdate: () => true, isStableUpdateVersion: () => true, isUpdateSourceConsistent: () => true,
    process: { platform: 'win32' }, UPDATE_PACKAGE_TYPE: 'exe', UPDATE_CHANNEL: 'stable',
    getUpdateChannel: () => 'Synthetic', withUpdateChannel: info => info, log: { info: () => {} },
    updateDownloadSpeed: { reset: () => calls.push('reset') }
  });
  vm.runInContext(main.slice(start, end), context);
  assert.equal(await context.downloadUpdateWithFallback({ cancelled: false }), 'done');
  assert.deepEqual(calls, ['reset', 'download', 'reset', 'download']);
  assert.equal(context.updateDownloadFallbackActive, false);
});
