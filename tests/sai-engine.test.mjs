'use strict';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const core = html.match(/\/\* SAI_ENGINE_CORE_START \*\/([\s\S]*?)\/\* SAI_ENGINE_CORE_END \*\//);
const backup = html.match(/\/\* BACKUP_VALIDATION_START \*\/([\s\S]*?)\/\* BACKUP_VALIDATION_END \*\//);
assert.ok(core, 'SAI core test seam exists');
assert.ok(backup, 'backup validation test seam exists');
function sandbox(extra = {}) {
  let id = 0;
  const context = {
    S: { sai: { version: 1, preferences: { dailyLimit: 3 }, plans: [], generatedTasks: [], history: [] } },
    sections: Array.from({ length: 14 }, (_, i) => ['section' + i]), schemas: {},
    fresh: () => ({ version: 1, records: {}, settings: { title: 'Becoming Her', order: Array.from({ length: 14 }, (_, i) => 'section' + i), hidden: [] }, sai: { version: 1, preferences: { dailyLimit: 3 }, plans: [], generatedTasks: [], history: [] } }),
    num: value => Number(value) || 0, uid: () => 'test-' + (++id), today: () => '2026-12-24',
    shift: (date, days) => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); },
    daysBetween: (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000),
    save() {}, render() {}, openModal() {}, btn() { return ''; }, esc: value => String(value ?? ''), navBtn() { return ''; }, icon() { return ''; },
    ...extra
  };
  vm.createContext(context);
  vm.runInContext(core[1] + '\n' + backup[1] + '\nglobalThis.api = {saiEnsure,saiGenerate,saiWeekly,saiUseEasy,saiHistoryRecent,saiMark,validBackup,restoreBackup};', context);
  return context;
}
function plan(id, name, minutes, stepMinutes = 10) {
  return { id, name, minutes, active: true, cursor: 0, steps: [
    { title: name + ' خطوة أولى', easy: 'خطوة سهلة', minutes: stepMinutes },
    { title: name + ' خطوة ثانية', easy: 'بديل سهل', minutes: stepMinutes }
  ] };
}
test('generates every fitting daily task without a fixed count cap and rotates between goals', () => {
  const c = sandbox(); c.S.sai.plans = [plan('a', 'A', 60), plan('b', 'B', 60)];
  assert.equal(c.api.saiGenerate('2026-12-24'), true);
  assert.equal(c.S.sai.generatedTasks.length, 4);
  assert.deepEqual(Array.from(c.S.sai.generatedTasks, x => x.planId), ['a', 'b', 'a', 'b']);
});
test('generates all distinct steps that fit a goal budget', () => {
  const c = sandbox();
  c.S.sai.plans = [{ id: 'many', name: 'Many', minutes: 60, active: true, cursor: 0, steps: Array.from({length: 6}, (_, i) => ({title: 'Step '+i, easy: 'Easy '+i, minutes: 10})) }];
  c.api.saiGenerate('2026-12-24');
  assert.equal(c.S.sai.generatedTasks.length, 6);
});
test('respects each goal daily time budget', () => {
  const c = sandbox(); c.S.sai.plans = [plan('a', 'A', 15, 10), plan('b', 'B', 20, 15)];
  c.api.saiGenerate('2026-12-24'); const used = {};
  for (const task of c.S.sai.generatedTasks) used[task.planId] = (used[task.planId] || 0) + task.minutes;
  assert.ok((used.a || 0) <= 15); assert.ok((used.b || 0) <= 20);
});
test('does not duplicate a date when generation runs twice', () => {
  const c = sandbox(); c.S.sai.plans = [plan('a', 'A', 60)];
  c.api.saiGenerate('2026-12-24'); const before = c.S.sai.generatedTasks.length;
  assert.equal(c.api.saiGenerate('2026-12-24'), false); assert.equal(c.S.sai.generatedTasks.length, before);
});
test('empty or paused plans do not crash or generate tasks', () => {
  const c = sandbox(); assert.equal(c.api.saiGenerate('2026-12-24'), false);
  c.S.sai.plans = [{ ...plan('a', 'A', 60), active: false }];
  assert.equal(c.api.saiGenerate('2026-12-24'), false); assert.equal(c.S.sai.generatedTasks.length, 0);
});
test('weekly task appears on its chosen day and remains through Sunday', () => {
  const c = sandbox(); c.S.sai.plans = [{ id: 'w', name: 'Weekly', weekly: { title: 'Weekly task', day: 3 } }];
  assert.equal(c.api.saiWeekly('2026-12-23').length, 0);
  assert.equal(c.api.saiWeekly('2026-12-24').length, 1);
  assert.equal(c.api.saiWeekly('2026-12-27').length, 1);
});
test('weekly completion uses the latest event, including undo', () => {
  const c = sandbox(); c.S.sai.plans = [{ id: 'w', name: 'Weekly', weekly: { title: 'Weekly task', day: 0 } }];
  const id = 'weekly:w:2026-12-21'; c.S.sai.history = [{ id, date: '2026-12-24', status: 'done' }];
  assert.equal(c.api.saiWeekly('2026-12-24')[0].status, 'done');
  c.S.sai.history.push({ id, date: '2026-12-24', status: 'planned' });
  assert.equal(c.api.saiWeekly('2026-12-24')[0].status, 'planned');
});
test('easy version is capped at five minutes', () => {
  const c = sandbox(); c.S.sai.generatedTasks = [{ id: 't', title: 'Original task', easy: 'Easy task', minutes: 20, usedEasy: false }];
  assert.equal(c.api.saiUseEasy('t'), true); assert.equal(c.S.sai.generatedTasks[0].title, 'Easy task');
  assert.equal(c.S.sai.generatedTasks[0].minutes, 5); assert.equal(c.S.sai.generatedTasks[0].usedEasy, true);
});
test('history is limited to the last 14 days and ordered newest first', () => {
  const c = sandbox();
  c.S.sai.history = [
    { id: 'old', date: '2026-12-01', status: 'done' },
    { id: 'newer', date: '2026-12-20', status: 'done' },
    { id: 'latest', date: '2026-12-24', status: 'done' }
  ];
  assert.deepEqual(Array.from(c.api.saiHistoryRecent('2026-12-24'), x => x.id), ['latest', 'newer']);
});
test('old backups validate and restore with an empty SAI section', () => {
  const c = sandbox(); const oldBackup = { version: 1, records: {}, settings: { order: Array.from({ length: 14 }, (_, i) => 'section' + i), hidden: [] } };
  assert.equal(c.api.validBackup(oldBackup), true); assert.equal(c.api.restoreBackup(oldBackup).sai.version, 1);
  assert.equal(c.api.restoreBackup(oldBackup).sai.plans.length, 0);
});
test('new backups preserve SAI data during restore', () => {
  const c = sandbox(); const newer = { version: 1, records: {}, settings: { order: Array.from({ length: 14 }, (_, i) => 'section' + i), hidden: [] }, sai: { version: 1, preferences: { dailyLimit: 2 }, plans: [{ id: 'a' }], generatedTasks: [], history: [] } };
  assert.equal(c.api.validBackup(newer), true); assert.equal(c.api.restoreBackup(newer).sai.preferences.dailyLimit, 2);
  assert.equal(c.api.restoreBackup(newer).sai.plans[0].id, 'a');
});
test('invalid backup section order is rejected', () => {
  const c = sandbox(); const bad = { version: 1, records: {}, settings: { order: ['home'], hidden: [] } };
  assert.equal(c.api.validBackup(bad), false);
});
