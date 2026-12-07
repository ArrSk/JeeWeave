(function () {
  'use strict';

  function create(api) {
    const panel = api.$('#watcha-plan');
    const status = api.$('#watcha-status');
    const refresh = api.$('#watcha-refresh');
    const purchase = api.$('#watcha-purchase');
    const planStatus = api.$('#plans-watcha-status');
    const planRefresh = api.$('#plans-watcha-refresh');
    const pendingKey = 'jw-watcha-pending';
    let access;
    let plans;
    let planError = '';
    let planRevision = 0;
    let revision = 0;
    let pending;
    let accessRequest;
    const local = location.protocol === 'http:' && location.hostname === '127.0.0.1';
    const activePlan = () => plans?.active?.expiresAt * 1000 > Date.now() ? plans.active : null;
    const hasModel = () => access?.modelReady || (activePlan() && plans?.modelReady);
    const ready = () => Boolean(api.session() && hasModel() && (access?.remaining || activePlan()?.remaining));

    function render() {
      panel.hidden = !local;
      purchase.hidden = !access?.purchaseUrl;
      refresh.disabled = !api.session();
      if (access?.purchaseUrl) purchase.href = access.purchaseUrl;
      else purchase.removeAttribute('href');
      if (!api.session()) status.textContent = '登录后可查询爱猹收沙箱次数。';
      else if (access || activePlan()) {
        const member = activePlan();
        status.textContent = (member ? '会员本期剩余 ' + member.remaining + ' 次。' : '')
          + (access ? '爱猹收沙箱 · 剩余 ' + access.remaining + ' 次' : '另购次数包可点击查询')
          + (hasModel() ? '。成功生成一批草稿扣 1 次。' : '。服务端模型尚未配置。');
      }
      else status.textContent = '查询爱猹收沙箱的购买入口和剩余次数。';
    }

    async function request(action, payload, session, signal) {
      const response = await fetch('/__jeeweave/watcha/' + action, {
        method: 'POST', signal, cache: 'no-store', redirect: 'error',
        headers: { Authorization: 'Bearer ' + session, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(Error(data.error || '无法确认爱猹收状态。'), { retry: data.retry });
      return data;
    }

    function load() {
      const session = api.session();
      if (!local || !session) return;
      if (accessRequest) return accessRequest;
      const active = ++revision;
      status.textContent = '正在查询爱猹收沙箱…';
      refresh.disabled = true;
      accessRequest = request('access', {}, session).then(data => {
        if (revision !== active || session !== api.session()) return;
        access = data;
        render();
      }).catch(error => {
        if (revision !== active || session !== api.session()) return;
        render();
        status.textContent = error instanceof TypeError ? '无法连接爱猹收服务。' : error.message;
      }).finally(() => {
        if (revision !== active || session !== api.session()) return;
        accessRequest = undefined;
        refresh.disabled = !api.session();
        api.onModelChanged();
      });
      api.onModelChanged();
      return accessRequest;
    }

    function accountChanged() {
      revision++;
      planRevision++;
      accessRequest = undefined;
      access = undefined;
      plans = undefined;
      planError = '';
      render();
      if (local && api.session()) loadPlans();
    }

    async function loadPlans() {
      const session = api.session();
      if (!session) return;
      const check = ++planRevision;
      plans = undefined;
      planError = '正在查询沙箱会员权益…';
      api.onPlanChanged();
      try {
        const data = await request('plans', {}, session);
        if (check !== planRevision || session !== api.session()) return;
        plans = data;
        planError = '';
      } catch (error) {
        if (check !== planRevision || session !== api.session()) return;
        planError = error instanceof TypeError ? '无法连接爱猹收服务。' : error.message;
      }
      render();
      api.onPlanChanged();
      api.onModelChanged();
    }

    function selection(tier, simulated) {
      const real = local && !simulated;
      const active = activePlan();
      planStatus.hidden = !real || tier === 'free';
      planRefresh.hidden = planStatus.hidden || !api.session();
      const hasOffers = Object.keys(plans?.offers || {}).length > 0;
      planStatus.textContent = !api.session() ? '登录后可查询沙箱月卡。'
        : planError || (active ? '会员到期后可续购或换档。'
          : hasOffers ? '沙箱月卡有效 1 个月，到期后可重新购买。' : '会员月卡尚未配置。');
      return {
        signIn: real && tier !== 'free' && !api.session(),
        purchaseUrl: real && !active && api.session() ? plans?.offers?.[tier] : '',
      };
    }

    async function draft(text, mode, signal) {
      const session = api.session();
      if (!session || !hasModel()) throw Error('请先查询 AI 整理次数。');
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mode + ':' + text));
      const fingerprint = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
      if (signal.aborted || session !== api.session()) throw Error('整理已取消。');
      try { pending ||= JSON.parse(sessionStorage.getItem(pendingKey)); } catch { /* 当前页面仍可重试 */ }
      if (pending?.fingerprint !== fingerprint) {
        pending = { fingerprint, operation: crypto.randomUUID() };
        try { sessionStorage.setItem(pendingKey, JSON.stringify(pending)); } catch { /* 当前页面仍可重试 */ }
      }
      const operation = pending.operation;
      function finish() {
        if (pending?.operation !== operation) return;
        pending = undefined;
        try { sessionStorage.removeItem(pendingKey); } catch { /* 无浏览器存储 */ }
      }
      try {
        const data = await request('draft', { operation, text, mode }, session, signal);
        if (signal.aborted || session !== api.session()) throw Error('整理已取消。');
        finish();
        if (access && Number.isSafeInteger(data.remaining)) {
          access.remaining = data.remaining;
        }
        const member = activePlan();
        if (member?.tier === data.memberTier && Number.isSafeInteger(data.memberRemaining)) {
          member.remaining = data.memberRemaining;
          api.onPlanChanged();
        }
        render();
        return data.content;
      } catch (error) {
        if (error.retry === false) finish();
        throw error;
      }
    }

    refresh.addEventListener('click', load);
    planRefresh.addEventListener('click', loadPlans);
    render();
    return { accountChanged, activePlan, selection, draft, ready,
      ensureAccess: () => access === undefined ? load() : accessRequest,
      checking: () => Boolean(accessRequest),
    };
  }

  window.JWAppWatcha = { create };
})();
