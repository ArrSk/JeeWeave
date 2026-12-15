import costFields from '../../../apps/demo/workbench/js/app/views/costs.js';
import dates from '../../../apps/demo/workbench/js/app/dates.js';
import { today, weekdayOf } from '../../../shared/packages/core/src/semester-calendar.mjs';
import { expenseSummary } from '../payathon/rules.mjs';

function optionalText(value) {
  if (value !== undefined && typeof value !== 'string') throw Error('请填写文本参数。');
}
function checkId(value) {
  if (typeof value !== 'string' || !value.trim()) throw Error('请提供账目编号。');
}
const amountText = amount => amount < 0 ? `支出 ¥${(-amount).toFixed(2)}` : `收入 ¥${amount.toFixed(2)}`;
const recordText = row => `${row.title} · ${amountText(row.amount)} · ${row.category} · ${row.date}${row.remark ? ' · ' + row.remark : ''}`;

export function createExpensePlugin({ costs = [], budget = 0, referenceDate } = {}) {
  return {
    id: 'payathon-rules',
    version: '1.0.0',
    hostApiVersion: 1,
    activate(api) {
      const current = () => api.read() ?? { costs: structuredClone(costs), budget };
      const currentDate = () => referenceDate ?? today();
      const fields = { title: optionalText, amount: optionalText, category: optionalText, date: optionalText, remark: optionalText };
      function find(id) {
        const result = current().costs.find(row => row.id === id);
        if (!result) throw Error('找不到账目。可用 /expense.list 查看编号。');
        return result;
      }
      function save(next, result) {
        api.save(next);
        return result;
      }

      api.command('expense.summary', {
        label: '用传入账目计算消费汇总',
        usage: '/expense.summary --input JSON',
        params: { input: value => {
          if (value === undefined) throw Error('请提供 --input JSON。');
        } },
        run: ({ input }) => expenseSummary(input),
      });
      api.command('expense.show', {
        label: '阅览消费、预算与分类',
        usage: '/expense.show [--period week|month|year] [--date YYYY-MM-DD]',
        params: {
          period(value) {
            if (value !== undefined && !['week', 'month', 'year'].includes(value)) throw Error('请选择 week、month 或 year。');
          },
          date(value) { if (value !== undefined) weekdayOf(value); },
        },
        run: ({ period = 'month', date = currentDate() }) => expenseSummary({ ...current(), period, today: date }),
      });
      api.command('expense.list', { label: '查看账目和编号', run: () => current().costs });
      api.command('expense.add', {
        label: '新增账目',
        usage: '/expense.add --title 名称 --amount 金额 [--category 分类] [--date YYYY-MM-DD] [--remark 备注]',
        params: fields,
        prepare({ title = '', amount, category = '其他', date = currentDate(), remark }) {
          const record = costFields.prepareFields(null, { title, amount, category, date, ...(remark === undefined ? {} : { remark }) }, dates);
          return { record, summary: `新增账目\n${recordText(record)}` };
        },
        commit({ record }) {
          const state = current();
          const added = { ...record, id: `cost-${crypto.randomUUID()}` };
          return save({ ...state, costs: [added, ...state.costs] }, added);
        },
      });
      api.command('expense.update', {
        label: '修改现有账目',
        usage: '/expense.update --id 账目编号 [--title 名称] [--amount 金额] [--category 分类] [--date YYYY-MM-DD] [--remark 备注]',
        params: { ...fields, id: checkId },
        prepare({ id, ...input }) {
          const state = current();
          const row = find(id);
          const patch = costFields.prepareFields(row, input, dates);
          if (!Object.keys(patch).length) throw Error('账目没有变化。');
          const result = { ...row, ...patch };
          const summary = [
            `编辑账目 ${id}`,
            `原来  ${recordText(row)}`,
            `改为  ${recordText(result)}`,
          ].join('\n');
          return { next: { ...state, costs: state.costs.map(item => item.id === id ? result : item) }, result, summary };
        },
        commit: ({ next, result }) => save(next, result),
      });
      api.command('expense.remove', {
        label: '删除一条账目',
        usage: '/expense.remove --id 账目编号',
        params: { id: checkId },
        prepare({ id }) {
          const state = current();
          const row = find(id);
          return {
            next: { ...state, costs: state.costs.filter(item => item.id !== id) },
            result: row,
            summary: `删除「${row.title}」 · ${amountText(row.amount)} · ${row.date}`,
          };
        },
        commit: ({ next, result }) => save(next, result),
      });
      api.command('expense.budget', {
        label: '设置月度预算',
        usage: '/expense.budget --amount 金额',
        params: { amount(value) {
          if (!/^\d+(?:\.\d{1,2})?$/.test(value) || !Number.isSafeInteger(Math.round(Number(value) * 100))) {
            throw Error('预算须为非负金额，最多两位小数。');
          }
        } },
        prepare({ amount }) {
          const state = current();
          const next = { ...state, budget: Number(amount) };
          if (state.budget === next.budget) throw Error('预算没有变化。');
          return { next, summary: `月度预算由 ¥${state.budget.toFixed(2)} 改为 ¥${next.budget.toFixed(2)}。` };
        },
        commit: ({ next }) => save(next, { budget: next.budget }),
      });
    },
  };
}
