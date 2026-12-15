function required(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw Error(`请填写${label}。`);
}

function checkDate(value) {
  required(value, '日期');
  const date = new Date(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime())
    || date.toISOString().slice(0, 10) !== value) throw Error('请填写有效的日期（YYYY-MM-DD）。');
}

function checkTime(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw Error('请填写有效钟点（HH:MM）。');
}

const optionalTime = value => { if (value !== undefined && value !== '') checkTime(value); };
const recordId = value => required(value, '作业编号');

export const homework = {
  id: 'homework',
  version: '1.0.0',
  hostApiVersion: 1,
  optional: ['inbox', 'courses'],
  activate(api) {
    const list = () => api.read() ?? [];
    function find(id) {
      const record = list().find(row => row.id === id);
      if (!record) throw Error('找不到作业。');
      return record;
    }
    function update({ record }) {
      api.save(list().map(row => row.id === record.id ? record : row));
      return record;
    }
    function noticeUsed(id) {
      return list().some(row => row.sourceNoticeId === id || row.rescheduleNoticeIds?.includes(id));
    }
    function prepareReschedule({ id, due, time, notice }) {
      const current = find(id);
      const dueTime = time === undefined ? current.dueTime : time || undefined;
      if (current.dueDate === due && current.dueTime === dueTime) throw Error('截止时间没有变化。');
      const record = { ...current, dueDate: due };
      if (dueTime) record.dueTime = dueTime;
      else delete record.dueTime;
      let summary = `「${record.title}」截止由 ${current.dueDate}${current.dueTime ? ' ' + current.dueTime : ''} 改为 ${due}${dueTime ? ' ' + dueTime : ''}。`;
      if (notice) {
        const source = api.query('inbox', 'get', notice);
        if (!source) throw Error('找不到改期通知。');
        if (noticeUsed(notice)) throw Error('这条通知已关联作业。');
        record.rescheduleNoticeIds = [...(current.rescheduleNoticeIds ?? []), notice];
        summary += `改期通知：${source.text}`;
      }
      return { record, summary };
    }
    api.command('homework.list', { label: '查看作业', run: list });
    api.command('homework.show', { label: '阅览作业及截止和执行时段', run: list });
    for (const [id, done, label] of [
      ['homework.complete', true, '完成作业'],
      ['homework.reopen', false, '恢复为待完成'],
    ]) {
      api.command(id, {
        label,
        usage: `/${id} --id 作业编号`,
        params: { id: recordId },
        prepare({ id: recordId }) {
          const current = find(recordId);
          if (Boolean(current.done) === done) throw Error(done ? '这份作业已经完成。' : '这份作业已是待完成。');
          return { record: { ...current, done }, summary: `将「${current.title}」标为${done ? '已完成' : '待完成'}。` };
        },
        commit: update,
      });
    }
    api.command('homework.calendar', {
      label: '按日期查询作业截止与执行安排',
      params: { date: checkDate },
      run: ({ date }) => list().flatMap(row => {
        const entry = { id: row.id, title: row.title, done: row.done };
        const events = [];
        if (row.dueDate === date) events.push({ ...entry, type: 'deadline', time: row.dueTime ?? null });
        if (row.execution?.date === date) {
          events.push({ ...entry, type: 'execution', start: row.execution.start, end: row.execution.end });
        }
        return events;
      }),
    });
    api.command('homework.schedule', {
      label: '安排作业执行时段',
      params: { id: recordId, date: checkDate, start: checkTime, end: checkTime },
      prepare({ id, date, start, end }) {
        const current = find(id);
        if (end <= start) throw Error('结束时间须晚于开始时间。');
        return {
          record: { ...current, execution: { date, start, end } },
          summary: `安排「${current.title}」于 ${date} ${start}–${end} 执行，截止仍为 ${current.dueDate}${current.dueTime ? ' ' + current.dueTime : ''}。`,
        };
      },
      commit: update,
    });
    const reschedule = {
      label: '改作业截止时间',
      params: { id: recordId, due: checkDate, time: optionalTime },
      prepare: prepareReschedule,
      commit: update,
    };
    api.command('homework.reschedule', reschedule);
    api.command('homework.reschedule-from-notice', {
      ...reschedule,
      label: '根据改期通知更新作业截止',
      requires: { inbox: 1 },
      params: { ...reschedule.params, notice: value => required(value, '改期通知编号') },
    });
    api.command('homework.from-notice', {
      label: '从通知收录作业',
      usage: '/homework.from-notice --notice ID --course ID --title "作业名" --due YYYY-MM-DD [--time HH:MM]',
      requires: { inbox: 1, courses: 1 },
      params: {
        notice: value => required(value, '原通知编号'),
        course: value => required(value, '课程编号'),
        title(value) {
          required(value, '作业名称');
          if (value.trim().length > 80) throw Error('作业名称最多 80 字。');
        },
        due: checkDate,
        time: optionalTime,
      },
      prepare({ notice, course, title, due, time }) {
        const source = api.query('inbox', 'get', notice);
        if (!source) throw Error('找不到原通知。');
        const target = api.query('courses', 'get', course);
        if (!target) throw Error('找不到所属课程。');
        if (noticeUsed(notice)) throw Error('这条通知已关联作业。');
        const record = {
          id: `homework-${notice}`,
          sourceNoticeId: notice,
          courseId: course,
          title: title.trim(),
          dueDate: due,
          done: false,
        };
        if (time) record.dueTime = time;
        return {
          record,
          summary: `「${record.title}」属于「${target.title}」，截止 ${due}${time ? ' ' + time : ''}。原通知：${source.text}`,
        };
      },
      commit({ record }) {
        api.save([...list(), record]);
        return record;
      },
    });
  },
};
