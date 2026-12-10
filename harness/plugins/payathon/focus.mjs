import focus from '../../../apps/demo/workbench/js/plugins/focus.js';

export const focusPlugin = {
  id: 'focus',
  version: '1.0.0',
  hostApiVersion: 1,
  activate(api) {
    const timer = focus.createTimer();
    api.own(timer.close);
    api.provide('focus', { status: timer.status }, 1);
    api.command('focus.status', { label: '查看专注计时状态', run: timer.status });
    for (const [action, label] of [['start', '开始专注'], ['pause', '暂停专注'], ['reset', '重置专注']]) {
      api.command(`focus.${action}`, {
        label,
        prepare: () => ({ summary: label }),
        commit() {
          timer[action]();
          return timer.status();
        },
      });
    }
  },
};
