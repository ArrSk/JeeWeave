const colors = { muted: 90, red: 91, green: 92, yellow: 93, blue: 94, cyan: 96, bold: 1 };
const weekdays = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];

function plainText(value) {
  return String(value ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '');
}

const money = value => `¥${value.toFixed(2)}`;

export function createTerminalRenderer(useColor) {
  const ink = (tone, value) => {
    const label = plainText(value);
    return useColor && label ? `\x1b[${colors[tone]}m${label}\x1b[0m` : label;
  };
  const spaced = (...parts) => parts.filter(Boolean).join('  ');

  return function render(id, result) {
    if (id === 'base.help') {
      return result.map(({ label, usage }) => spaced(ink('cyan', usage), plainText(label))).join('\n');
    }
    if (typeof result?.preview === 'string') {
      return `${ink('yellow', '待确认')}\n${plainText(result.preview)}`;
    }
    if (id === 'courses.show') {
      const title = result.view === 'week' ? `课表 · 第 ${result.week} 周` : '课表 · 日览';
      const lines = [ink('bold', title)];
      for (const day of result.days) {
        lines.push('', ink('blue', `${weekdays[day.weekday - 1]}  ${day.date}`));
        if (!day.lessons.length) lines.push(`  ${ink('muted', '无课程')}`);
        for (const lesson of day.lessons) {
          const [tone, status] = lesson.status === 'cancelled' ? ['red', '停课']
            : lesson.status === 'moved' ? ['yellow', '调出']
              : lesson.movedIn ? ['cyan', '调入'] : ['green', '上课'];
          const periods = lesson.periodStart === lesson.periodEnd ? lesson.periodStart : `${lesson.periodStart}–${lesson.periodEnd}`;
          const time = lesson.time ? `${lesson.time.start}–${lesson.time.end}` : '';
          const source = lesson.movedIn ? `原日期 ${lesson.originalDate}` : '';
          lines.push(`  ${spaced(ink(tone, status), `第 ${periods} 节`, ink('muted', time), ink('bold', lesson.title), plainText(lesson.location), ink('muted', source))}`);
        }
      }
      return lines.join('\n');
    }
    if (id === 'inbox.show') {
      const lines = result.map(({ id, text }) => spaced(ink('cyan', id), plainText(text)));
      return [ink('bold', '收件箱'), ...(lines.length ? lines : [ink('muted', '暂无通知')])].join('\n');
    }
    if (id === 'homework.show') {
      const lines = [ink('bold', '作业')];
      if (!result.length) lines.push(ink('muted', '暂无作业。可用 /inbox.show 查看示例通知。'));
      for (const row of result) {
        lines.push(spaced(ink(row.done ? 'green' : 'yellow', row.done ? '已完成' : '待完成'), ink('bold', row.title), ink('muted', row.id)));
        lines.push(`  ${spaced(ink('yellow', `截止 ${row.dueDate}${row.dueTime ? ' ' + row.dueTime : ''}`), ink('muted', `原通知 ${row.sourceNoticeId}`))}`);
        if (row.execution) {
          const { date, start, end } = row.execution;
          lines.push(`  ${ink('cyan', `执行 ${date} ${start}–${end}`)}`);
        }
      }
      return lines.join('\n');
    }
    if (id === 'expense.list') {
      const lines = [ink('bold', '账目')];
      if (!result.length) lines.push(ink('muted', '暂无账目。'));
      for (const row of result) {
        lines.push(spaced(ink('muted', row.date), ink(row.amount < 0 ? 'yellow' : 'green', money(row.amount)),
          ink('bold', row.title), plainText(row.category), ink('muted', row.id)));
      }
      return lines.join('\n');
    }
    if (id === 'expense.show') {
      const { range, spend, prevSpend, dailyAvg, budget, usedPct, categories } = result;
      const lines = [
        ink('bold', `消费汇总 · ${range.from} 至 ${range.to}`),
        spaced(ink('cyan', `支出 ${money(spend)}`), `上期 ${money(prevSpend)}`, `日均 ${money(dailyAvg)}`),
        budget > 0 ? ink(usedPct > 100 ? 'red' : 'green', `预算 ${money(budget)} · 已用 ${usedPct}%`)
          : ink('muted', '未设置预算'),
      ];
      if (!categories.length) lines.push(ink('muted', '本周期无支出'));
      for (const { name, amount, percent } of categories) {
        const bar = '█'.repeat(Math.max(0, Math.min(10, Math.round(percent / 10))));
        lines.push(`  ${spaced(plainText(name), ink('cyan', bar), money(amount), `${percent}%`)}`);
      }
      return lines.join('\n');
    }
    return JSON.stringify(result);
  };
}
