import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorkbenchBase, parseCommand } from './src/base.mjs';
import { courses, objects } from './acceptance/example.mjs';

function fixture(plugins = [courses, objects]) {
  let value;
  const storage = { load: () => value, save: saved => { value = saved; } };
  return { storage, base: createWorkbenchBase({ storage, plugins }) };
}

test('empty workspace retains the base command line and typed calls share argument checks', () => {
  const { base } = fixture();
  assert.ok(base.execute('/base.help').every(command => command.owner === 'base'));
  assert.equal(base.panels().length, 0);
  assert.equal(parseCommand('/courses.add --title "大学 英语"').args.title, '大学 英语');
  assert.throws(() => parseCommand('/base.help\n/base.plugins'), /一行/);
  assert.throws(() => parseCommand('/base.enable --id a --id b'), /重复/);
  assert.throws(() => base.call('base.enable', { unexpected: 'a' }), /未知参数/);
});

test('form and command line share preview, commit, events and undo', () => {
  const { base } = fixture();
  base.execute('/base.enable --id courses');
  let notifications = 0;
  base.subscribe('data.changed', () => {
    notifications++;
    base.query('courses', 'list');
  });
  base.call('courses.add', { title: '英语' });
  assert.deepEqual(base.execute('/courses.list'), []);
  base.execute('/base.cancel');
  assert.equal(notifications, 0);
  base.execute('/courses.add --title "英语"');
  const record = base.call('base.confirm');
  assert.deepEqual(base.query('courses', 'get', record.id), record);
  assert.equal(notifications, 1);
  assert.throws(() => base.execute('/base.confirm'), /没有待确认/);
  base.execute('/base.undo');
  assert.deepEqual(base.execute('/courses.list'), []);
  assert.equal(notifications, 2);
});

test('disabled providers withdraw actions, reject stale dependency previews and retain original references', () => {
  const { base, storage } = fixture();
  base.execute('/base.enable --id courses');
  base.execute('/base.enable --id objects');
  base.execute('/courses.add --title "英语"');
  const { id } = base.execute('/base.confirm');
  base.call('objects.link', { id });
  base.execute('/base.disable --id courses');
  assert.throws(() => base.query('courses', 'list'), /服务不可用/);
  assert.equal(base.panels().some(panel => panel.id === 'courses'), false);
  assert.equal(base.execute('/base.help').some(command => command.id === 'objects.link'), false);
  base.execute('/base.enable --id courses');
  assert.throws(() => base.execute('/base.confirm'), /重新载入/);
  base.call('objects.link', { id });
  base.execute('/base.confirm');
  base.execute('/base.disable --id courses');
  base.close();
  const reopened = createWorkbenchBase({ storage, plugins: [courses, objects] });
  assert.deepEqual(reopened.query('objects', 'links'), [id]);
  reopened.execute('/base.enable --id courses');
  assert.equal(reopened.query('courses', 'get', id).id, id);
});

test('activation errors leave base management operational and partial registrations are released', () => {
  let cleaned = 0;
  const broken = {
    id: 'broken', version: '1.0.0', hostApiVersion: 1,
    activate(api) {
      api.own(() => { cleaned++; });
      api.provide('broken', { list() { return []; } });
      throw Error('模拟启动失败');
    },
  };
  const { base } = fixture([broken]);
  assert.match(base.execute('/base.enable --id broken').error, /模拟启动失败/);
  assert.equal(cleaned, 1);
  assert.equal(base.sources().length, 0);
  assert.equal(base.execute('/base.disable --id broken').error, null);
});

test('failed writes preserve records and do not send commit events', () => {
  const { base, storage } = fixture();
  base.execute('/base.enable --id courses');
  storage.save = () => { throw Error('模拟保存失败'); };
  let notified = false;
  base.subscribe('data.changed', () => { notified = true; });
  base.execute('/courses.add --title "英语"');
  assert.throws(() => base.execute('/base.confirm'), /模拟保存失败/);
  assert.deepEqual(base.query('courses', 'list'), []);
  assert.equal(notified, false);
});

test('a damaged snapshot keeps command recovery available and requires confirmed restore', () => {
  let saved = { version: 2, data: {} };
  const base = createWorkbenchBase({ storage: { load: () => saved, save: value => { saved = value; } } });
  assert.match(base.execute('/base.plugins').error, /备份/);
  assert.throws(() => base.execute('/base.backup'), /备份/);
  const backup = { version: 1, enabled: {}, data: {} };
  base.call('base.restore', { json: JSON.stringify(backup) });
  assert.equal(saved.version, 2);
  base.execute('/base.confirm');
  assert.deepEqual(base.execute('/base.backup'), backup);
});
