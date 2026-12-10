/* 几微工作台 · 命令协议
   只放不碰 DOM、不碰 store 的协议部分，可被 node --test 直接测。
   浏览器通过 window.JWCommands 读取。

   设计要点（见 docs/history/records/2026-11-26-参赛工作台命令层整改分析.md）：
   - 查询直接返回；写入先 prepare 出一次性票据，confirm 才落盘。
   - 票据绑定命令身份与 owner 代际；功能开关变化后旧票据必须失效。
   - 参数缺项或非法时 prepare 抛具体错误，不返回半成品。
*/
(function (root) {
  'use strict';

  var PARAM_TYPES = ['string', 'date', 'time', 'id', 'enum', 'boolean', 'number'];
  var SHORT_OPTIONS = { id: 'i', title: 't', text: 't', name: 'n', date: 'd', due: 'u', start: 's', end: 'e',
    object: 'o', objects: 'o', kind: 'k', body: 'b', place: 'p', remark: 'r', amount: 'a', category: 'c',
    time: 'm', contact: 'c', methods: 'm', source: 's', homework: 'h', done: 'f', on: 'x', from: 'v', until: 'w', remind: 'y' };

  function fail(message) { throw new Error(message); }

  // 只校验形状，不猜业务语义；业务校验交给各命令自己的 prepare。
  function checkParams(spec, args, partial) {
    var params = spec.params || [];
    var given = Object.keys(args || {});
    var known = Object.create(null);
    params.forEach(function (param) { known[param.name] = param; });
    var normalized = Object.create(null);

    given.forEach(function (key) {
      var param = key.charAt(0) === '-' ? params.find(function (p) { return p.short === key.slice(1); }) : known[key];
      if (!param) fail('未知选项 ' + (key.charAt(0) === '-' ? key : '--' + key) + '，可用：' + (params.map(function (p) { return '--' + p.name + (p.short ? '/-' + p.short : ''); }).join(' ') || '无'));
      if (Object.prototype.hasOwnProperty.call(normalized, param.name)) fail('选项 --' + param.name + ' 重复了。');
      normalized[param.name] = args[key];
    });

    var result = Object.create(null);
    params.forEach(function (param) {
      var has = Object.prototype.hasOwnProperty.call(normalized, param.name);
      if (!has) {
        if (partial) return;
        if (param.required) fail('缺少 --' + param.name + (param.label ? '（' + param.label + '）' : ''));
        if (Object.prototype.hasOwnProperty.call(param, 'fallback')) result[param.name] = param.fallback;
        return;
      }
      var value = normalized[param.name];
      if (value === null || value === undefined || value === '') {
        if (param.required) fail('--' + param.name + ' 不能为空');
        result[param.name] = '';
        return;
      }
      result[param.name] = coerce(param, value);
    });
    return result;
  }

  function coerce(param, value) {
    var type = param.type || 'string';
    if (PARAM_TYPES.indexOf(type) < 0) fail('命令参数类型无效：' + type);
    if (value === true && type !== 'boolean') fail('请检查选项写法：--' + param.name + ' 需要一个值。');
    if (type === 'string' || type === 'id') {
      if (typeof value !== 'string') fail('--' + param.name + ' 需要文本');
      return value;
    }
    if (type === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) fail('--' + param.name + ' 请写成 YYYY-MM-DD');
      // Date.parse 会把 2026-02-30 顺延成 3 月；用回写比对把这类日期挡掉。
      if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== String(value)) fail('--' + param.name + ' 不是有效日期');
      return String(value);
    }
    if (type === 'time') {
      if (!/^\d{1,2}:\d{2}$/.test(String(value))) fail('--' + param.name + ' 请写成 HH:MM');
      var parts = String(value).split(':');
      var h = Number(parts[0]), m = Number(parts[1]);
      if (h > 23 || m > 59) fail('--' + param.name + ' 时间超出范围');
      return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    }
    if (type === 'enum') {
      var allowed = param.values || [];
      if (allowed.indexOf(String(value)) < 0) fail('--' + param.name + ' 只能是：' + allowed.join(' / '));
      return String(value);
    }
    if (type === 'boolean') {
      if (value === true || value === 'true') return true;
      if (value === false || value === 'false') return false;
      fail('--' + param.name + ' 需要 true 或 false');
    }
    if (type === 'number') {
      var number = Number(value);
      if (!Number.isFinite(number)) fail('--' + param.name + ' 需要数字');
      return number;
    }
    return String(value);
  }

  function createHost(isEnabled) {
    var registry = new Map();
    var tickets = new WeakMap();
    var generations = new Map();
    var enabled = typeof isEnabled === 'function' ? isEnabled : function () { return true; };

    function generationOf(owner) { return generations.get(owner) || 0; }

    function register(id, spec) {
      if (typeof id !== 'string' || !/^[a-z][a-z0-9]*(\.[a-zA-Z][a-zA-Z0-9]*)+$/.test(id)) fail('命令名无效：' + id);
      if (registry.has(id)) fail('命令已注册：' + id);
      if (!spec || !spec.owner) fail('命令需要声明 owner：' + id);
      if (spec.prepare && !spec.commit) fail('有 prepare 就必须有 commit：' + id);
      if (!spec.prepare && !spec.query) fail('命令至少要能做 prepare 或 query：' + id);
      var assigned = new Set();
      var reserved = new Set((spec.params || []).map(function (param) { return param.short; }).filter(Boolean));
      var params = (spec.params || []).map(function (param) {
        var short = param.short || SHORT_OPTIONS[param.name];
        if (!param.short && (!short || assigned.has(short) || reserved.has(short))) {
          short = Array.from('abcdefghijklmnopqrstuvwxyz').find(function (letter) { return !assigned.has(letter) && !reserved.has(letter); });
        }
        if (!/^[a-z]$/.test(short || '') || assigned.has(short)) fail('无效或重复的短选项：' + id + ' --' + param.name);
        assigned.add(short);
        return Object.assign({}, param, { short: short });
      });
      var entry = {
        id: id, owner: spec.owner, label: spec.label || id,
        kind: spec.query && !spec.prepare ? 'query' : 'write',
        risk: spec.risk || 'normal',
        params: params, hidden: !!spec.hidden,
        prepare: spec.prepare || null,
        commit: spec.commit || null,
        query: spec.query || null
      };
      registry.set(id, entry);
      return function () { if (registry.get(id) === entry) registry.delete(id); };
    }

    function resolve(id) {
      var entry = registry.get(id);
      if (!entry) fail('没有这条命令：' + id);
      if (!enabled(entry.owner)) fail('「' + entry.owner + '」功能已关闭，这条命令当前不可用。');
      return entry;
    }

    function describe(id) {
      var entry = registry.get(id);
      if (!entry) return null;
      return {
        id: entry.id, label: entry.label, owner: entry.owner, kind: entry.kind,
        risk: entry.risk, available: enabled(entry.owner),
        params: entry.params.map(function (param) {
          return { name: param.name, short: param.short, type: param.type || 'string', required: !!param.required, label: param.label || '', values: param.values || null };
        })
      };
    }

    function list() {
      return Array.from(registry.values()).filter(function (entry) { return !entry.hidden; }).map(function (entry) { return describe(entry.id); }).sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
    }

    function prepare(id, args) {
      var entry = resolve(id);
      if (!entry.prepare) fail('「' + entry.label + '」是查询命令，不需要确认。');
      var params = checkParams(entry, args || {});
      var draft = entry.prepare(params);
      if (!draft || typeof draft !== 'object') fail('命令没有生成可确认的草稿：' + id);
      var ticket = Object.freeze({});
      tickets.set(ticket, { id: id, entry: entry, draft: draft, owner: entry.owner, generation: generationOf(entry.owner) });
      return { ticket: ticket, summary: draft.summary || entry.label, preview: draft.preview || null };
    }

    function confirm(ticket) {
      var record = tickets.get(ticket);
      if (!record) fail('这次预览已失效，请重新执行命令。');
      tickets.delete(ticket);
      var entry = resolve(record.id);
      if (entry !== record.entry) fail('命令已被替换，请重新预览。');
      if (generationOf(record.owner) !== record.generation) fail('功能状态已改变，请重新预览。');
      return entry.commit(record.draft);
    }

    function query(id, args) {
      var entry = resolve(id);
      if (!entry.query) fail('「' + entry.label + '」需要预览和确认。');
      return entry.query(checkParams(entry, args || {}));
    }

    function discard(ticket) { tickets.delete(ticket); }

    function parameters(id, args) { return checkParams(resolve(id), args, true); }

    function invalidate(owner) { generations.set(owner, generationOf(owner) + 1); }

    return { register: register, describe: describe, list: list, parameters: parameters, prepare: prepare, confirm: confirm, query: query, discard: discard, invalidate: invalidate };
  }

  /* ---------- 文本 <-> 参数 ---------- */
  // /items.create --title "英语作文" --due 2026-11-29
  function parse(text) {
    var input = String(text == null ? '' : text).trim();
    if (input.charAt(0) === '/') input = input.slice(1);
    var head = input.match(/^([a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)+)/);
    if (!head) fail('命令要以字母开头，例如 /items.create');
    var id = head[1];
    var args = Object.create(null);
    var tail = input.slice(head[0].length).trim();
    while (tail) {
      var option = tail.match(/^(--[a-zA-Z][a-zA-Z0-9]*|-[a-z])(?=\s|$)/);
      if (!option) fail('请检查选项写法：--名称 或 -字母，含空格的参数值用双引号。');
      var key = option[1].startsWith('--') ? option[1].slice(2) : option[1];
      if (Object.prototype.hasOwnProperty.call(args, key)) fail('选项 ' + option[1] + ' 重复了。');
      tail = tail.slice(option[0].length).trim();
      if (!tail || /^--?[a-z]/i.test(tail)) {
        args[key] = true;
        continue;
      }
      var token = tail.match(/^("(?:[^"\\]|\\.)*"|[^\s"]+)(?=\s|$)/);
      if (!token) fail('请检查选项写法：含空格的参数值用双引号。');
      var raw = token[1];
      try {
        args[key] = raw.charAt(0) === '"' ? JSON.parse(raw) : raw;
      } catch (error) {
        fail('双引号里的内容无法读取：' + option[1]);
      }
      tail = tail.slice(token[0].length).trim();
    }
    return { id: id, args: args };
  }

  function format(id, args) {
    var keys = Object.keys(args || {}).filter(function (key) {
      var value = args[key];
      return value !== undefined && value !== null;
    });
    return '/' + id + keys.map(function (key) {
      return ' ' + (key.startsWith('-') ? key : '--' + key) + (args[key] === true ? '' : ' ' + JSON.stringify(String(args[key])));
    }).join('');
  }

  var api = { createHost: createHost, parse: parse, format: format, checkParams: checkParams };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JWCommands = api;
})(typeof window !== 'undefined' ? window : globalThis);
