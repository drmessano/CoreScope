'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert');

const sandbox = { window: {}, registerPage: () => {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../public/timesync.js'), 'utf8'), sandbox);
const T = sandbox.window.TimeSync;
// Arrays made inside the vm have another realm's prototype.
const plain = v => JSON.parse(JSON.stringify(v));

const now = Date.parse('2026-12-26T00:00:00Z');
const rows = T.buildRows([
  { public_key: 'AA11', name: 'Source', role: 'room', time_stratum: 1, time_advert_at: '2026-12-25T23:30:00Z' },
  { public_key: 'bb22', name: 'Relay', role: 'repeater', time_stratum: 2, time_advert_at: '2026-12-20T00:00:00Z' },
  { public_key: 'cc33', name: 'Plain', role: 'repeater' },
], [{ pubkey: 'aa11', recentMedianSkewSec: -3, lastSkewSec: -9, driftPerDaySec: 1, sampleCount: 4 }]);

assert.deepStrictEqual(plain(rows.map(r => r.name)), ['Source', 'Relay']);
assert.strictEqual(rows[0].offset, -3);
assert.strictEqual(rows[1].offset, null);

const names = f => plain(T.filterRows(rows, f, now).map(r => r.name));
assert.deepStrictEqual(names({ type: 'source' }), ['Source']);
assert.deepStrictEqual(names({ type: 'relay' }), ['Relay']);
assert.deepStrictEqual(names({ stratum: '2' }), ['Relay']);
assert.deepStrictEqual(names({ role: 'room' }), ['Source']);
assert.deepStrictEqual(names({ q: 'BB2' }), ['Relay']);
assert.deepStrictEqual(names({ age: '24' }), ['Source']);

assert.deepStrictEqual(plain(T.sortRows(rows, 'offset', -1).map(r => r.name)), ['Source', 'Relay']);
assert.deepStrictEqual(plain(T.sortRows(rows, 'stratum', -1).map(r => r.name)), ['Relay', 'Source']);

assert.strictEqual(T.formatOffset(null), '—');
assert.strictEqual(T.formatOffset(-3), '−3 s');
assert.strictEqual(T.formatOffset(600), '+10 min');
assert.deepStrictEqual(plain(T.summarize(rows, now)), { sources: 1, relays: 1, recent: 1, maxStratum: 2, medianOffset: 3 });

console.log('PASS: time sync page');
