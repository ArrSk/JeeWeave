import protocol from '../../../apps/demo/workbench/js/command-core.js';
import commandModule from '../../../apps/demo/workbench/js/app/commands.js';

// These commands route to a page or change the visible filter.
const viewCommands = new Set(['objects.filter', 'objects.clear', 'community.open', 'community.apply']);

export function createPayathonCommands(ports, isEnabled) {
  const host = protocol.createHost(isEnabled);
  commandModule.install(Object.create(ports, {
    hostCommands: { value: host },
  }));

  const describe = id => {
    const spec = host.describe(id);
    if (!spec) throw Error(`没有这条命令：${id}`);
    return { ...spec, kind: viewCommands.has(id) ? 'view' : spec.kind };
  };
  function requireKind(id, kind) {
    if (describe(id).kind !== kind) throw Error(`命令 ${id} 不能通过 ${kind} 接口调用。`);
  }

  return {
    list: () => host.list().map(entry => describe(entry.id)),
    describe,
    query(id, args) {
      requireKind(id, 'query');
      return host.query(id, args);
    },
    prepare(id, args) {
      requireKind(id, 'write');
      return host.prepare(id, args);
    },
    confirm: host.confirm,
    discard: host.discard,
    invalidate: host.invalidate,
  };
}
