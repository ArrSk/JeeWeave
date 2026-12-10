import { createInterface } from 'node:readline';
import { createWorkbenchBase } from '../../harness/base/src/base.mjs';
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
const course = { id: 'english', title: '大学英语' };
const inbox = {
  id: 'inbox', version: '1.0.0', hostApiVersion: 1,
  activate(api) {
    const get = id => notices.find(notice => notice.id === id) ?? null;
    api.provide('inbox', { get }, 1);
    api.command('inbox.list', { label: '查看示例原通知', run: () => structuredClone(notices) });
  },
};
const courses = {
  id: 'courses', version: '1.0.0', hostApiVersion: 1,
  activate(api) {
    const get = id => id === course.id ? course : null;
    api.provide('courses', { get }, 1);
    api.command('courses.list', { label: '查看示例课程', run: () => [course] });
  },
};

let snapshot = {
  version: 1,
  enabled: { inbox: true, courses: true, homework: true, 'payathon-rules': true, focus: true },
  data: {},
};
const base = createWorkbenchBase({
  plugins: [inbox, courses, homework, payathonRules, focusPlugin],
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
