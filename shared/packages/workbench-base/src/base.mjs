import { createWorkbenchHost } from './workbench-host.mjs';
import { createPluginRuntime } from './plugin-runtime.mjs';

export const WORKBENCH_API_VERSION = 1;
const commandName = /^[a-z][\w-]*(?:\.[a-z][\w-]*)+$/i;

export function parseCommand(line) {
  if (/[\r\n]/.test(line)) throw Error('每次只能输入一行命令。');
  const input = line.trim();
  const head = /^\/([^\s]+)(?=\s|$)/.exec(input);
  if (!head || !commandName.test(head[1])) throw Error('请输入 /分组.命令，例如 /base.help');
  const args = Object.create(null);
  let tail = input.slice(head[0].length).trim();
  while (tail) {
    const option = /^--([a-z][\w-]*)\s+("(?:[^"\\]|\\.)*"|[^\s"]+)(?=\s|$)/i.exec(tail);
    if (!option || Object.hasOwn(args, option[1])) throw Error('参数格式有误或重复，请使用 --名称 值。');
    args[option[1]] = option[2].startsWith('"') ? JSON.parse(option[2]) : option[2];
    tail = tail.slice(option[0].length).trim();
  }
  return { id: head[1], args };
}

function normalizeSnapshot(saved) {
  if (saved == null) return { version: 1, enabled: {}, data: {} };
  const map = value => value && typeof value === 'object' && !Array.isArray(value);
  if (saved.version !== 1 || !map(saved.enabled) || !map(saved.data)
    || !Object.values(saved.enabled).every(value => typeof value === 'boolean')) {
    throw Error('工作区格式无法读取。请先恢复有效备份。');
  }
  return structuredClone(saved);
}

// Storage is a synchronous adapter. save must commit atomically or throw.
export function createWorkbenchBase({ storage, plugins = [], onError = () => {} }) {
  const host = createWorkbenchHost({ onError });
  const commands = new Map();
  const panels = new Map();
  let snapshot;
  let storageError = null;
  try {
    snapshot = normalizeSnapshot(storage.load());
  } catch (error) {
    storageError = error.message;
    snapshot = normalizeSnapshot(null);
  }
  const runtime = createPluginRuntime(host, {
    enabled: id => Object.hasOwn(snapshot.enabled, id) && snapshot.enabled[id],
    onError,
  });
  let pending = null;
  let undo = null;
  let write = null;
  let startupError = null;

  function save(next, { restore = false } = {}) {
    if (storageError && !restore) throw Error('工作区无法读取，请先恢复有效备份。');
    storage.save(structuredClone(next));
    snapshot = next;
    storageError = null;
  }

  function addCommand(owner, id, spec) {
    const write = typeof spec.prepare === 'function' && typeof spec.commit === 'function';
    if (!commandName.test(id) || commands.has(id) || (write === (typeof spec.run === 'function'))) {
      throw Error(`命令声明无效或重复：${id}`);
    }
    const entry = { ...spec, owner, write };
    commands.set(id, entry);
    return () => commands.delete(id);
  }

  function describe() {
    return [...commands].filter(([, spec]) => available(spec)).map(([id, spec]) => ({
      id, owner: spec.owner, label: spec.label, usage: spec.usage || `/${id}`, write: spec.write,
    }));
  }

  function available(spec) {
    const services = host.inventory().services;
    return Object.entries(spec.requires || {}).every(([id, version]) =>
      services.some(service => service.id === id && service.version === version));
  }

  function call(id, args = {}) {
    if (write) throw Error('一条写入命令正在提交。');
    const spec = commands.get(id);
    if (!spec || !available(spec)) throw Error(`命令不可用：${id}`);
    for (const key of Object.keys(args)) {
      if (!Object.hasOwn(spec.params || {}, key)) throw Error(`未知参数 --${key}`);
    }
    for (const [key, validate] of Object.entries(spec.params || {})) validate(args[key]);
    if (!spec.write) return spec.run(args);
    const draft = spec.prepare(args);
    if (typeof draft?.summary !== 'string' || !draft.summary.trim()) {
      throw Error('写入命令必须生成可核对的预览。');
    }
    const guard = spec.owner === 'base' ? () => {} : runtime.ticket(spec.owner);
    const dependencies = host.inventory().services.filter(service => Object.hasOwn(spec.requires || {}, service.id))
      .map(service => runtime.ticket(service.owner));
    pending = { spec, draft, guard, dependencies, data: snapshot.data };
    return { preview: draft.summary };
  }

  function confirm() {
    if (!pending) throw Error('没有待确认的操作。');
    const { guard, spec, draft, dependencies, data } = pending;
    pending = null;
    guard();
    for (const check of dependencies) check();
    if (data !== snapshot.data) throw Error('资料已改变，请重新预览。');
    const owner = spec.owner;
    const transaction = { owner, data };
    write = transaction;
    let result;
    try {
      result = spec.commit(draft);
      if (result?.then) throw Error('最小基座只支持同步提交。');
    } finally {
      write = null;
    }
    if (transaction.data !== data) {
      save({ ...snapshot, data: transaction.data });
      undo = { owner, guard, before: data, after: transaction.data };
      host.emit('data.changed', owner);
    }
    return result;
  }

  function reconcile() {
    try {
      runtime.reconcile();
      startupError = null;
    } catch (error) {
      startupError = error.message;
    }
  }

  function setEnabled(id, enabled) {
    if (!runtime.list().some(plugin => plugin.id === id)) throw Error(`未注册插件：${id}`);
    save({ ...snapshot, enabled: { ...snapshot.enabled, [id]: enabled } });
    reconcile();
    host.emit('plugins.changed', id);
    return pluginStatus();
  }

  function pluginStatus() {
    return { plugins: runtime.list(), error: storageError || startupError };
  }

  function readService(id, method, args, version = 1) {
    const service = host.use(id, version);
    if (typeof service[method] !== 'function') throw Error(`查询不可用：${id}.${method}`);
    return structuredClone(service[method](structuredClone(args)));
  }

  for (const plugin of plugins) {
    const { id } = plugin;
    if (id === 'base') throw Error('base 为基座保留名称。');
    runtime.register({
      ...plugin,
      owner: id,
      activate(scope) {
        const guard = runtime.ticket(id);
        const read = () => {
          guard();
          const data = write?.owner === id ? write.data : snapshot.data;
          return Object.hasOwn(data, id) ? structuredClone(data[id]) : undefined;
        };
        plugin.activate({
          command(name, spec) {
            guard();
            if (name.startsWith('base.')) throw Error('base.* 为基座保留命令。');
            scope.own(addCommand(id, name, spec));
          },
          provide(name, service, version) {
            guard();
            const methods = Object.assign(Object.create(null), service);
            scope.provide(name, methods, version);
          },
          query(name, method, args, version) {
            guard();
            const provider = host.inventory().services.find(service => service.id === name);
            const allowed = [id, ...(plugin.requires || []), ...(plugin.optional || [])];
            if (provider && !allowed.includes(provider.owner) && !Object.hasOwn(plugin.servicesRequired || {}, name)) {
              throw Error(`插件未声明依赖：${name}`);
            }
            return readService(name, method, args, version);
          },
          panel(panel) {
            guard();
            if (panels.has(id)) throw Error(`重复注册界面：${id}`);
            panels.set(id, structuredClone(panel));
            scope.own(() => panels.delete(id));
          },
          on(event, listener) {
            guard();
            return scope.on(event, listener);
          },
          own(dispose) {
            guard();
            return scope.own(dispose);
          },
          read,
          save(value) {
            guard();
            if (write?.owner !== id) throw Error('只能在已确认的命令中写入自己的资料。');
            if (value === undefined) throw Error('记录必须可保存。');
            write.data = { ...write.data, [id]: structuredClone(value) };
          },
        });
      },
    });
  }

  const checkId = id => {
    if (typeof id !== 'string' || !id) throw Error('请提供 --id 插件编号。');
  };
  const builtins = {
    'base.help': { label: '列出命令', run: describe },
    'base.plugins': { label: '查看插件状态', run: pluginStatus },
    'base.enable': { label: '启用插件', usage: '/base.enable --id 插件编号', params: { id: checkId }, run: ({ id }) => setEnabled(id, true) },
    'base.disable': { label: '停用插件', usage: '/base.disable --id 插件编号', params: { id: checkId }, run: ({ id }) => setEnabled(id, false) },
    'base.confirm': { label: '确认预览', run: confirm },
    'base.cancel': { label: '取消预览', run: () => { pending = null; return '已取消预览。'; } },
    'base.backup': { label: '读取工作区备份', run() {
      if (storageError) throw Error(storageError);
      return structuredClone(snapshot);
    } },
    'base.restore': {
      label: '恢复工作区备份', usage: '/base.restore --json "备份内容"',
      params: { json: value => { if (typeof value !== 'string') throw Error('请提供 --json 备份内容。'); } },
      prepare({ json }) {
        const raw = JSON.parse(json);
        if (!raw) throw Error('备份内容为空。');
        return { saved: normalizeSnapshot(raw), summary: '恢复备份会覆盖本验收工作区的资料和开关。' };
      },
      commit({ saved }) {
        save(saved, { restore: true });
        undo = null;
        reconcile();
        host.emit('workspace.restored');
        return '已恢复工作区。';
      },
    },
    'base.undo': { label: '撤销上次业务写入', run() {
      if (!undo) throw Error('没有可撤销的写入。');
      undo.guard();
      if (undo.after !== snapshot.data) throw Error('资料已改变，无法撤销这次写入。');
      const { owner, before } = undo;
      save({ ...snapshot, data: before });
      undo = null;
      host.emit('data.changed', owner);
      return '已撤销上次写入。';
    } },
  };
  for (const [id, spec] of Object.entries(builtins)) addCommand('base', id, spec);
  reconcile();

  return {
    call,
    execute(line) {
      const { id, args } = parseCommand(line);
      return call(id, args);
    },
    query: readService,
    sources: () => host.inventory().services,
    panels: () => structuredClone([...panels.values()]),
    subscribe: (event, listener) => host.on(event, listener),
    close: () => {
      runtime.dispose();
      commands.clear();
    },
  };
}
