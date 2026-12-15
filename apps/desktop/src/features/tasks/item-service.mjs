import { buildItem, normalizeItem, validateItem, toggleItem, isOnDate, isComplete, executionSlotsOnDate, sortItems, itemTimeParts } from './planning.mjs';
import { visibleRecords, requireDeveloperMode, isExampleRecord } from '../../examples/examples.mjs';
import { writeTogether } from '../../workspace/workspace-transaction.mjs';
import { today, weekdayOf } from '../../../../../shared/packages/core/src/semester-calendar.mjs';
import { courseOccurs, projectCourseOccurrences } from '../../../../../shared/packages/features/courses/course-occurrences.mjs';

const keyOf = kind => {
  if (!['task', 'plan'].includes(kind)) throw Error('事项来源无效。');
  return `jiwei-desktop-${kind === 'plan' ? 'plans' : 'tasks'}`;
};

// Own the two legacy collections; callers use stable collection/id references.
export function createItemService(storage, { enabled = () => true, objects = () => null, journal = () => null, courses = () => null, onCommit = () => {} } = {}) {
  const read = kind => JSON.parse(storage.getItem(keyOf(kind)) || '[]').map(item => normalizeItem(item, kind));
  const check = kind => { keyOf(kind); if (!enabled(kind === 'task' ? 'tasks' : 'plans')) throw Error('事项功能已关闭，请在插件管理中重新开启。'); };
  const get = ref => {
    check(ref?.collection);
    const item = visibleRecords(storage, read(ref.collection)).find(item => item.id === ref.id);
    if (!item) throw Error('此事项已不存在或当前不可见。');
    return item;
  };
  const commit = (kind, item, remove = false) => {
    const all = read(kind), index = all.findIndex(old => old.id === item.id);
    if (remove) all.splice(index, 1); else all[index] = item;
    writeTogether(storage, { [keyOf(kind)]: all }); onCommit(); return item;
  };
  const list = kind => {
    const kinds = kind ? [kind] : ['task', 'plan'];
    return kinds.flatMap(source => { keyOf(source); return enabled(source === 'task' ? 'tasks' : 'plans') ? visibleRecords(storage, read(source)) : []; });
  };
  return {
    list,
    inspect(ref) {
      check(ref?.collection);
      const record = read(ref.collection).find(item => item.id === ref.id);
      if (!record) return { status: 'missing' };
      return visibleRecords(storage, [record]).length ? { status: 'found', record } : { status: 'hidden' };
    },
    summary() {
      const records = list(), unfinished = records.filter(item => !item.done).length;
      // A repeating record remains unfinished after completing one occurrence.
      return { total: records.length, unfinished, completed: records.length - unfinished };
    },
    onDate(date = today()) {
      weekdayOf(date); // Validate dates even when the only records are floating.
      return list().filter(item => executionSlotsOnDate(item, date).length || !isComplete(item, date) && (item.anchor.type === 'floating' && !item.executionSlots?.length || isOnDate(item, date)));
    },
    get,
    forCourse(ref, { originalDate = '', date = today() } = {}) {
      if (ref?.collection !== 'courseEntry' || typeof ref.id !== 'string' || !ref.id || typeof ref.containerId !== 'string' || !ref.containerId) throw Error('课程引用无效。');
      weekdayOf(date); if (originalDate) weekdayOf(originalDate);
      if (!enabled('courses')) throw Error('课程功能已关闭。');
      const source = courses()?.inspect(ref);
      if (source?.status !== 'found' || source.record?.id !== ref.id || source.table?.id !== ref.containerId) throw Error('原课程已删除、隐藏或暂不可用，请重新打开课程。');
      const related = list().filter(item => item.courseOrigin?.tableId === ref.containerId && item.courseOrigin.courseId === ref.id);
      const finished = item => item.anchor.type !== 'weekly' && item.done === true;
      return {
        current: originalDate ? sortItems(related.filter(item => item.courseOrigin.originalDate === originalDate), date) : [],
        other: sortItems(related.filter(item => (!originalDate || item.courseOrigin.originalDate !== originalDate) && !finished(item)), date),
        completedCount: related.filter(finished).length, total: related.length,
      };
    },
    courseContext(origin) {
      if (!origin) return null;
      if (!enabled('courses')) return { status: 'disabled', origin };
      try {
        const result = courses()?.inspect({ collection: 'courseEntry', containerId: origin.tableId, id: origin.courseId });
        if (result?.status !== 'found') return { status: result?.status || 'unavailable', origin };
        const entries = projectCourseOccurrences(result.table).filter(entry => entry.courseId === origin.courseId && entry.originalDate === origin.originalDate);
        return { status: entries.length ? 'found' : 'changed', origin, entries };
      } catch { return { status: 'unavailable', origin }; }
    },
    addFromNote(fields, prepareRelated) {
      const prepare = result => { const related = prepareRelated?.(structuredClone(result)); if (!related || typeof related !== 'object' || Array.isArray(related) || typeof related.then === 'function' || Object.keys(related).some(key => key !== 'jiwei-desktop-journal-v1')) throw Error('笔记确认事务无效。'); return related; };
      const source = journal()?.inspect(fields.entryId);
      if (source?.status !== 'found') throw Error('原笔记已删除、关闭或当前不可见。');
      const note = source.record;
      if (note.example) requireDeveloperMode(storage);
      const all = ['task', 'plan'].flatMap(kind => read(kind));
      const duplicate = all.find(item => item.sourceRef?.collection === 'journalEntry' && item.sourceRef.id === note.id && item.sourceActionId === fields.actionId);
      if (duplicate) { check(duplicate.kind); if (isExampleRecord(storage, duplicate)) requireDeveloperMode(storage); const result = { added: false, ref: { collection: duplicate.kind, id: duplicate.id } }; writeTogether(storage, prepare(result)); onCommit(); return result; }
      if (note.revision !== fields.entryRevision || typeof fields.evidence !== 'string' || !fields.evidence.trim() || fields.evidence.length > 4000 || !note.body.includes(fields.evidence)) throw Error('原笔记内容已变化，请重新选取原文并核对。');
      if (typeof fields.actionId !== 'string' || !fields.actionId || fields.actionId.length > 200) throw Error('提炼草稿编号无效。');
      const kind = enabled('tasks') ? 'task' : 'plan'; check(kind);
      const item = buildItem({ type: fields.date ? 'deadline' : 'longterm', date: fields.date, startTime: fields.time, title: fields.title, note: fields.evidence }, null, kind);
      item.sourceRef = { collection: 'journalEntry', id: note.id }; item.sourceActionId = fields.actionId;
      item.sourceTitle = note.title || note.body.split(/\r?\n/)[0].slice(0, 160); item.evidence = fields.evidence;
      if (note.example) item.example = true;
      const objectService = objects();
      if (fields.objectId && !objectService) throw Error('对象功能已关闭，请先开启后再确认归属。');
      const assignment = objectService?.prepareItemAssignment({ ref: { collection: kind, id: item.id }, title: item.title, example: !!item.example, newRecord: true, objectId: fields.objectId || '', originalOwner: '' });
      if (assignment?.example) item.example = true;
      const result = { added: true, ref: { collection: kind, id: item.id } }, related = prepare(result);
      writeTogether(storage, { [keyOf(kind)]: [...read(kind), validateItem(item)], ...assignment?.changes, ...related });
      onCommit(); return result;
    },
    addFromSource(fields, prepareRelated = () => ({})) {
      check('task');
      if (fields.example) requireDeveloperMode(storage);
      const title = String(fields.title || '').trim(), date = String(fields.date || '').trim();
      if (!title) throw Error('请填写待办名称。');
      if (date) { try { weekdayOf(date); } catch { throw Error('请填写有效日期。'); } }
      const sourceUrl = String(fields.sourceUrl || ''), url = new URL(sourceUrl);
      if (!['http:', 'https:'].includes(url.protocol)) throw Error('来源网址必须是 HTTP 或 HTTPS。');
      const key = keyOf('task'), tasks = JSON.parse(storage.getItem(key) || '[]');
      const duplicate = tasks.find(item => item.sourceUrl === sourceUrl && item.title === title && item.date === date);
      if (duplicate && isExampleRecord(storage, duplicate)) requireDeveloperMode(storage);
      if (!duplicate && (typeof fields.id !== 'string' || !fields.id || tasks.some(item => item.id === fields.id))) throw Error('事项编号无效或已存在，请重新核对来源。');
      const item = duplicate || validateItem(normalizeItem({ id: fields.id, title, date, done: false, createdAt: new Date().toISOString(), sourceUrl, sourceTitle: fields.sourceTitle, evidence: fields.evidence, ...(fields.example ? { example: true } : {}) }, 'task'));
      const result = { added: !duplicate, ref: { collection: 'task', id: item.id } };
      // Trusted, synchronous participant only; prepare both owners before writing.
      const related = prepareRelated(structuredClone(result));
      if (!related || typeof related !== 'object' || Array.isArray(related) || typeof related.then === 'function' || ['task', 'plan'].some(kind => Object.hasOwn(related, keyOf(kind)))) throw Error('关联事务无效，不能异步准备或覆盖事项集合。');
      if (!duplicate) tasks.push(item);
      if (result.added || Object.keys(related).length) { writeTogether(storage, { [key]: tasks, ...related }); onCommit(); }
      return result;
    },
    context(ref = null) { if (ref) get(ref); return objects()?.itemContext(ref) || { objects: [], owner: '' }; },
    save(fields, { ref = null, objectId = '', originalOwner = '', courseOrigin = null } = {}) {
      const preferred = ['deadline', 'longterm'].includes(fields.type) ? 'task' : 'plan';
      const kind = ref?.collection || (enabled(preferred === 'task' ? 'tasks' : 'plans') ? preferred : preferred === 'task' ? 'plan' : 'task');
      check(kind);
      const latest = ref ? get(ref) : null;
      if (fields.type !== 'range' && fields.phases?.length) throw Error('此事项已有阶段，请先在阶段计划类型中移除阶段，再更改时间安排。');
      if (fields.deadlineTime && !fields.deadlineDate) throw Error('填写截止时间时，也需要填写截止日期。');
      const phases = (fields.phases || []).map(phase => ({ ...phase, done: latest?.phases.find(old => old.id === phase.id)?.done ?? phase.done }));
      const item = buildItem({ ...fields, phases }, latest, kind), changes = {};
      if (!latest && courseOrigin) {
        const result = courses()?.inspect({ collection: 'courseEntry', containerId: courseOrigin.tableId, id: courseOrigin.courseId });
        if (result?.status !== 'found' || !courseOccurs(result.table, result.record, courseOrigin.originalDate)) throw Error('原课次已变化或不可用，请回到课表重新选择。');
        item.courseOrigin = { tableId: result.table.id, courseId: result.record.id, originalDate: courseOrigin.originalDate, title: result.record.title.slice(0, 200) };
        if (result.table.example || result.record.example) { requireDeveloperMode(storage); item.example = true; }
        validateItem(item);
      }
      const assignment = objects()?.prepareItemAssignment({ ref: { collection: kind, id: item.id }, title: item.title, example: item.example === true, newRecord: !latest, objectId, originalOwner });
      if (assignment) { Object.assign(changes, assignment.changes); if (assignment.example) item.example = true; }
      const all = read(kind), index = all.findIndex(old => old.id === item.id);
      if (index < 0) all.push(item); else all[index] = item;
      changes[keyOf(kind)] = all;
      writeTogether(storage, changes); onCommit(); return item;
    },
    update(ref, changes, { expected } = {}) {
      const latest=get(ref);
      if(expected&&JSON.stringify(latest)!==JSON.stringify(expected))throw Error('事项已变化，请重新生成修改草稿。');
      if(!changes||typeof changes!=='object'||Array.isArray(changes)||!Object.keys(changes).length||Object.keys(changes).some(k=>!['title','note','completionCriteria','deadlineDate','deadlineTime','executionStart','executionEnd','executionSlotId'].includes(k)))throw Error('本次只支持修改名称、备注、完成标准、截止及选定执行时间。');
      const next=structuredClone(latest);
      if(['executionStart','executionEnd','executionSlotId'].some(key=>Object.hasOwn(changes,key))){
        const slotId=changes.executionSlotId;
        const slots=slotId?(latest.executionSlots||[]).filter(slot=>slot.id===slotId):[];
        if(slotId?(slots.length!==1||slots[0].phaseId||slots[0].occurrenceDate||['range','weekly'].includes(latest.anchor.type)):(latest.anchor.type!=='absolute'||latest.executionSlots?.length))throw Error('请从原编辑器选择具体执行安排；当前执行段不存在或不支持直接调整。');
        const {executionStart:start,executionEnd:end}=changes;
        const valid=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+08:00$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(Date.parse(value)+8*3600000).toISOString().slice(0,19)===value.slice(0,19);
        if(!valid(start)||!valid(end)||Date.parse(end)<=Date.parse(start))throw Error('请提供有效的执行起止时间，结束须晚于开始。');
        if(slotId)next.executionSlots=next.executionSlots.map(slot=>slot.id===slotId?{...slot,start,end}:slot);
        else {next.anchor={...next.anchor,start,end};next.date=start.slice(0,10);}
      }
      for(const key of ['title','note','completionCriteria'])if(Object.hasOwn(changes,key)){if(typeof changes[key]!=='string')throw Error('修改内容无效');next[key]=changes[key].trim();}
      if(Object.hasOwn(changes,'deadlineDate')||Object.hasOwn(changes,'deadlineTime')){
        const previous=latest.anchor.type==='deadline'?latest.anchor:latest.deadline||{};
        const date=changes.deadlineDate??previous.date,time=changes.deadlineTime??previous.time;
        if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('请明确截止日期。');
        const due={date,...(time?{time}:{})};
        if(['deadline','floating'].includes(latest.anchor.type)){next.anchor={type:'deadline',...due};next.date=date;next.deadline=null;}else next.deadline=due;
      }
      next.updatedAt=new Date().toISOString();validateItem(next);
      return commit(ref.collection,next);
    },
    addExecution(ref, fields, { expected, id } = {}) {
      const item=get(ref);
      if(item.anchor.type==='range')throw Error('阶段事项请从原编辑器新增执行安排。');
      if(!fields||typeof fields!=='object'||Array.isArray(fields)||Object.keys(fields).some(key=>!['executionStart','executionEnd','label','occurrenceDate'].includes(key)))throw Error('新增执行段参数无效。');
      if(item.anchor.type==='weekly'&&!fields.occurrenceDate)throw Error('请明确本次安排所属的原定重复日期。');
      if(typeof id!=='string'||!id.startsWith('slot_')||!expected||typeof expected!=='object')throw Error('请重新生成执行安排草稿。');
      return this.schedule(ref,{id,start:fields.executionStart,end:fields.executionEnd,label:fields.label||'',...(fields.occurrenceDate!==undefined?{occurrenceDate:fields.occurrenceDate}:{})},{expected:JSON.stringify(expected)});
    },
    schedule(ref, fields, { expected } = {}) {
      const item = get(ref);
      const slot = { id: fields?.id, label: fields?.label ?? '', start: fields?.start, end: fields?.end };
      if (fields?.phaseId !== undefined && fields.phaseId !== '') slot.phaseId = fields.phaseId;
      if (fields?.occurrenceDate !== undefined && fields.occurrenceDate !== '') slot.occurrenceDate = fields.occurrenceDate;
      const previous = (item.executionSlots || []).find(old => old.id === slot.id);
      const same = old => old.start === slot.start && old.end === slot.end && (old.label || '') === slot.label && (old.phaseId || '') === (slot.phaseId || '') && (old.occurrenceDate || '') === (slot.occurrenceDate || '');
      if (previous) { if (same(previous)) return item; throw Error('执行时段编号已被使用，请重新打开安排时间。'); }
      if (typeof expected !== 'string' || JSON.stringify(item) !== expected) throw Error('事项已变化，请重新打开安排时间，避免覆盖新修改。');
      if (isComplete(item, item.anchor.type === 'weekly' ? slot.occurrenceDate : today())) throw Error('这项或这次事项已完成，请先恢复完成状态。');
      if (slot.phaseId && item.phases.find(phase => phase.id === slot.phaseId)?.done) throw Error('该阶段已完成，请选择其他阶段。');
      if ((item.executionSlots || []).some(same)) throw Error('相同执行时段已存在，请直接编辑原安排。');
      const next = validateItem({ ...item, executionSlots: [...(item.executionSlots || []), slot], updatedAt: new Date().toISOString() });
      return commit(ref.collection, next);
    },
    // 拖动与 Alt↑↓ 只平移时间，不重建事项：锚点、标签、阶段和来源都原样留下。
    // move 只能给一种：{ slots:[{id,start,end}] } 挪执行时段，{ anchor:{start,end} } 挪事件本身。
    reschedule(ref, move, { expected, date = today() } = {}) {
      const item = get(ref);
      if (typeof expected !== 'string' || JSON.stringify(item) !== expected) throw Error('事项已变化，请刷新后再挪动。');
      const slots = Array.isArray(move?.slots) ? move.slots : null, anchor = move?.anchor && typeof move.anchor === 'object' ? move.anchor : null;
      if (Boolean(slots?.length) === Boolean(anchor)) throw Error('没有可挪动的时段，或同时指定了两处安排。');
      weekdayOf(date);
      const at = new Date().toISOString(), sameDay = stamp => itemTimeParts(stamp).date === date;
      const shift = (old, next) => {
        if (typeof next?.start !== 'string' || typeof next?.end !== 'string') throw Error('挪动后的时段不完整。');
        if (!sameDay(next.start) || !sameDay(next.end)) throw Error('只能把安排挪到同一天之内。');
        if (Date.parse(next.end) - Date.parse(next.start) !== Date.parse(old.end) - Date.parse(old.start)) throw Error('拖动只能平移时段，不能改变时长。');
        return { start: next.start, end: next.end };
      };
      if (anchor) {
        if (item.anchor.type !== 'absolute') throw Error('只有当天时段或考试可以整体挪动。');
        if (isComplete(item, date)) throw Error('这项已完成，请先恢复完成状态再挪动。');
        const next = shift(item.anchor, anchor);
        return commit(ref.collection, validateItem({ ...item, anchor: { ...item.anchor, ...next }, updatedAt: at }));
      }
      const nextSlots = item.executionSlots.map(slot => {
        const target = slots.find(entry => entry?.id === slot.id);
        return target ? { ...slot, ...shift(slot, target), updatedAt: at } : slot;
      });
      if (slots.some(entry => !item.executionSlots.some(slot => slot.id === entry?.id))) throw Error('要挪动的执行时段已不存在，请刷新后再试。');
      for (const slot of item.executionSlots.filter(old => slots.some(entry => entry?.id === old.id))) {
        if (isComplete(item, item.anchor.type === 'weekly' ? slot.occurrenceDate : date)) throw Error('这项或这次事项已完成，请先恢复完成状态再挪动。');
      }
      return commit(ref.collection, validateItem({ ...item, executionSlots: nextSlots, updatedAt: at }));
    },
    toggle(ref, date = today()) { const item = get(ref); return commit(ref.collection, toggleItem(item, date)); },
    setPhase(ref, phaseId, done) {
      const item = get(ref);
      if (typeof done !== 'boolean' || !item.phases.some(phase => phase.id === phaseId)) throw Error('阶段已不存在或状态无效，请刷新后重试。');
      const at = new Date().toISOString();
      return commit(ref.collection, { ...item, updatedAt: at, phases: item.phases.map(phase => phase.id === phaseId ? { ...phase, done, updatedAt: at } : phase) });
    },
    remove(ref) { return commit(ref.collection, get(ref), true); },
  };
}
