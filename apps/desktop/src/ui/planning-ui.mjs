import {designIcon} from './design-icons.mjs';
import { createItemScheduleUI } from './item-schedule-ui.mjs';
import { createPageMotion } from './page-motion.mjs';
import { createCourseOverlay } from '../features/courses/course-overlay.mjs';
import { typeOf, planTypes, describeItem, isComplete, isOverdue, sortItems, itemTimeParts, describeExecutionSlot } from '../features/tasks/planning.mjs';
import { today } from '../../../../shared/packages/core/src/semester-calendar.mjs';

import { escapeHtml as escape } from './ui-text.mjs';
export function createPlanningUI({ plansPanel, items, enabled = () => true, feedback, onChange, bindings, onScheduled = () => {}, onOpenSource = () => {} }) {
  const listen = (target,...args) => bindings ? bindings.listen(target,...args) : target?.addEventListener(...args);
  const motion = createPageMotion(undefined, 'desktop-planning-change');
  let editing = null, filter = 'all', pendingOrigin = null;
  let compact = true, grouping = 'type', completedOpen = false;
  const filters = { all: '全部', todo: '待办', event: '事件 / 考试', range: '阶段计划', weekly: '重复', completed: '已完成' };
  const hints = { deadline: '记录最晚完成日期，可精确到几点几分。', longterm: '暂时不设日期，保留在清单里。', event: '当天有明确起止时间的事件或考试；填写日期及起止时间，地点和准备材料可写在备注中。', allDay: '只指定日期，不占用具体时段。', range: '在一段日期内推进，可以细分阶段；具体时段与完成期限分别保存。', weekly: '选择重复星期；每次的完成状态独立记录。' };
  plansPanel.innerHTML = `<div class="intro desktop-page-head"><div><h1>事项</h1><p>把要完成的事与时间安排放在一起，按需要设置期限、时段或阶段。</p></div><button id="desktop-add-plan" class="primary" type="button">添加事项</button></div>
    <section class="panel desktop-items-panel"><div class="desktop-list-toolbar"><div class="desktop-filter-buttons" aria-label="事项分类">${Object.entries(filters).map(([key, label]) => `<button type="button" class="secondary" data-item-filter="${key}" aria-pressed="${key === 'all'}">${label}</button>`).join('')}</div><span id="desktop-plan-total" role="status"></span></div><div class="desktop-item-browse" aria-label="事项阅览"><div class="desktop-browse-set" role="group" aria-label="显示"><span class="desktop-browse-label">显示</span><div class="desktop-browse-options"><button type="button" class="secondary" data-item-density="compact">紧凑</button><button type="button" class="secondary" data-item-density="detail">宽松</button></div></div><div class="desktop-browse-set" role="group" aria-label="分组"><span class="desktop-browse-label">分组</span><div class="desktop-browse-options"><button type="button" class="secondary" data-item-group="type">按类型</button><button type="button" class="secondary" data-item-group="owner">按归属</button></div></div></div><div id="desktop-plan-list" class="desktop-list"></div></section>
    <form id="desktop-plan-form" class="panel desktop-item-editor" hidden><div class="panel-head"><h2 id="desktop-plan-form-title">添加事项</h2><button id="desktop-close-plan" type="button" class="icon-button" aria-label="关闭事项编辑"><svg viewBox="0 0 24 24" class="desktop-icon" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div>
      <div class="desktop-item-fields"><label class="wide">事项名称<input name="title" required maxlength="160" placeholder="例如：完成作业、课程考试或项目讨论" /></label><label class="wide">时间安排<select name="type" aria-describedby="desktop-item-type-hint">${Object.entries(planTypes).map(([key, title]) => `<option value="${key}">${title}</option>`).join('')}</select><small id="desktop-item-type-hint"></small></label>
      <fieldset data-plan-field="dates"><label><span id="desktop-plan-date-label">截止日期</span><input name="date" type="date" /></label><label data-plan-field="endDate">结束日期<input name="endDate" type="date" /></label></fieldset>
      <label data-plan-field="timed" class="desktop-checkbox-label"><input name="timed" type="checkbox" />指定具体时段</label>
      <fieldset data-plan-field="times"><label><span id="desktop-plan-time-label">开始时间</span><input name="startTime" type="time" /></label><label data-plan-field="endTime">结束时间<input name="endTime" type="time" /></label></fieldset>
      <fieldset data-plan-field="weekly" class="wide"><legend>每周重复</legend><div class="desktop-weekday-choices">${[...'一二三四五六日'].map((day, i) => `<label><input name="weekdays" type="checkbox" value="${i + 1}" />周${day}</label>`).join('')}</div><label>重复结束日期（可选）<input name="until" type="date" /></label></fieldset>
      <fieldset data-plan-field="deadline" class="wide desktop-secondary-fields"><legend>完成期限（可选）</legend><p>执行区间与最后完成时间分别保存。</p><div class="desktop-field-pair"><label>截止日期<input name="deadlineDate" type="date" /></label><label>截止时间<input name="deadlineTime" type="time" /></label></div></fieldset>
      <label class="wide">备注<textarea name="note" rows="2" maxlength="4000" placeholder="目标、地点或准备材料（可选）"></textarea></label></div>
      <section data-plan-field="phases" class="desktop-phase-editor"><div class="desktop-section-head"><div><h3>阶段任务</h3><p>可不设日期；填写日期时必须位于计划区间内。</p></div><button type="button" id="desktop-add-phase" class="secondary">添加阶段</button></div><div id="desktop-phase-rows"></div></section>
      <p role="alert" class="desktop-form-error" hidden></p><div class="desktop-form-actions"><button id="desktop-cancel-plan" type="button" class="secondary">取消</button><button type="submit" class="primary">保存事项</button></div></form>`;
  const form = plansPanel.querySelector('#desktop-plan-form'), phaseRows = plansPanel.querySelector('#desktop-phase-rows');
  const context=document.createElement('label');context.className='wide';context.innerHTML='所属对象（可选）<select name="objectId"></select><button type="button" class="secondary" id="desktop-item-open-object" hidden>查看对象全貌</button>';
  form.querySelector('.desktop-item-fields').append(context);
  context.insertAdjacentHTML('beforebegin', '<label class="wide">目标：为什么做<textarea name="goal" rows="2" maxlength="4000" placeholder="例如：掌握本周积分方法"></textarea></label><label class="wide">完成标准：怎样算做好<textarea name="completionCriteria" rows="2" maxlength="4000" placeholder="例如：完成第 3 章并检查错题，提交 PDF"></textarea></label><p class="wide desktop-section-copy" id="desktop-item-course-origin" hidden></p>');
  const slotsSection = document.createElement('section'); slotsSection.className = 'desktop-slot-editor';
  slotsSection.innerHTML = '<div class="desktop-section-head"><div><h3>执行安排（可选）</h3><p>时段与截止分别保存。阶段安排可选择所属阶段；重复事项需填写原定日期，只调整那一次的投入时间，不改整组规则。</p></div><button type="button" class="secondary" id="desktop-add-slot">添加时段</button></div><div id="desktop-slot-rows"></div>';
  form.querySelector('.desktop-form-error').before(slotsSection);
  const slotRows = slotsSection.querySelector('#desktop-slot-rows');
  const sourceButton = document.createElement('button'); sourceButton.type = 'button'; sourceButton.className = 'secondary'; sourceButton.id = 'desktop-item-open-source'; sourceButton.textContent = '返回原笔记'; sourceButton.hidden = true;
  form.querySelector('.desktop-form-actions').prepend(sourceButton);
  const slotRow = (slot = {}) => {
    const row = document.createElement('div'); row.className = 'desktop-slot-row'; row._slot = slot;
    const start = slot.start ? itemTimeParts(slot.start) : { date: today(), time: '19:00' }, end = slot.end ? itemTimeParts(slot.end) : { date: start.date, time: '20:00' };
    row.innerHTML = `<label class="wide">这段时间做什么<input data-slot-field="label" maxlength="160" value="${escape(slot.label || '')}" placeholder="例如：做题、检查或提交（可不填）" /></label><label>开始日期<input data-slot-field="startDate" type="date" value="${start.date}" required /></label><label>开始时间<input data-slot-field="startTime" type="time" value="${start.time}" required /></label><label>结束日期<input data-slot-field="endDate" type="date" value="${end.date}" required /></label><label>结束时间<input data-slot-field="endTime" type="time" value="${end.time}" required /></label><button type="button" class="secondary" data-remove-slot>移除这段</button>`;
    slotRows.append(row); return row;
  };
  const syncSlotContexts = () => {
    const type = form.elements.type.value;
    for (const row of slotRows.children) {
      let fields = row.querySelector('.desktop-slot-context');
      if (!fields) { fields = document.createElement('div'); fields.className = 'wide desktop-slot-context'; fields.innerHTML = '<label data-slot-phase>所属阶段<select data-slot-field="phaseId"></select></label><label data-slot-occurrence>原定重复日期（只安排本次）<input type="date" data-slot-field="occurrenceDate" /></label>'; row.prepend(fields); fields.querySelector('input').value = row._slot.occurrenceDate || form.elements.date.value || today(); }
      const select = fields.querySelector('select'), previous = select.options.length ? select.value : row._slot.phaseId || '';
      select.innerHTML = '<option value="">整体事项</option>' + [...phaseRows.children].map(phase => `<option value="${escape(phase.dataset.phaseId)}">${escape(phase.querySelector('[data-phase-field="title"]').value || '未命名阶段')}</option>`).join('');
      if (previous && ![...select.options].some(option => option.value === previous)) select.insertAdjacentHTML('beforeend', `<option value="${escape(previous)}">原阶段已移除，请重新选择</option>`);
      select.value = previous;
      fields.querySelector('[data-slot-phase]').hidden = type !== 'range';
      fields.querySelector('[data-slot-occurrence]').hidden = type !== 'weekly';
      fields.querySelector('input').required = type === 'weekly';
    }
  };
  let originalOwner='';
  const errorText = text => { const message = form.querySelector('[role="alert"]'); message.textContent = text; message.hidden = !text; };
  const overlay = createCourseOverlay({ bindings, surface: plansPanel.closest('main'), main: plansPanel.closest('main'), panels: [form], id: 'desktop-plan-dialog', fitViewport: true, onClose: () => { editing = null; } });
  const phaseRow = (phase = {}) => {
    const row = document.createElement('div'); row.className = 'desktop-phase-row'; row.dataset.phaseId = phase.id || `phase_${crypto.randomUUID()}`; row._phase = { ...phase, id: row.dataset.phaseId };
    row.innerHTML = `<label>阶段名称<input data-phase-field="title" required maxlength="160" value="${escape(phase.title)}" /></label><label>开始日期<input data-phase-field="startDate" type="date" value="${escape(phase.startDate)}" /></label><label>结束日期<input data-phase-field="endDate" type="date" value="${escape(phase.endDate)}" /></label><button type="button" class="secondary danger-button" data-remove-phase>移除</button>`;
    phaseRows.append(row); return row;
  };
  const syncFields = () => {
    const type = form.elements.type.value, timed = form.elements.timed.checked, event = type === 'event';
    // Preserve overnight events from older backups, including their end date.
    const crossDay = event && editing?.anchor.type === 'absolute' && itemTimeParts(editing.anchor.start).date !== itemTimeParts(editing.anchor.end).date;
    const show = { dates: type !== 'longterm', endDate: type === 'range' || crossDay, timed: ['range', 'weekly'].includes(type), times: type === 'deadline' || event || timed && ['range', 'weekly'].includes(type), endTime: type !== 'deadline', weekly: type === 'weekly', deadline: ['range', 'event', 'allDay', 'weekly'].includes(type), phases: type === 'range' };
    for (const [key, visible] of Object.entries(show)) form.querySelector(`[data-plan-field="${key}"]`).hidden = !visible;
    form.querySelectorAll('input,select,textarea').forEach(input => { input.disabled = !!input.closest('[hidden]'); });
    form.elements.date.required = type !== 'longterm'; form.elements.endDate.required = show.endDate;
    form.elements.startTime.required = event || timed && ['range', 'weekly'].includes(type); form.elements.endTime.required = form.elements.startTime.required;
    form.querySelector('#desktop-plan-date-label').textContent = type === 'deadline' ? '截止日期' : ['event', 'allDay'].includes(type) ? '日期' : '开始日期';
    form.querySelector('#desktop-plan-time-label').textContent = type === 'deadline' ? '截止时间（可选）' : '开始时间';
    form.querySelector('#desktop-item-type-hint').textContent = hints[type];
    syncSlotContexts();
    slotsSection.querySelectorAll('input,select').forEach(input => { input.disabled = !!input.closest('[hidden]'); });
  };
  const open = (item = null, date = '', preferredType, objectId = '', origin = null) => {
    if (item) item = items.get({ collection: item.kind, id: item.id });
    editing = item; pendingOrigin = item?.courseOrigin || origin; form.hidden = false; form.reset(); phaseRows.replaceChildren(); slotRows.replaceChildren(); errorText('');
    const a = item?.anchor, f = form.elements, start = a?.type === 'absolute' ? itemTimeParts(a.start) : null, end = a?.type === 'absolute' ? itemTimeParts(a.end) : null;
    f.title.value = item?.title || ''; f.type.value = item ? typeOf(item) : preferredType || 'deadline';
    f.date.value = start?.date || a?.date || a?.start || a?.startDate || date || (preferredType === 'longterm' ? '' : today());
    f.endDate.value = end?.date || a?.end || f.date.value;
    f.timed.checked = !!(a?.startTime || start);
    f.startTime.value = start?.time || a?.time || a?.startTime || ''; f.endTime.value = end?.time || a?.endTime || '';
    f.until.value = a?.until || ''; f.deadlineDate.value = item?.deadline?.date || ''; f.deadlineTime.value = item?.deadline?.time || ''; f.note.value = item?.note || '';
    form.querySelectorAll('[name="weekdays"]').forEach(input => { input.checked = (a?.weekdays || [1]).includes(Number(input.value)); });
    for (const phase of item?.phases || []) phaseRow(phase);
    for (const slot of item?.executionSlots || []) slotRow(slot);
    f.goal.value = item?.goal || ''; f.completionCriteria.value = item?.completionCriteria || '';
    const originCopy = form.querySelector('#desktop-item-course-origin'); originCopy.hidden = !pendingOrigin;
    if (pendingOrigin) { const state = items.courseContext(pendingOrigin); originCopy.textContent = `布置来源：${pendingOrigin.title} · 原课次 ${pendingOrigin.originalDate}。${state?.status === 'found' ? state.entries.some(entry => entry.isMovedIn) ? '本次已调课，作业截止独立保留。' : state.entries[0]?.status === 'cancelled' ? '本次已停课，原任务保留。' : '任务与课程时间独立。' : '原课次已变化、移除或功能不可用；来源记录仍保留。'}`; }
    let courseBack = form.querySelector('#desktop-item-open-course');
    if (!courseBack) { courseBack = document.createElement('button'); courseBack.id = 'desktop-item-open-course'; courseBack.type = 'button'; courseBack.className = 'secondary'; courseBack.textContent = '返回布置课次'; form.querySelector('.desktop-form-actions').prepend(courseBack); listen(courseBack, 'click', () => { try { const state = items.courseContext(pendingOrigin); if (!['found', 'changed'].includes(state?.status)) throw Error('原课程已删除、隐藏或关闭，来源文字已保留。'); onOpenSource({ collection: 'courseEntry', containerId: pendingOrigin.tableId, id: pendingOrigin.courseId }, { date: pendingOrigin.originalDate }); } catch (error) { errorText(error.message); } }); }
    courseBack.hidden = !pendingOrigin;
    sourceButton.hidden = !item?.sourceRef; sourceButton.disabled = !enabled('notes');
    form.querySelector('#desktop-plan-form-title').textContent = item ? '编辑事项' : '添加事项';
    const state=items.context(item?{collection:item.kind,id:item.id}:null);
    originalOwner=state.owner;
    const available=state.objects;
    f.objectId.innerHTML='<option value="">独立事项 · 暂不关联</option>'+available.map(o=>`<option value="${escape(o.id)}">${escape(o.title)}${o.status==='archived'?'（已归档）':''}</option>`).join('');
    if(originalOwner&&!available.some(o=>o.id===originalOwner))f.objectId.insertAdjacentHTML('beforeend',`<option value="${escape(originalOwner)}">原归属暂不可见（保留）</option>`);
    f.objectId.value=objectId||originalOwner;context.hidden=!enabled('objects');
    const back=form.querySelector('#desktop-item-open-object');back.hidden=!originalOwner||!enabled('objects');back.dataset.openObject=originalOwner;
    // 经纬下旧列表整页隐藏，只有真正在屏幕上的入口才配当回焦目标；否则交回触发点击的元素。
    const entrance = [...plansPanel.querySelectorAll('[data-item-action="edit"]')].find(button => button.dataset.id === item?.id && button.dataset.kind === item?.kind) || plansPanel.querySelector('#desktop-add-plan');
    syncFields(); overlay.show(form, { labelledBy: 'desktop-plan-form-title', focus: f.title, returnFocus: entrance?.getClientRects().length ? entrance : undefined });
  };
  listen(form,'change', event => { if (['type', 'timed'].includes(event.target.name)) { syncFields(); motion(form); } });
  listen(plansPanel.querySelector('#desktop-add-plan'),'click', () => open(null, '', enabled('tasks') ? 'deadline' : 'event'));
  // 表单会被搬进公共弹层，取消/关闭/加阶段只能按表单内引用查找。
  for (const id of ['desktop-cancel-plan', 'desktop-close-plan']) listen(form.querySelector(`#${id}`),'click', () => overlay.close());
  listen(form.querySelector('#desktop-add-phase'),'click', () => { const row = phaseRow(); syncFields(); row.querySelector('input').focus(); });
  listen(phaseRows,'click', event => { event.target.closest('[data-remove-phase]')?.closest('.desktop-phase-row').remove(); syncSlotContexts(); });
  listen(phaseRows,'input', syncSlotContexts);
  listen(slotsSection.querySelector('#desktop-add-slot'), 'click', () => { const row = slotRow(); syncFields(); row.querySelector('input:not(:disabled)').focus(); });
  listen(slotRows, 'click', event => { event.target.closest('[data-remove-slot]')?.closest('.desktop-slot-row').remove(); syncFields(); });
  listen(sourceButton, 'click', () => { try { onOpenSource(editing.sourceRef); } catch (error) { errorText(error.message); } });
  listen(form,'submit', event => {
    event.preventDefault(); errorText('');
    try {
      const f = form.elements, type = f.type.value;
      if (type !== 'range' && phaseRows.children.length) throw Error('此事项已有阶段，请先在阶段计划类型中移除阶段，再更改时间安排。');
      const fields = { type, title: f.title.value, date: f.date.value, endDate: f.endDate.disabled ? f.date.value : f.endDate.value, startTime: f.startTime.disabled ? '' : f.startTime.value, endTime: f.endTime.value, timed: type === 'event' || !f.timed.disabled && f.timed.checked, weekdays: [...form.querySelectorAll('[name="weekdays"]:checked')].map(input => Number(input.value)), until: f.until.value, deadlineDate: f.deadlineDate.disabled ? '' : f.deadlineDate.value, deadlineTime: f.deadlineTime.disabled ? '' : f.deadlineTime.value, note: f.note.value, phases: [...phaseRows.children].map(row => ({ ...row._phase, ...Object.fromEntries([...row.querySelectorAll('[data-phase-field]')].map(input => [input.dataset.phaseField, input.value])) })) };
      if (slotRows.children.length || editing?.executionSlots !== undefined) fields.executionSlots = [...slotRows.children].map(row => {
        const values = Object.fromEntries([...row.querySelectorAll('[data-slot-field]')].map(input => [input.dataset.slotField, input.value]));
        const slot = { ...row._slot, label: values.label, start: `${values.startDate}T${values.startTime}:00+08:00`, end: `${values.endDate}T${values.endTime}:00+08:00` };
        delete slot.phaseId; delete slot.occurrenceDate;
        if (type === 'range' && values.phaseId) slot.phaseId = values.phaseId;
        if (type === 'weekly') slot.occurrenceDate = values.occurrenceDate;
        return slot;
      });
      fields.goal = f.goal.value; fields.completionCriteria = f.completionCriteria.value;
      items.save(fields, { ref: editing ? { collection: editing.kind, id: editing.id } : null, objectId: f.objectId.value, originalOwner, courseOrigin: pendingOrigin });
      overlay.close(); refresh(); feedback('事项及归属已保存，日历中的时间安排已同步更新。', 'success');
    } catch (error) { errorText(error.message); }
  });
  const row = item => {
    const complete = isComplete(item, today()), over = isOverdue(item, today(), new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()));
    const attrs = action => `data-item-action="${action}" data-kind="${item.kind}" data-id="${escape(item.id)}" data-${item.kind}-${action}="${escape(item.id)}"`;
    const state=items.context({collection:item.kind,id:item.id}),object=state.objects.find(o=>o.id===state.owner);
    const contextButton=object&&enabled('objects')?`<button type="button" class="desktop-object-context" data-open-object="${escape(object.id)}">所属：${escape(object.title)}${object.status==='archived'?' · 已归档':''}</button>`:'';
    if (compact) return `<article class="desktop-planning-item desktop-compact-row ${complete?'is-done':''}" data-item-id="${escape(item.id)}" data-kind="${item.kind}"><button type="button" role="checkbox" aria-checked="${complete}" aria-label="${complete?'恢复':'完成'}${escape(item.title)}" class="desktop-check" ${attrs('toggle')}>${complete?designIcon('check'):''}</button><div class="desktop-compact-copy"><a href="#" class="desktop-item-open" data-item-action="edit" data-kind="${item.kind}" data-id="${escape(item.id)}" data-${item.kind}-edit="${escape(item.id)}"><strong>${escape(item.title)}</strong></a><p><span class="${over?'is-overdue':''}">${over?'已逾期 · ':''}${escape(describeItem(item))}</span>${item.executionSlots?.length?` · ${item.executionSlots.length} 段执行`:''}</p></div>${grouping==='owner'?'':`<span class="desktop-compact-owner">${contextButton||'无归属'}</span>`}</article>`;
    return `<article class="desktop-planning-item ${complete ? 'is-done' : ''}" data-item-id="${escape(item.id)}" data-kind="${item.kind}"><div class="desktop-list-item"><button type="button" role="checkbox" aria-checked="${complete}" aria-label="${complete ? '恢复' : '完成'}${escape(item.title)}${item.anchor.type === 'weekly' ? '（本次）' : ''}" class="desktop-check" ${attrs('toggle')}>${complete ? designIcon('check') : ''}</button><div><div class="desktop-item-title"><a href="#" class="desktop-item-open" data-item-action="edit" data-kind="${item.kind}" data-id="${escape(item.id)}" data-${item.kind}-edit="${escape(item.id)}"><strong>${escape(item.title)}</strong></a><span class="desktop-item-type ${over ? 'is-overdue' : ''}">${over ? '已逾期' : planTypes[typeOf(item)]}</span></div><small>${escape(describeItem(item))}</small>${contextButton}${item.goal?`<p class="desktop-item-note"><strong>目标：</strong>${escape(item.goal)}</p>`:''}${item.completionCriteria?`<p class="desktop-item-note"><strong>完成标准：</strong>${escape(item.completionCriteria)}</p>`:''}${item.courseOrigin?`<small>布置来源：${escape(item.courseOrigin.title)} · ${escape(item.courseOrigin.originalDate)}</small>`:''}${item.executionSlots?.length ? `<ul class="desktop-execution-summary">${item.executionSlots.map(slot=>`<li>${escape(describeExecutionSlot(slot))}</li>`).join('')}</ul>` : ''}${item.note ? `<p class="desktop-item-note">${escape(item.note)}</p>` : ''}${item.phases.length ? `<small>${item.phases.filter(p => p.done).length} / ${item.phases.length} 阶段已完成</small>` : ''}</div><button class="secondary" type="button" ${attrs('edit')}>编辑</button><button class="desktop-inline-delete" type="button" ${attrs('delete')} aria-label="删除${escape(item.title)}">删除</button></div>${item.phases.length ? `<details class="desktop-item-phases" open><summary>阶段任务</summary>${item.phases.map(phase => `<label><input type="checkbox" data-phase-toggle="${escape(phase.id)}" data-item-id="${escape(item.id)}" data-kind="${item.kind}" ${phase.done ? 'checked' : ''} /><span class="${phase.done ? 'is-phase-done' : ''}">${escape(phase.title)}<small>${phase.startDate ? `${escape(phase.startDate)} — ${escape(phase.endDate)}` : '跟随计划区间 · 未单独设日期'}</small></span></label>`).join('')}</details>` : ''}</article>`;
  };
  function render() {
    const surface = plansPanel.closest('main'), scroll = surface?.scrollTop || 0;
    const all = sortItems(enabled('items') ? items.list() : [], today());
    const done = all.filter(item => isComplete(item, today())), active = all.filter(item => !isComplete(item, today()));
    const groupOf = item => ['deadline', 'longterm'].includes(typeOf(item)) ? 'todo' : ['event', 'allDay'].includes(typeOf(item)) ? 'event' : typeOf(item);
    const visible = filter === 'completed' ? done : active.filter(item => filter === 'all' || groupOf(item) === filter);
    const group = (label, items) => items.length ? `<section class="desktop-item-group"><h2 class="desktop-list-heading">${escape(label)} · ${items.length}</h2>${items.map(row).join('')}</section>` : '';
    plansPanel.querySelector('#desktop-plan-total').textContent = `${active.length} 项未完成 · ${done.length} 项已完成`;
    plansPanel.querySelectorAll('[data-item-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.itemFilter === filter)));
    const grouped = records => {
      if (grouping === 'type') return Object.entries(filters).filter(([key]) => !['all', 'completed'].includes(key)).map(([key,label]) => group(label,records.filter(item=>groupOf(item)===key))).join('');
      const groups = new Map();
      for (const item of records) {
        const context = items.context({collection:item.kind,id:item.id});
        const key = context.owner || '';
        if (!groups.has(key)) groups.set(key,{title:context.objects.find(o=>o.id===key)?.title || (key?'归属暂不可用':'无归属'),items:[]});
        groups.get(key).items.push(item);
      }
      return [...groups.values()].map(value=>group(value.title,value.items)).join('');
    };
    plansPanel.querySelectorAll('[data-item-density]').forEach(button=>button.setAttribute('aria-pressed',String((button.dataset.itemDensity==='compact')===compact)));
    plansPanel.querySelectorAll('[data-item-group]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.itemGroup===grouping)));
    const list = plansPanel.querySelector('#desktop-plan-list');
    list.classList.toggle('is-compact',compact);
    list.classList.toggle('is-by-owner',grouping==='owner');
    list.innerHTML = (filter==='completed' ? grouped(done) : grouped(visible)) + (filter==='all' ? `<button type="button" class="secondary desktop-completed-toggle" data-item-completed aria-expanded="${completedOpen}">${completedOpen?'收起':'展开'}已完成 · ${done.length}</button>`+(completedOpen?grouped(done):'') : '') || '<p class="empty">这里还没有事项。</p>';
    if (surface) surface.scrollTop = scroll;
  }
  function refresh() { render(); onChange(); }
  listen(plansPanel,'click', event => {
    const density = event.target.closest('[data-item-density]'), groupingButton = event.target.closest('[data-item-group]'), completed = event.target.closest('[data-item-completed]');
    if (density || groupingButton || completed) {
      if (density) compact = density.dataset.itemDensity === 'compact';
      if (groupingButton) grouping = groupingButton.dataset.itemGroup;
      if (completed) completedOpen = !completedOpen;
      render();
      (completed ? plansPanel.querySelector('[data-item-completed]') : density || groupingButton)?.focus({preventScroll:true});
      return;
    }
    const selection = event.target.closest('[data-item-filter]'); if (selection) { filter = selection.dataset.itemFilter; render(); motion(plansPanel.querySelector('#desktop-plan-list')); return; }
    const button = event.target.closest('[data-item-action]'); if (!button) return;
    event.preventDefault();
    const { kind, id, itemAction: action } = button.dataset, ref = { collection: kind, id };
    try {
      const item = items.get(ref);
      if (action === 'edit') { open(item); return; }
      if (action === 'toggle') items.toggle(ref, today()); else items.remove(ref);
      refresh();
      const next = [...plansPanel.querySelectorAll('[data-item-action]')].find(node=>node.dataset.id===id&&node.dataset.kind===kind&&node.dataset.itemAction===action);
      (next || plansPanel.querySelector('[data-item-completed]') || plansPanel.querySelector('[data-item-filter]'))?.focus({preventScroll:true});
      feedback(action === 'delete' ? `已删除「${item.title}」。` : '完成状态已更新。', 'success');
    } catch (error) { feedback(error.message, 'error'); }
  });
  listen(plansPanel,'change', event => {
    const input = event.target.closest('[data-phase-toggle]'); if (!input) return;
    try {
      items.setPhase({ collection: input.dataset.kind, id: input.dataset.itemId }, input.dataset.phaseToggle, input.checked);
      refresh(); feedback('阶段完成状态已保存。', 'success');
    } catch (error) { input.checked = !input.checked; feedback(error.message, 'error'); }
  });
  const scheduleUI = createItemScheduleUI({ main: plansPanel.closest('main'), items, bindings, feedback, onSave: ref => { onScheduled(ref); refresh(); } });
  return { render, openSchedule: scheduleUI.open, openItem: (kind, id, date, type,objectId,origin) => { const item = id ? items.get({ collection: kind, id }) : null; open(item, date, type || (kind === 'task' ? 'deadline' : 'event'),objectId,origin); }, resetEditors: () => { scheduleUI.close(); overlay.close({ restoreFocus: false }); form.hidden = true; editing = null; pendingOrigin = null; } };
}
