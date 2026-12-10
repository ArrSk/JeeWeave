import { createWorkbenchBase } from '../src/base.mjs';
import { courses, objects } from './example.mjs';

const key = 'jeeweave.shared-base.acceptance.v1';
const base = createWorkbenchBase({
  plugins: [courses, objects],
  storage: {
    load: () => JSON.parse(localStorage.getItem(key)),
    save: value => localStorage.setItem(key, JSON.stringify(value)),
  },
});
const byId = id => document.getElementById(id);
const commandInput = byId('command');
const feedback = byId('feedback');
const review = byId('review');

function node(tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

function button(label, command, id) {
  const el = node('button', label);
  el.type = 'button';
  el.dataset.command = command;
  if (id) el.dataset.id = id;
  return el;
}

function render() {
  const status = base.call('base.plugins');
  byId('plugins').replaceChildren(...status.plugins.map(plugin => {
    const row = node('div');
    row.className = 'plugin';
    const label = plugin.id === 'courses' ? '课表' : '学习对象';
    row.append(node('span', `${label} · ${plugin.active ? '已启用' : '未启用'}`),
      button(plugin.expected ? '停用' : '启用', plugin.expected ? 'base.disable' : 'base.enable', plugin.id));
    return row;
  }));
  const hasCourses = base.sources().some(source => source.id === 'courses');
  const classes = hasCourses ? base.query('courses', 'list') : [];
  byId('today').replaceChildren(...classes.map(course => {
    const row = node('li');
    row.append(node('strong', course.title), node('br'), node('code', course.id));
    return row;
  }));
  byId('today-empty').textContent = hasCourses ? (classes.length ? '' : '还没有演示课次。') : '课表未启用。';
  const panels = byId('panels');
  panels.replaceChildren();
  for (const panel of base.panels()) {
    panels.append(node('h3', panel.title));
    if (panel.command) {
      const form = node('form');
      const field = node('input');
      field.name = panel.field;
      field.required = true;
      field.id = panel.field;
      const label = node('label', panel.label);
      label.htmlFor = field.id;
      const controls = node('div');
      controls.className = 'controls';
      controls.append(field, node('button', '预览添加'));
      form.append(label, controls);
      form.addEventListener('submit', event => {
        event.preventDefault();
        run(panel.command, { [panel.field]: field.value });
      });
      panels.append(form);
    } else if (panel.id === 'objects') {
      const links = base.query('objects', 'links');
      if (hasCourses) {
        const available = classes.filter(course => !links.includes(course.id));
        if (available.length) {
          const form = node('form');
          form.className = 'controls';
          const select = node('select');
          select.setAttribute('aria-label', '选择课程');
          for (const course of available) {
            const option = node('option', course.title);
            option.value = course.id;
            select.append(option);
          }
          form.append(select, node('button', '预览关联'));
          form.addEventListener('submit', event => {
            event.preventDefault();
            run('objects.link', { id: select.value });
          });
          panels.append(form);
        }
        const names = links.map(id => classes.find(course => course.id === id)?.title).filter(Boolean);
        panels.append(node('p', names.length ? `已关联：${names.join('、')}` : '还没有关联课程。'));
      } else {
        panels.append(node('p', '启用课表后可选择课程。'));
      }
    }
  }
  const entries = base.call('base.help');
  byId('commands').replaceChildren(...entries.flatMap(entry => [node('dt', entry.usage), node('dd', entry.label)]));
  return status.error;
}

function run(id, args) {
  const line = args ? `/${id}${Object.entries(args).map(([key, value]) => ` --${key} ${JSON.stringify(value)}`).join('')}` : id;
  byId('line').textContent = line;
  feedback.removeAttribute('data-error');
  try {
    const result = args ? base.call(id, args) : base.execute(line);
    if (result?.preview) review.hidden = false;
    if (['/base.confirm', '/base.cancel'].includes(line)) review.hidden = true;
    if (line === '/base.help') {
      feedback.textContent = `下方列出 ${result.length} 条可用命令。`;
    } else {
      feedback.textContent = result?.preview || (typeof result === 'string' ? result : JSON.stringify(result, null, 2));
    }
    if (['/base.confirm', '/base.undo'].includes(line) || /^\/base\.(enable|disable)\b/.test(line)) {
      const error = render();
      if (error) throw Error(error);
    }
  } catch (error) {
    if (line === '/base.confirm') review.hidden = true;
    feedback.textContent = error.message;
    feedback.setAttribute('data-error', '');
  }
}

byId('terminal').addEventListener('submit', event => {
  event.preventDefault();
  run(commandInput.value.trim());
});
document.addEventListener('click', event => {
  const target = event.target.closest('[data-command]');
  if (target) run(target.dataset.command, target.dataset.id ? { id: target.dataset.id } : {});
});
document.addEventListener('keydown', event => {
  if (event.key === '/' && !event.target.closest('input, textarea, select, [contenteditable]')) {
    event.preventDefault();
    commandInput.focus();
    commandInput.select();
  }
});
const startupError = render();
if (startupError) {
  feedback.textContent = startupError;
  feedback.setAttribute('data-error', '');
}
