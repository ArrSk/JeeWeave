import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkbenchBase, parseCommand } from '../../harness/base/src/base.mjs';
import { createCoursePlugin } from '../../harness/plugins/courses/courses.mjs';
import { createInboxPlugin } from '../../harness/plugins/inbox/inbox.mjs';
import { createExpensePlugin } from '../../harness/plugins/expenses/expenses.mjs';
import core from '../demo/workbench/js/core.js';
import { homework } from '../../harness/plugins/homework/homework.mjs';
import { mondayOf, today } from '../../shared/packages/core/src/semester-calendar.mjs';
import { createTerminalRenderer } from './presentation.mjs';
import { createWorkspaceStorage } from './workspace-storage.mjs';
import { demoFixtures } from './demo-fixtures.mjs';

const { stdin, stdout } = process;
const interactive = stdin.isTTY && stdout.isTTY;
const options = process.argv.slice(2);
const [flag, location] = options;
if (options.length && !((flag === '--demo' && options.length === 1)
  || (flag === '--workspace' && options.length === 2 && location && !location.startsWith('--')))) {
  console.error('用法：node apps/cli/homework-demo.mjs [--demo | --workspace 文件]');
  process.exit(2);
}
const workspaceFile = flag === '--workspace' ? resolve(location)
  : interactive && flag !== '--demo' ? fileURLToPath(new URL('./data.local/workspace.json', import.meta.url))
    : null;
const demo = workspaceFile === null;
const showExamples = flag === '--demo';

const notices = [{
  id: 'homework-demo-original',
  text: '示例通知：大学英语写作提纲周五（11 月 13 日）交。',
}, {
  id: 'homework-demo-reschedule',
  text: '示例改期：写作提纲改到周日（11 月 15 日）交。',
}];
const timetable = {
  startDate: demo ? '2026-09-07' : mondayOf(today()),
  totalWeeks: 16,
  schedule: core.PERIODS.map(({ n, start, end }) => ({
    index: n, start: core.fmtTime(start), end: core.fmtTime(end),
  })),
  courses: demo ? [{
    id: 'english', title: '大学英语', teacher: '周老师', location: '教二311',
    weekday: 2, periodStart: 3, periodEnd: 4, weeks: Array.from({ length: 16 }, (_, i) => i + 1),
  }, {
    id: 'mechanics', title: '材料力学', teacher: '王老师', location: '实验楼 A302',
    weekday: 1, periodStart: 1, periodEnd: 2, weeks: [10, 12, 14, 16],
  }, ...(showExamples ? demoFixtures.courses : [])] : [],
  ...(showExamples ? { adjustments: demoFixtures.adjustments } : {}),
};
const sampleCosts = [
  { id: 'sample-lunch', title: '食堂午餐', date: '2026-11-09', category: '餐饮', amount: -24 },
  { id: 'sample-bus', title: '公交', date: '2026-11-10', category: '交通', amount: -8 },
  { id: 'sample-books', title: '习题册', date: '2026-11-11', category: '学习', amount: -36 },
  { id: 'sample-old-books', title: '练习本', date: '2026-10-15', category: '学习', amount: -20 },
];
let snapshot = {
  version: 1,
  enabled: { inbox: true, courses: true, homework: true, 'payathon-rules': true },
  data: { courses: timetable, ...(showExamples ? { homework: demoFixtures.homework } : {}) },
};
const base = createWorkbenchBase({
  plugins: [
    createInboxPlugin(demo ? [...notices, ...(showExamples ? demoFixtures.notices : [])] : []),
    createCoursePlugin(timetable),
    homework,
    createExpensePlugin(demo ? {
      costs: [...sampleCosts, ...(showExamples ? demoFixtures.costs : [])], budget: 600, referenceDate: '2026-11-12',
    } : {}),
  ],
  storage: workspaceFile ? createWorkspaceStorage(workspaceFile, snapshot) : {
    load: () => snapshot,
    save: next => { snapshot = next; },
  },
});
const render = createTerminalRenderer(Boolean(interactive && process.env.NO_COLOR === undefined && process.env.TERM !== 'dumb'));
const input = createInterface({ input: stdin, output: stdout, terminal: Boolean(interactive), crlfDelay: Infinity });
const compatibilityCommands = new Set(['inbox.list', 'homework.list', 'courses.on', 'homework.reschedule-from-notice']);
let hasPreview = false;

function callCommand(id, args) {
  if (id === 'homework.reschedule' && Object.hasOwn(args, 'notice')) {
    // The linked write keeps its inbox dependency and preview guard.
    return base.call('homework.reschedule-from-notice', args);
  }
  const result = base.call(id, args);
  if (id !== 'base.help') return result;
  return result.filter(command => !compatibilityCommands.has(command.id)).map(command =>
    command.id === 'homework.reschedule'
      ? { ...command, usage: '/homework.reschedule --id 作业编号 --due YYYY-MM-DD [--time HH:MM] [--notice 改期通知编号]' }
      : command);
}

try {
  if (interactive) {
    console.log(demo ? '几微 Harness 示例 · 退出后清空。' : `几微 Harness 本地工作区 · ${workspaceFile}`);
    console.log('输入 /base.help 查看命令，Ctrl+C 结束。');
    input.prompt();
  }
  for await (const line of input) {
    if (line.trim()) {
      try {
        const { id, args } = parseCommand(line);
        const result = callCommand(id, args);
        if (id === 'base.confirm' || id === 'base.cancel') hasPreview = false;
        else if (typeof result?.preview === 'string') hasPreview = true;
        console.log(interactive ? render(id, result) : JSON.stringify(result));
      } catch (error) {
        console.error(error.message);
        if (hasPreview) {
          base.call('base.cancel');
          hasPreview = false;
          console.error('待确认的预览已取消。');
        }
        if (!interactive) process.exitCode = 1;
      }
    }
    if (interactive) input.prompt();
  }
} finally {
  input.close();
  base.close();
}
