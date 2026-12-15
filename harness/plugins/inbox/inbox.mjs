import inboxFields from '../../../apps/demo/workbench/js/app/settings-events.js';

function optionalText(value) {
  if (value !== undefined && typeof value !== 'string') throw Error('请填写文本参数。');
}

export function createInboxPlugin(sample = []) {
  return {
    id: 'inbox',
    version: '1.0.0',
    hostApiVersion: 1,
    activate(api) {
      const list = () => api.read() ?? structuredClone(sample);
      const get = id => list().find(notice => notice.id === id) ?? null;
      api.provide('inbox', { get }, 1);
      api.command('inbox.list', { label: '查看通知编号和原文', run: list });
      api.command('inbox.show', { label: '阅览收件箱和原通知', run: list });
      api.command('inbox.add', {
        label: '将原文收进收件箱',
        usage: '/inbox.add --text "原文" [--source chat|email|web|voice|photo|note] [--remark "备注"]',
        params: {
          text(value) { if (typeof value !== 'string') throw Error('请填写原文。'); },
          source: optionalText,
          remark: optionalText,
        },
        prepare(input) {
          const fields = inboxFields.prepareNotice(input);
          return { fields, summary: `收录原文\n${fields.text}\n${fields.meta}` };
        },
        commit({ fields }) {
          const notice = { ...fields, id: `ib-${crypto.randomUUID()}` };
          api.save([notice, ...list()]);
          return notice;
        },
      });
    },
  };
}
