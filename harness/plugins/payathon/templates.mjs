import skillApplication from '../../../apps/demo/workbench/js/app/views/skill-application.js';

export function createTemplateTools(ports) {
  const service = skillApplication.createService(ports);
  const tickets = new WeakMap();
  return {
    prepare(id, values) {
      const input = structuredClone(values);
      const plan = service.prepare(id, input);
      if (plan.existing) return { existing: structuredClone(plan.existing) };
      const ticket = Object.freeze({});
      tickets.set(ticket, { id, input, plan });
      return { ticket, plan: structuredClone(plan) };
    },
    confirm(ticket) {
      const draft = tickets.get(ticket);
      if (!draft) throw Error('这次方案预览已失效。');
      tickets.delete(ticket);
      return service.confirm(draft.id, draft.input, draft.plan);
    },
    discard(ticket) {
      tickets.delete(ticket);
    },
  };
}
