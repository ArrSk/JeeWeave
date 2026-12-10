(() => {
  'use strict'
  const $ = (selector, parent = document) => parent.querySelector(selector)
  const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  const initial = () => ({plugins:{today:true,course:true,tasks:true,assistant:false},tasks:[
    {id:'english-essay',title:'英语作文',course:'english',due:'2026-11-27',method:'批改网提交',note:'根据课堂讨论完成初稿，核对论点和例子。'},
    {id:'listening',title:'听力练习 · 累计 120 分钟',course:'english',due:'',method:'学习 App',note:'在课程指定的 App 内完成。'},
    {id:'lab',title:'整理实验报告',course:'',due:'2026-11-25',method:'教学平台提交',note:'补齐数据表和结论。'}
  ]})
  const storageKey = 'jeeweave.workbench.prototype.20261123.v1'
  function readState() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey))
      if (stored && Array.isArray(stored.tasks) && typeof stored.plugins?.tasks === 'boolean' && typeof stored.plugins?.assistant === 'boolean') return {...stored,plugins:{...initial().plugins,...stored.plugins}}
    } catch { /* demo can run without local storage */ }
    return initial()
  }
  let state = readState(), page = 'today', editing = null, pending = null, highlight = '', feedbackTimer
  const content = $('#content'), form = $('#edit-form'), editor = $('#editor'), palette = $('#palette'), preview = $('#preview')
  const names = {today:'今天',course:'课表',tasks:'事项',plugins:'功能管理'}
  const courseName = key => key === 'english' ? state.plugins.course ? '大学英语' : '已关联课程' : '独立事项'
  const dateLabel = value => {
    if (!value) return '截止待补充'
    const date = new Date(`${value}T00:00:00`)
    return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'short'}).format(date) : '截止待补充'
  }
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value
  const getTask = id => state.tasks.find(task => task.id === id)
  function saveState() {
    try { localStorage.setItem(storageKey,JSON.stringify(state)); return true } catch { return false }
  }
  function feedback(message, undo) {
    const toast = $('#feedback')
    clearTimeout(feedbackTimer)
    toast.innerHTML = `${icon('check')}<span>${escape(message)}</span>${undo ? '<button type="button">撤销</button>' : ''}`
    if (undo) $('button',toast).addEventListener('click',undo,{once:true})
    toast.hidden = false
    feedbackTimer = setTimeout(() => { toast.hidden = true },undo ? 6500 : 3600)
  }
  function item(task) {
    const secondary = [courseName(task.course),dateLabel(task.due),task.method].filter(Boolean).join(' · ')
    return `<button type="button" class="item-link${task.id === highlight ? ' fresh' : ''}" data-edit="${escape(task.id)}"><span><strong>${escape(task.title)}</strong><small>${escape(secondary)}</small></span>${icon('right')}</button>`
  }
  const itemList = tasks => tasks.length ? `<div class="simple-list">${tasks.map(item).join('')}</div>` : '<div class="empty"><p>还没有事项。</p><button class="button" type="button" data-new>记一件事</button></div>'
  const title = (heading,note) => `<header class="view-header"><h1>${heading}</h1><p>${note}</p></header>`
  const classButton = `<button type="button" class="item-link" data-page="course"><span><strong>大学英语</strong><small>10:00–11:40 · 班级课表</small></span>${icon('right')}</button>`
  function renderToday() {
    const tasks = state.plugins.tasks ? [...state.tasks].sort((a,b) => (a.due||'9999').localeCompare(b.due||'9999')) : []
    const soon = tasks.filter(task => task.due), missing = tasks.filter(task => !task.due || !task.method)
    const nearby = soon.slice(0,4).map(task => `<div class="agenda-row"><span class="deadline-label">截止</span><i class="agenda-dot" aria-hidden="true"></i>${item(task)}</div>`).join('')
    content.innerHTML = `<header class="day-heading"><p class="date-line"><i aria-hidden="true"></i><time datetime="2026-11-23">11 月 23 日</time> 周一 · 示例课表</p><h1>今天</h1><p class="day-note">${state.plugins.tasks ? `<strong>${missing.length} 项</strong> 待补充 <span>·</span> <strong>${soon.length} 项</strong> 有截止日期` : '事项已停用，可在功能管理重新开启。'}</p></header>
      <div class="dashboard"><section aria-labelledby="day-heading"><div class="section-head"><h2 id="day-heading">时间线</h2><span>课程与截止</span></div><div class="agenda">${state.plugins.course ? `<div class="agenda-row has-event"><time datetime="10:00">10:00</time><i class="agenda-dot" aria-hidden="true"></i>${classButton}</div>` : ''}${nearby}</div>${state.plugins.tasks ? (soon.length > 4 ? '<button type="button" class="light-link" data-page="tasks">查看全部事项</button>' : '') : '<p class="empty">需要继续查看作业？<br><button class="button" type="button" data-page="plugins">打开功能管理</button></p>'}</section>
      <aside class="panel" aria-label="课程与待补充事项">${state.plugins.course ? `<div class="section-head"><h2>本次课</h2><span>第 12 周</span></div><div class="class-highlight"><p>周一 · 第 3–4 节</p>${classButton}</div>` : ''}${state.plugins.tasks ? `<div class="section-head"><h2>待补充</h2><span>${missing.length} 项</span></div>${missing.length ? itemList(missing.slice(0,3)) : '<p class="empty">所有事项的日期和提交方式都已补齐。</p>'}` : ''}<button class="light-link" type="button" data-page="plugins">${state.plugins.assistant ? 'AI 已开启 · 管理功能' : 'AI 已关闭 · 管理功能'}</button></aside></div>`
  }
  function renderCourse() {
    const tasks = state.tasks.filter(task => task.course === 'english')
    content.innerHTML = `${title('大学英语','本次课 · 11 月 23 日 · 周一')}
      <div class="course-meta"><div><strong>第 3–4 节 · 10:00–11:40</strong><p>教学楼 A302 · 第 12 周</p></div>${state.plugins.tasks ? `<button class="button primary-button" type="button" data-new-course>${icon('plus')}记录本课作业</button>` : ''}</div>
      <section><div class="section-head"><h2>课后作业</h2>${state.plugins.tasks ? `<span>${tasks.length} 项</span>` : ''}</div>${state.plugins.tasks ? itemList(tasks) : '<div class="empty"><p>事项已停用，课程信息仍可查看。</p><button type="button" class="button" data-page="plugins">在功能管理启用事项</button></div>'}</section>`
  }
  function renderPlugins() {
    const entries = [['today','今天','查看课程与事项的时间线。','today'],['course','课表','查看课次，以及关联的作业。','book'],['tasks','事项','记录作业和待办。停用后隐藏事项入口，资料保留。','list'],['assistant','AI 助手','提供英语作业示例草稿。关闭后仍可填表和使用命令。','spark']]
    content.innerHTML = `${title('功能管理','选择你需要的能力。')}
      <section class="plugin-list" aria-label="功能开关">${entries.map(([key,name,desc,symbol]) => `<div class="plugin-row"><span class="module-icon">${icon(symbol)}</span><div><h2>${name}</h2><p>${desc}</p></div><button class="switch" type="button" role="switch" aria-label="${name}" aria-checked="${state.plugins[key]}" data-plugin="${key}"><span class="switch-track" aria-hidden="true"></span><span>${state.plugins[key] ? '开启' : '关闭'}</span></button></div>`).join('')}
      <div class="demo-controls">${state.plugins.assistant && state.plugins.tasks ? `<button type="button" class="button" data-sample>${icon('spark')}试用一条 AI 示例</button>` : ''}<button type="button" class="button" data-backup>备份</button><button type="button" class="button" data-restore>恢复备份</button><button type="button" class="button subtle" data-reset>恢复示例数据</button></div></section>`
  }
  function render() {
    if (page !== 'plugins' && !state.plugins[page]) page = ['today','course','tasks'].find(key => state.plugins[key]) || 'plugins'
    $('#crumb').textContent = names[page]
    document.querySelectorAll('[data-item-entry]').forEach(control => { control.hidden = !state.plugins.tasks })
    document.querySelectorAll('[data-course-entry]').forEach(control => { control.hidden = !state.plugins.course })
    document.querySelectorAll('[data-today-entry]').forEach(control => { control.hidden = !state.plugins.today })
    $('[data-command]').hidden = !state.plugins.tasks
    document.querySelectorAll('nav [data-page],.sidebar-bottom [data-page]').forEach(control => {
      if (control.dataset.page === page) control.setAttribute('aria-current','page')
      else control.removeAttribute('aria-current')
    })
    if (page === 'today') renderToday()
    else if (page === 'course') renderCourse()
    else if (page === 'plugins') renderPlugins()
    else content.innerHTML = `${title('事项','作业和日常待办。')}${itemList(state.tasks)}`
    highlight = ''
  }
  function navigate(next) {
    if (!Object.hasOwn(names,next)) return
    page = next;render();window.scrollTo(0,0);content.focus({preventScroll:true})
  }
  const fields = () => ({...Object.fromEntries(new FormData(form)),course:form.elements.course.value})
  function populate(values) {
    for (const key of ['title','course','due','method','note']) form.elements[key].value = values[key] ?? ''
  }
  function openEditor(task = {},fromSample = false) {
    if (!state.plugins.tasks) return
    editing = task.id ?? null
    populate(task)
    $('#editor-title').textContent = editing ? '编辑事项' : '新建事项'
    $('#editor-caption').textContent = fromSample ? '示例草稿，确认后才会保存。' : editing ? '修改会同步显示在今天和课程详情。' : '填写内容，保存到你的工作台。'
    $('#editor-error').hidden = true
    $('#code-region').hidden = true
    $('#toggle-code').setAttribute('aria-expanded','false')
    $('#toggle-code span').textContent = '编辑命令'
    form.elements.course.disabled = !state.plugins.course
    editor.showModal()
  }
  function draftText() {
    const value = fields()
    return JeeWeaveCommands.format(editing ? 'update' : 'create',editing ? {id:editing,...value} : value)
  }
  function parseCommand(text) {
    const result=JeeWeaveCommands.parse(text)
    if (result.args.course != null && !['','english'].includes(result.args.course)) throw Error('课程可填 english（大学英语），或留空。')
    if (Object.hasOwn(result.args,'object')) throw Error('这个工作台用 --course 选择课程。')
    return result
  }
  function cleanTask(values) {
    const cut = (key,max) => String(values[key] ?? '').trim().slice(0,max)
    const task = {title:cut('title',80),course:values.course === 'english' ? 'english' : '',due:cut('due',10),method:cut('method',100),note:cut('note',400)}
    if (!task.title) throw Error('请填写事项名称。')
    if (task.due && !validDate(task.due)) throw Error('请填写有效的截止日期。')
    return task
  }
  function commit(values,id) {
    if (!state.plugins.tasks) throw Error('事项已停用，请重新启用后再修改。')
    const before = id ? getTask(id) : null
    if (id && !before) throw Error('这条事项已找不到。')
    const task = {...cleanTask(values),id: id ?? globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}
    state.tasks = id ? state.tasks.map(entry => entry.id === id ? task : entry) : [task,...state.tasks]
    const stored = saveState();highlight = task.id;render()
    feedback(stored ? `${id ? '已更新' : '已保存'}「${task.title}」` : '已保存在当前页面，刷新后可能丢失。',() => {
      state.tasks = before ? state.tasks.map(entry => entry.id === task.id ? before : entry) : state.tasks.filter(entry => entry.id !== task.id)
      saveState();render();feedback('已撤销上次修改。')
    })
  }
  function editorError(message) { $('#editor-error').textContent = message;$('#editor-error').hidden = false }
  form.addEventListener('submit',event => {
    event.preventDefault()
    try {
      if (!$('#code-region').hidden && $('#draft-code').value !== draftText()) throw Error('先将编辑后的命令应用到表单，或关闭命令编辑。')
      commit(fields(),editing);editor.close()
    } catch (error) { editorError(error.message) }
  })
  $('#toggle-code').addEventListener('click',() => {
    const region = $('#code-region');region.hidden = !region.hidden
    $('#toggle-code').setAttribute('aria-expanded',String(!region.hidden))
    $('#toggle-code span').textContent = region.hidden ? '编辑命令' : '关闭命令'
    if (!region.hidden) { $('#draft-code').value = draftText();$('#draft-code').focus() }
  })
  let lastDraftText = ''
  form.addEventListener('input',event => {
    if (event.target === $('#draft-code') || $('#code-region').hidden) return
    const code = $('#draft-code')
    if (code.value === lastDraftText) code.value = draftText()
    lastDraftText = draftText()
  })
  $('#toggle-code').addEventListener('click',() => { lastDraftText = draftText() })
  $('#apply-code').addEventListener('click',() => {
    try {
      const {action,args} = parseCommand($('#draft-code').value)
      if (action !== (editing ? 'update' : 'create') || (editing && args.id !== editing)) throw Error('请保留当前操作和事项编号。')
      populate({...fields(),...args});lastDraftText = draftText();$('#draft-code').value = lastDraftText;$('#editor-error').hidden=true
      $('#editor-caption').textContent='命令已应用，可继续核对表单。'
    } catch (error) { editorError(error.message) }
  })
  function commandResults(query = '',message = '') {
    const root = $('#command-results')
    if (!state.plugins.tasks) {root.innerHTML='<p class="empty">事项已停用。<br><button class="button" type="button" data-page="plugins">打开功能管理</button></p>';return}
    if (message) {root.innerHTML=`<p class="error" role="alert">${escape(message)}</p>`;return}
    if (query.startsWith('/')) {
      root.innerHTML = `<p class="empty"><span class="command-example">/items find --title "英语作文"</span><br><span class="command-example">/items create --title "听力练习"</span><br><span class="command-example">/items update --id english-essay --due 2026-11-29</span></p>`;return
    }
    const found = state.tasks.filter(task => task.title.toLowerCase().includes(query.toLowerCase())).slice(0,6)
    root.innerHTML = found.length ? `<div class="simple-list">${found.map(task => `<button type="button" class="item-link" data-change-due="${escape(task.id)}"><span><strong>${escape(task.title)}</strong><small>${escape(courseName(task.course))} · ${escape(dateLabel(task.due))}</small></span><span class="category">修改截止</span>${icon('right')}</button>`).join('')}</div>` : '<p class="empty">没找到这条事项。试试作业名称中的一个词。</p>'
  }
  function openPalette() { if (!state.plugins.tasks) return;$('#command-input').value = '';commandResults();palette.showModal();$('#command-input').focus() }
  $('#command-input').addEventListener('input',event => commandResults(event.target.value.trim()))
  $('#command-input').addEventListener('keydown',event => {
    if (event.key !== 'Enter' || event.isComposing) return
    event.preventDefault()
    if (!state.plugins.tasks) return
    const input = event.target.value.trim()
    if (!input.startsWith('/')) { const first=$('[data-change-due]');if(first) first.focus();return }
    try {
      const {action,args} = parseCommand(input)
      if (action === 'find') { commandResults(args.title ?? '');return }
      const original = action === 'update' ? getTask(args.id) : null
      if (action === 'update' && !original) throw Error('找不到这个事项编号。可以先按名称查找。')
      if (action === 'update' && (!Object.hasOwn(args,'due') || Object.keys(args).some(key => !['due','id'].includes(key)))) throw Error('全局更新命令目前只开放修改截止，请填写 --due。')
      showPreview(original,cleanTask({...original,...args}))
    } catch (error) { commandResults(input,error.message) }
  })
  function showPreview(original, values, editDate = false) {
    if (!state.plugins.tasks) return
    pending = {id:original?.id,values,original}
    const label = original ? '确认修改' : '确认新建'
    $('#preview-title').textContent = label;$('#confirm-command').textContent = label
    $('#preview-body').innerHTML = `<h3>${escape(values.title)}</h3><p>${escape(courseName(values.course))}${values.method ? ` · ${escape(values.method)}` : ''}</p>
      <div class="diff-line"><div><p>${original ? '原截止' : '操作'}</p><strong>${original ? escape(dateLabel(original.due)) : '新建事项'}</strong></div><div><p>新截止</p><strong id="preview-after">${escape(dateLabel(values.due))}</strong></div></div>
      ${editDate ? `<label>新的截止日期<input id="next-date" type="date" value="${escape(values.due)}"></label>` : ''}<p id="preview-error" class="error" role="alert" hidden></p>`
    if (palette.open) palette.close()
    preview.showModal()
    const input = $('#next-date')
    if (input) {input.addEventListener('input',() => {pending.values={...pending.values,due:input.value};$('#preview-after').textContent=dateLabel(input.value)});input.focus()}
  }
  $('#confirm-command').addEventListener('click',() => {
    if (!pending) return
    try { commit(pending.values,pending.id);preview.close() } catch (error) {$('#preview-error').textContent=error.message;$('#preview-error').hidden=false}
  })
  preview.addEventListener('close',() => {if (!preview.open) pending=null})
  document.addEventListener('click',event => {
    const button = event.target.closest('button')
    if (!button) return
    if (button.matches('[data-close]')) {button.closest('dialog')?.close();return}
    if (button.dataset.page) {if(palette.open) palette.close();navigate(button.dataset.page);return}
    if (button.matches('[data-command]')) {openPalette();return}
    if (button.matches('[data-new],[data-new-course]')) {openEditor(button.matches('[data-new-course]') ? {course:'english'} : {});return}
    if (button.dataset.edit) {const task=getTask(button.dataset.edit);if(task) openEditor(task);return}
    if (button.dataset.changeDue) {const task=getTask(button.dataset.changeDue);if(task) showPreview(task,task,true);return}
    if (button.dataset.plugin) {
      const key=button.dataset.plugin
      state.plugins[key]=!state.plugins[key];saveState();render();$(`[data-plugin="${key}"]`)?.focus()
      const labels={today:'今天',course:'课表',assistant:'AI 助手'}
      feedback(key === 'tasks' ? state.plugins.tasks ? `事项已启用 · 恢复 ${state.tasks.length} 条` : '事项已停用 · 资料已保留' : `${labels[key]}已${state.plugins[key] ? '开启' : '关闭'}`)
      return
    }
    if (button.matches('[data-sample]')) {openEditor({title:'英语课后翻译',course:'english',due:'2026-11-27',method:'教学平台提交',note:'翻译教材第三单元的两段文字。'},true);return}
    if (button.matches('[data-backup]')) {
      const url=URL.createObjectURL(new Blob([JSON.stringify({format:storageKey,data:state},null,2)],{type:'application/json'}))
      const link=document.createElement('a');link.href=url;link.download='几微-示例备份.json';link.click()
      setTimeout(() => URL.revokeObjectURL(url),1000);feedback('已导出 Demo 备份。');return
    }
    if (button.matches('[data-restore]')) {$('#backup-file').click();return}
    if (button.matches('[data-reset]')) {
      const previous=state;state=initial();saveState();render();feedback('已恢复示例数据。',() => {state=previous;saveState();render();feedback('已撤销恢复。')})
    }
  })
  $('#backup-file').addEventListener('change',async event => {
    const file=event.target.files[0];event.target.value=''
    if (!file) return
    try {
      if(file.size>1024*1024) throw Error('备份文件太大。')
      const {format,data}=JSON.parse(await file.text())
      if(format!==storageKey || !Array.isArray(data?.tasks) || !Object.keys(initial().plugins).every(key => typeof data.plugins?.[key]==='boolean')) throw Error('请选择从这个 Demo 导出的备份。')
      const ids=new Set()
      const tasks=data.tasks.map(task => {
        if(typeof task?.id!=='string' || !task.id || ids.has(task.id)) throw Error('备份中的事项编号无效。')
        ids.add(task.id);return {...cleanTask(task),id:task.id}
      })
      const previous=state;state={plugins:data.plugins,tasks};saveState();render();feedback(`已恢复 ${tasks.length} 条事项。`,() => {state=previous;saveState();render();feedback('已撤销恢复。')})
    } catch(error) {feedback(error instanceof SyntaxError ? '无法读取备份文件。' : error.message)}
  })
  document.addEventListener('keydown',event => {
    if (event.isComposing || event.repeat || $('dialog[open]') || event.target.closest?.('input,textarea,select,[contenteditable]')) return
    if ((event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey) || (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey))) {event.preventDefault();openPalette()}
  })
  render()
})()
