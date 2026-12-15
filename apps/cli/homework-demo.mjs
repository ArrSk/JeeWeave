import { createInterface } from 'node:readline';
import { createWorkbenchBase } from '../../harness/base/src/base.mjs';
import { createCoursePlugin } from '../../harness/plugins/courses/courses.mjs';
import core from '../demo/workbench/js/core.js';
import { homework } from '../../harness/plugins/homework/homework.mjs';
import { payathonRules } from '../../harness/plugins/payathon/rules.mjs';
import { focusPlugin } from '../../harness/plugins/payathon/focus.mjs';

const notices = [{
  id: 'homework-demo-original',
  text: '示例通知：大学英语写作提纲周五（11 月 13 日）交。',
}, {
  id: 'homework-demo-reschedule',
  text: '示例改期：写作提纲改到周日（11 月 15 日）交。',
}];
const timetable = {
  startDate: '2026-09-07',
  totalWeeks: 16,
  schedule: core.PERIODS.map(({ n, start, end }) => ({
    index: n, start: core.fmtTime(start), end: core.fmtTime(end),
  })),
  courses: [{
    id: 'english', title: '大学英语', teacher: '周老师', location: '教二311',
    weekday: 2, periodStart: 3, periodEnd: 4, weeks: Array.from({ length: 16 }, (_, i) => i + 1),
  }],
};
const inbox = {
  id: 'inbox', version: '1.0.0', hostApiVersion: 1,
  activate(api) {
    const get = id => notices.find(notice => notice.id === id) ?? null;
    api.provide('inbox', { get }, 1);
    api.command('inbox.list', { label: '查看示例原通知', run: () => structuredClone(notices) });
  },
};
let snapshot = {
  version: 1,
  enabled: { inbox: true, courses: true, homework: true, 'payathon-rules': true, focus: true },
  data: { courses: timetable },
};
const base = createWorkbenchBase({
  plugins: [inbox, createCoursePlugin(timetable), homework, payathonRules, focusPlugin],
  storage: {
    load: () => snapshot,
    save: next => { snapshot = next; },
  },
});
const { stdin, stdout } = process;
const interactive = stdin.isTTY && stdout.isTTY;
const input = createInterface({ input: stdin, output: stdout, terminal: Boolean(interactive), crlfDelay: Infinity });
try {
  if (interactive) {
    console.log('几微 Harness 本地示例。输入 /base.help 查看命令，Ctrl+C 结束。');
    input.prompt();
  }
  for await (const line of input) {
    if (line.trim()) {
      try {
        const result = base.execute(line);
        if (interactive && line.trim() === '/base.help') {
          for (const { label, usage } of result) console.log(`${usage}  ${label}`);
        } else if (interactive && typeof result?.preview === 'string') {
          console.log(result.preview);
        } else {
          console.log(JSON.stringify(result));
        }
      } catch (error) {
        console.error(error.message);
        if (!interactive) process.exitCode = 1;
      }
    }
    if (interactive) input.prompt();
  }
} finally {
  input.close();
  base.close();
}
