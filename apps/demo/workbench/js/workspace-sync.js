(function (root) {
  'use strict';
  const fields = ['blocks', 'standalone', 'extraItems', 'inbox', 'courses', 'exams', 'unplacedCourses',
    'objects', 'stages', 'archived', 'alarms', 'taskTemplates', 'skillApplications', 'tools', 'courseConfig', 'features', 'installs'];
  const nested = new Set(['standalone', 'objects', 'stages', 'tools', 'courseConfig', 'features', 'installs']);
  const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const own = (value, key) => value && Object.hasOwn(value, key) ? value[key] : undefined;
  const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor']);
  function safe(value, depth = 0) {
    if (!value || typeof value !== 'object') return true;
    if (depth > 48) return false;
    return Object.keys(value).every(key => !unsafeKeys.has(key) && safe(value[key], depth + 1));
  }
  const project = state => Object.fromEntries(fields.filter(key => Object.hasOwn(state, key)).map(key => [key, state[key]]));
  const valid = data => object(data) && Object.keys(data).every(key => fields.includes(key)) &&
    Array.isArray(data.blocks) && Array.isArray(data.inbox) && object(data.standalone) && safe(data) &&
    fields.every(key => !Object.hasOwn(data, key) || (nested.has(key)
      ? (object(data[key]) || key === 'features' && data[key] === null) : Array.isArray(data[key])));
  function equal(a, b) {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, i) => equal(value, b[i]));
    return object(a) && object(b) && Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
  }
  const recordList = value => Array.isArray(value) &&
    value.every(record => object(record) && typeof record.id === 'string' && record.id) &&
    new Set(value.map(record => record.id)).size === value.length;
  function merge(base, local, remote, choices = {}) {
    const conflicts = [];
    function select(path, previous, here, there) {
      if (equal(here, there) || equal(there, previous)) return here;
      if (equal(here, previous)) return there;
      const id = JSON.stringify(path);
      if (own(choices, id) === 'remote') return there;
      if (own(choices, id) === 'local') return here;
      conflicts.push({ id, path, title: here?.title || here?.name || there?.title || there?.name || '', here, there });
      return here;
    }
    function group(path, previous, here, there) {
      if (equal(here, there) || equal(there, previous)) return here;
      if (equal(here, previous)) return there;
      if ([previous, here, there].every(value => value === undefined || recordList(value)) &&
          (Array.isArray(here) || Array.isArray(there))) {
        const byId = data => Object.fromEntries((data || []).map(record => [record.id, record]));
        const [old, left, right] = [previous, here, there].map(byId);
        return [...new Set([...Object.keys(left), ...Object.keys(right)])]
          .map(id => select(path.concat(id), own(old, id), own(left, id), own(right, id)))
          .filter(value => value !== undefined);
      }
      return select(path, previous, here, there);
    }
    const data = Object.fromEntries(fields.flatMap(key => {
      const [previous, here, there] = [base, local, remote].map(value => own(value, key));
      if (here === undefined && there === undefined) return [];
      let value;
      if (nested.has(key) && [previous, here, there].every(entry => entry === undefined || object(entry))) {
        value = Object.fromEntries([...new Set([...Object.keys(here || {}), ...Object.keys(there || {})])].flatMap(child => {
          const result = group([key, child], own(previous, child), own(here, child), own(there, child));
          return result === undefined ? [] : [[child, result]];
        }));
      } else value = group([key], previous, here, there);
      return value === undefined ? [] : [[key, value]];
    }));
    return { data, conflicts };
  }
  const api = { fields, project, valid, safe, equal, merge };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JWWorkspaceSync = api;
})(typeof window === 'undefined' ? null : window);
