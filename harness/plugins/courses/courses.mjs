import forms from '../../../apps/demo/workbench/js/app/forms.js';
import {
  changeOccurrence, courseTimes, projectCourseOccurrences, restoreOccurrence,
} from '../../../apps/desktop/course-occurrences.mjs';
import { weekdayOf } from '../../../shared/packages/core/src/semester-calendar.mjs';

function checkId(value) {
  if (typeof value !== 'string' || !value.trim()) throw Error('请提供课程编号。');
}
function checkDate(value) {
  if (typeof value !== 'string') throw Error('请提供日期（YYYY-MM-DD）。');
  weekdayOf(value);
}
function checkPeriod(value) {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) throw Error('节次须为正整数。');
}
function optionalText(value) {
  if (value !== undefined && typeof value !== 'string') throw Error('请填写文本。');
}
function courseKey({ title, teacher = '', location = '', weekday, periodStart, periodEnd, weeks }, totalWeeks) {
  const activeWeeks = weeks?.length ? [...new Set(weeks)].sort((a, b) => a - b)
    : Array.from({ length: totalWeeks }, (_, index) => index + 1);
  return JSON.stringify([title, teacher, location, weekday, periodStart, periodEnd, activeWeeks]);
}

export function createCoursePlugin(initialTable) {
  return {
    id: 'courses',
    version: '1.0.0',
    hostApiVersion: 1,
    activate(api) {
      const table = () => {
        const value = api.read() ?? structuredClone(initialTable);
        if (!value) throw Error('请先配置学期和作息。');
        return value;
      };
      const get = id => table().courses.find(course => course.id === id) ?? null;
      const requireCourse = (state, id) => {
        const course = state.courses.find(row => row.id === id);
        if (!course) throw Error('找不到课程。可用 /courses.list 核对编号。');
        return course;
      };
      const occurrenceParams = { id: checkId, original: checkDate };
      function commitAdjustment({ adjustments, result }) {
        api.save({ ...table(), adjustments });
        return result;
      }

      api.provide('courses', { get }, 1);
      api.command('courses.list', { label: '查看当前课表中的课程', run: () => table().courses });
      api.command('courses.on', {
        label: '查看当天课次及调停课状态',
        usage: '/courses.on --date YYYY-MM-DD',
        params: { date: checkDate },
        run({ date }) {
          const state = table();
          return projectCourseOccurrences(state, { start: date, end: date }).map(entry => ({
            courseId: entry.courseId, title: entry.title, date: entry.date, originalDate: entry.originalDate,
            periodStart: entry.periodStart, periodEnd: entry.periodEnd, location: entry.location,
            status: entry.status, movedIn: !!entry.isMovedIn, time: courseTimes(state, entry),
          }));
        },
      });

      api.command('courses.import-csv', {
        label: '预览并导入参赛版格式的课表 CSV',
        usage: '/courses.import-csv --csv "名称,教师,地点,星期,起始节,结束节"',
        params: { csv(value) {
          if (typeof value !== 'string' || !value.trim()) throw Error('请提供课表 CSV 内容。');
        } },
        prepare({ csv }) {
          const state = table();
          const { courses: parsed, bad } = forms.parseCourseCSV(csv.trim(), state.schedule.length);
          if (!parsed.length) throw Error('没有可导入的行。请检查名称、星期及节次。');
          const known = new Set(state.courses.map(course => courseKey(course, state.totalWeeks)));
          const additions = [];
          for (const row of parsed) {
            const count = Math.min(row.weekTo, state.totalWeeks) - row.weekFrom + 1;
            const course = {
              title: row.name, teacher: row.teacher, location: row.room, weekday: row.day + 1,
              periodStart: row.start, periodEnd: row.end, color: row.color,
              weeks: Array.from({ length: count }, (_, index) => row.weekFrom + index),
            };
            const key = courseKey(course, state.totalWeeks);
            if (known.has(key)) continue;
            known.add(key);
            additions.push(course);
          }
          const skipped = parsed.length - additions.length;
          const lines = additions.map(item => `「${item.title}」 星期 ${item.weekday} 第 ${item.periodStart}–${item.periodEnd} 节 ${item.location}`.trim());
          if (bad.length) lines.push(`跳过格式不符的非空行 ${bad.join('、')}。`);
          return { additions, skipped, bad, summary: [`导入 ${additions.length} 门课，跳过 ${skipped} 门重复课程。`, ...lines].join('\n') };
        },
        commit({ additions, skipped, bad }) {
          const added = additions.map(course => ({ ...course, id: crypto.randomUUID() }));
          if (added.length) {
            const state = table();
            api.save({ ...state, courses: [...state.courses, ...added] });
          }
          return { added, skipped, bad };
        },
      });

      api.command('courses.move', {
        label: '预览并移动某一次课',
        usage: '/courses.move --id 课程编号 --original YYYY-MM-DD --date YYYY-MM-DD --start 节次 --end 节次 [--room 教室]',
        params: { ...occurrenceParams, date: checkDate, start: checkPeriod, end: checkPeriod, room: optionalText },
        prepare({ id, original, date, start, end, room }) {
          const state = table();
          const course = requireCourse(state, id);
          const location = room ?? course.location;
          const adjustments = changeOccurrence(state, id, original, { action: 'move', date, periodStart: start, periodEnd: end, location });
          return {
            adjustments, result: adjustments.at(-1),
            summary: `「${course.title}」由 ${original} 第 ${course.periodStart}–${course.periodEnd} 节调至 ${date} 第 ${start}–${end} 节。${location ? ' 教室 ' + location.trim() + '。' : ''}`,
          };
        },
        commit: commitAdjustment,
      });
      api.command('courses.cancel', {
        label: '预览并取消某一次课',
        usage: '/courses.cancel --id 课程编号 --original YYYY-MM-DD',
        params: occurrenceParams,
        prepare({ id, original }) {
          const state = table();
          const course = requireCourse(state, id);
          const adjustments = changeOccurrence(state, id, original, { action: 'cancel' });
          return { adjustments, result: adjustments.at(-1), summary: `取消「${course.title}」在 ${original} 的课次。` };
        },
        commit: commitAdjustment,
      });
      api.command('courses.restore', {
        label: '预览并恢复课次原安排',
        usage: '/courses.restore --id 课程编号 --original YYYY-MM-DD',
        params: occurrenceParams,
        prepare({ id, original }) {
          const state = table();
          const course = requireCourse(state, id);
          const adjustments = restoreOccurrence(state, id, original);
          if (adjustments.length === (state.adjustments ?? []).length) throw Error('这次课没有需要恢复的调整。');
          return { adjustments, result: { courseId: id, originalDate: original }, summary: `恢复「${course.title}」在 ${original} 的原安排。` };
        },
        commit: commitAdjustment,
      });
    },
  };
}
