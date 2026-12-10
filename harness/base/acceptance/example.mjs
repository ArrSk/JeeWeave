const required = value => {
  if (typeof value !== 'string' || !value.trim()) throw Error('请填写必填参数。');
};

export const courses = {
  id: 'courses', version: '1.0.0', hostApiVersion: 1,
  activate(api) {
    const list = () => api.read() || [];
    const find = id => {
      const record = list().find(row => row.id === id);
      if (!record) throw Error(`找不到课程：${id}`);
      return record;
    };
    api.provide('courses', { list, get: find });
    api.panel({ id: 'courses', title: '课表', command: 'courses.add', field: 'title', label: '课程名' });
    api.command('courses.list', { label: '查询课表', run: list });
    api.command('courses.add', {
      label: '添加课程', usage: '/courses.add --title "大学英语"', params: { title: required },
      prepare({ title }) { return { title: title.trim(), summary: `添加演示课次「${title.trim()}」到今天。` }; },
      commit({ title }) {
        const rows = list();
        const record = { id: crypto.randomUUID(), title };
        api.save([...rows, record]);
        return record;
      },
    });
  },
};

export const objects = {
  id: 'objects', version: '1.0.0', hostApiVersion: 1, optional: ['courses'],
  activate(api) {
    api.panel({ id: 'objects', title: '学习对象' });
    api.provide('objects', { links: () => api.read() || [] });
    api.command('objects.link', {
      label: '把课程关联到学习对象', usage: '/objects.link --id 课程编号', params: { id: required },
      requires: { courses: 1 },
      prepare({ id }) {
        const course = api.query('courses', 'get', id);
        if ((api.read() || []).includes(id)) throw Error('这个课程已经关联。');
        return { id, summary: `关联「${course.title}」到学习对象。` };
      },
      commit({ id }) {
        api.query('courses', 'get', id);
        api.save([...(api.read() || []), id]);
        return { courseId: id };
      },
    });
  },
};
