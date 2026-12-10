import exam from '../../../apps/demo/workbench/js/exam-plan.js';
import assistant from '../../../apps/demo/workbench/js/assistant-plan.js';
import membership from '../../../apps/demo/workbench/js/membership-policy.js';
import sync from '../../../apps/demo/workbench/js/workspace-sync.js';
import format from '../../../apps/demo/workbench/js/app/format.js';
import dates from '../../../apps/demo/workbench/js/app/dates.js';
import review from '../../../apps/demo/workbench/js/app/views/tasks.js';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parse(value, predicate, label) {
  let data;
  try {
    data = typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    throw Error(`${label}必须是有效 JSON。`);
  }
  if (!predicate(data)) throw Error(`${label}格式不正确。`);
  return data;
}

const commands = {
  'exam.plan': {
    label: '计算复习安排',
    run: input => exam.planExam(parse(input, object, '备考参数')),
  },
  'expense.summary': {
    label: '计算支出、预算和支出分类',
    run(input) {
      const { costs, period, offset = 0, today, budget } = parse(input, object, '消费分析参数');
      if (!['week', 'month', 'year'].includes(period) || !Number.isSafeInteger(offset) || Math.abs(offset) > 100
        || !isDate(today) || !Array.isArray(costs)
        || !costs.every(row => object(row) && Number.isFinite(row.amount) && isDate(row.date)
          && (row.category == null || typeof row.category === 'string'))) {
        throw Error('请提供有效的周期、日期和账目。');
      }
      const summary = format.expenseSummary(costs, period, offset, today, budget);
      return { ...summary, trend: format.expenseBuckets(costs, period, summary.range) };
    },
  },
  'review.summary': {
    label: '生成轻复盘和随记草稿',
    run(input) {
      const { blocks, today, mode = 'day' } = parse(input, object, '复盘参数');
      if (!isDate(today) || !['day', 'week'].includes(mode) || !Array.isArray(blocks)
        || !blocks.every(row => object(row) && typeof row.title === 'string'
          && [row.date, row.reviewFollowOn, row.reviewCompletedOn].every(value => !value || isDate(value)))) {
        throw Error('请提供有效的日期和事项。');
      }
      const port = {
        store: { blocks },
        DEMO_ISO: today,
        ANCHOR_ISO: dates.addDaysISO(today, -dates.weekdayOfISO(today)),
        addDaysISO: dates.addDaysISO,
        blockDate: row => row.date || '',
        dateLabel: dates.dateLabel,
      };
      return { ...review.reviewData(port, mode), note: review.reviewNoteDraft(port, mode) };
    },
  },
  'assistant.parse-plan': {
    label: '校验助手返回的方案',
    run(input) {
      const { content, catalog } = parse(input, object, '助手方案输入');
      if (typeof content !== 'string' || !Array.isArray(catalog)) throw Error('需要模型输出与命令目录。');
      return assistant.parse(content, catalog);
    },
  },
  'membership.check-in-award': {
    label: '计算演示签到发放铢数',
    run(input) {
      const { entries, day } = parse(input, object, '签到参数');
      if (!Array.isArray(entries) || !isDate(day)) {
        throw Error('请提供账本条目与签到日期。');
      }
      return membership.checkInAward(entries, day);
    },
  },
  'workspace.merge': {
    label: '生成工作区合并结果并列出冲突',
    run(input) {
      const { base, local, remote, choices = {} } = parse(input, object, '合并参数');
      if (![base, local, remote].every(sync.valid) || !object(choices) || !sync.safe(choices)) {
        throw Error('请提供三个有效的工作区副本和冲突选择。');
      }
      return sync.merge(base, local, remote, choices);
    },
  },
};

export const payathonRules = {
  id: 'payathon-rules',
  version: '1.0.0',
  hostApiVersion: 1,
  activate(api) {
    for (const [id, { label, run }] of Object.entries(commands)) {
      api.command(id, {
        label,
        usage: `/${id} --input JSON`,
        params: { input: value => {
          if (value === undefined) throw Error('请提供 --input JSON。');
        } },
        run: ({ input }) => run(input),
      });
    }
  },
};
