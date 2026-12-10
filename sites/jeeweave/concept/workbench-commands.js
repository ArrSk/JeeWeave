((root) => {
  'use strict'
  const fields = Object.freeze(['title','course','object','due','method','note'])
  const syntax = Object.freeze({
    find: {options:['title'],usage:'/items find --title "英语作文"'},
    create: {options:fields,usage:'/items create --title "英语作文" --due 2026-11-27'},
    update: {options:['id',...fields],usage:'/items update --id "事项编号" --due 2026-11-29'}
  })
  for (const entry of Object.values(syntax)) { Object.freeze(entry.options);Object.freeze(entry) }
  const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value

  function parse(text) {
    const input = String(text).trim()
    const head = input.match(/^\/items\s+(find|create|update)(?=\s|$)/)
    if (!head) throw Error('使用 /items find、/items create 或 /items update。')
    const action = head[1], args = Object.create(null)
    let tail = input.slice(head[0].length).trim()
    while (tail) {
      const pair = tail.match(/^--([a-z]+)\s+("(?:[^"\\]|\\.)*"|[^\s"]+)(?=\s|$)/)
      if (!pair || !syntax[action].options.includes(pair[1]) || Object.hasOwn(args,pair[1])) throw Error('请检查选项名称、重复项和双引号。')
      if (pair[2].startsWith('--')) throw Error(`--${pair[1]} 后需要填写内容。`)
      try { args[pair[1]] = pair[2][0] === '"' ? JSON.parse(pair[2]) : pair[2] }
      catch { throw Error('双引号中的内容无法读取。') }
      tail = tail.slice(pair[0].length).trim()
    }
    if (args.due && !isDate(args.due)) throw Error('截止日期请写成有效的 YYYY-MM-DD。')
    return {action,args}
  }

  function format(action,args) {
    if (!Object.hasOwn(syntax,action)) throw Error('未知事项命令。')
    return `/items ${action}` + syntax[action].options.filter(key=>Object.hasOwn(args,key)).map(key=>` --${key} ${JSON.stringify(String(args[key]??''))}`).join('')
  }

  function createHost(isEnabled) {
    const registry = new Map(), tickets = new WeakMap(), generations = new Map()
    function register(name,command) {
      if (registry.has(name)) throw Error(`命令已注册：${name}`)
      registry.set(name,command)
      return () => { if(registry.get(name)===command) registry.delete(name) }
    }
    function resolve(name) {
      const command=registry.get(name)
      if (!command || !isEnabled(command.owner)) throw Error('事项功能已停用或命令不可用。')
      return command
    }
    function prepare(name,args) {
      const command=resolve(name)
      if (!command.prepare || !command.commit) throw Error('此命令不能写入。')
      const draft=command.prepare(args), ticket=Object.freeze({})
      tickets.set(ticket,{name,command,draft,generation:generations.get(command.owner)})
      return {ticket,summary:draft.summary}
    }
    function confirm(ticket) {
      const entry=tickets.get(ticket)
      if (!entry) throw Error('预览已失效，请重新打开。')
      tickets.delete(ticket)
      const {name,command,draft,generation}=entry
      if (resolve(name)!==command || generations.get(command.owner)!==generation) throw Error('功能状态已改变，请重新预览。')
      return command.commit(draft)
    }
    function query(name,args) {
      const command=resolve(name)
      if (!command.query) throw Error('此命令需要预览和确认。')
      return command.query(args)
    }
    return {register,prepare,confirm,query,discard:ticket=>tickets.delete(ticket),invalidate:owner=>generations.set(owner,(generations.get(owner)||0)+1)}
  }
  const api = Object.freeze({syntax,parse,format,createHost})
  if (typeof module === 'object' && module.exports) module.exports=api
  else root.JeeWeaveCommands=api
})(globalThis)
