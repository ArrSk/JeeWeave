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
    let welcome;
    let claimable = false;
    let welcomeModel;
    let welcomeRequest;
    let plans;
    let wallet;
    let planClock;
    let plansRequest;
    let lastPlanCheck = 0;
    let planError = '';
    let planRevision = 0;
    let revision = 0;
    let pending;
    let accessRequest;
    const live = document.body.dataset.service === 'live';
    const enabled = live || (location.protocol === 'http:' && location.hostname === '127.0.0.1');
    const activePlan = () => plans?.active?.expiresAt * 1000 >
      (planClock ? planClock.server + performance.now() - planClock.received : Date.now()) ? plans.active : null;
    const membershipStatus = () => !api.session() ? '请登录'
      : planError ? (planError === '正在查询会员权益…' ? '正在查询会员权益' : '暂时无法确认会员权益')
      : plans ? '' : '正在查询会员权益';
    function setWallet(next) {
      if (next && (!wallet || next.revision >= wallet.revision)) wallet = next;
    }
    const unlimited = () => Boolean(plans?.unlimited || access?.unlimited);
    const hasModel = () => welcomeModel || access?.modelReady || plans?.modelReady;
    const modelUnavailable = () => !hasModel() && [welcomeModel, access?.modelReady, plans?.modelReady].includes(false);
    const ready = () => Boolean(api.session() && hasModel() && (unlimited() || welcome?.calls || access?.remaining || activePlan()?.remaining));

    function render() {
      panel.hidden = !enabled;
      api.$('#watcha-unavailable').hidden = enabled;
      refresh.hidden = live;
      purchase.hidden = !access?.purchaseUrl;
      refresh.disabled = !api.session();
      if (access?.purchaseUrl) purchase.href = access.purchaseUrl;
      else purchase.removeAttribute('href');
      if (unlimited()) status.textContent = hasModel() ? '管理员 AI 整理无限次。' : '官方 AI 暂不可用。';
      else if (live) {
        const member = activePlan();
        status.textContent = member ? '会员本期剩余 ' + member.remaining + ' 次。' +
          (hasModel() ? '成功生成一批草稿扣 1 次。' : '官方 AI 暂不可用。') : '免费账号也可使用注册赠礼中的 10 次官方 AI 整理。';
      }
      else if (!api.session()) status.textContent = '登录后可查询爱猹收沙箱次数。';
      else if (access || activePlan()) {
        const member = activePlan();
        status.textContent = (member ? '会员本期剩余 ' + member.remaining + ' 次。' : '')
          + (access ? '爱猹收沙箱 · 剩余 ' + access.remaining + ' 次' : '另购次数包可点击查询')
          + (hasModel() ? '。成功生成一批草稿扣 1 次。' : '。官方 AI 暂不可用。');
      }
      else status.textContent = '查询爱猹收沙箱的购买入口和剩余次数。';
      if (claimable) status.textContent = '可先领取注册赠礼，获得 10 次免费 AI 整理。';
      if (welcome) {
        const quota = '注册赠礼剩余 ' + welcome.calls + ' 次免费整理。';
        status.textContent = quota + (welcome.calls
          ? hasModel() ? '成功生成有效结果后扣 1 次。' : '官方 AI 暂不可用。'
          : status.textContent);
      }
      if (live && !welcome && !claimable && membershipStatus() && !activePlan()) status.textContent = membershipStatus() + '。';
    }

    async function request(action, payload, session, signal) {
      const response = await fetch('/__jeeweave/watcha/' + action, {
        method: 'POST', signal, cache: 'no-store', redirect: 'error',
        headers: { Authorization: 'Bearer ' + session, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(Error(data.error || '无法确认爱猹收状态。'), { retry: data.retry, wallet: data.wallet });
      if (!data || typeof data !== 'object' || Object.keys(data).length === 0) throw Error('服务端未返回有效权益。');
      return data;
    }

    function load() {
      const session = api.session();
      if (!enabled || !session) return;
      if (live) return loadPlans();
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

    function loadWelcome() {
      const session = api.session();
      if (!enabled || !session || welcomeRequest) return welcomeRequest;
      welcomeRequest = request('welcome', {}, session).then(data => {
        if (session !== api.session()) return;
        welcome = data.welcome;
        setWallet(data.wallet);
        claimable = data.claimable === true;
        welcomeModel = Boolean(data.modelReady);
        api.onWelcomeChanged();
      }).catch(() => {}).finally(() => {
        if (session !== api.session()) return;
        welcomeRequest = undefined;
        render();
        api.onModelChanged();
      });
      return welcomeRequest;
    }

    async function claimWelcome() {
      const session = api.session();
      const data = await request('claim', {}, session);
      if (session !== api.session()) return false;
      welcome = data.welcome;
      setWallet(data.wallet);
      claimable = data.claimable === true;
      welcomeModel = Boolean(data.modelReady);
      render();
      api.onWelcomeChanged();
      api.onModelChanged();
      return data.claimed === true;
    }

    async function redeemWelcome(id) {
      const session = api.session();
      const data = await request('redeem', { id }, session);
      if (session !== api.session()) throw Error('账号已切换。请在原账号查看兑换结果。');
      setWallet(data.wallet);
      if (!welcome || data.welcome.entries.length >= welcome.entries.length) {
        const calls = Math.min(welcome?.calls ?? data.welcome.calls, data.welcome.calls);
        welcome = { ...data.welcome, calls };
      }
      render();
      api.onWelcomeChanged();
      return true;
    }
    async function checkIn() {
      const session = api.session();
      const data = await request('checkin', {}, session);
      if (session !== api.session()) return 0;
      setWallet(data.wallet);
      api.onWelcomeChanged();
      return data.awarded;
    }

    function accountChanged() {
      revision++;
      planRevision++;
      accessRequest = undefined;
      access = undefined;
      plans = undefined;
      wallet = undefined;
      planClock = undefined;
      plansRequest = undefined;
      lastPlanCheck = 0;
      welcome = undefined;
      claimable = false;
      welcomeModel = undefined;
      welcomeRequest = undefined;
      pending = undefined;
      planError = '';
      render();
      if (enabled && api.session()) { loadWelcome(); loadPlans(); }
    }

    function loadPlans() {
      const session = api.session();
      if (!enabled || !session || plansRequest) return plansRequest;
      const check = ++planRevision;
      lastPlanCheck = Date.now();
      planError = '正在查询会员权益…';
      api.onPlanChanged();
      plansRequest = request('plans', {}, session).then(data => {
        if (check !== planRevision || session !== api.session()) return;
        plans = data;
        planClock = Number.isFinite(data.serverTime) ? { server: data.serverTime, received: performance.now() } : undefined;
        setWallet(data.wallet);
        planError = '';
      }).catch(error => {
        if (check !== planRevision || session !== api.session()) return;
        if (plans) plans = { ...plans, offers: {}, offerQrCodes: {} };
        planError = error instanceof TypeError ? '无法连接爱猹收服务。' : error.message;
      }).finally(() => {
        if (check !== planRevision || session !== api.session()) return;
        plansRequest = undefined;
        render();
        api.onPlanChanged();
        api.onModelChanged();
        if (wallet) api.onWelcomeChanged();
      });
      return plansRequest;
    }

    function selection(tier, simulated) {
      const real = enabled && !simulated;
      const active = activePlan();
      planStatus.hidden = simulated || tier === 'free';
      planRefresh.hidden = !real || planStatus.hidden || !api.session();
      const hasOffers = Object.keys(plans?.offers || {}).length > 0;
      const purchaseUrl = real && tier === 'standard' && !active && api.session() ? plans?.offers?.[tier] : '';
      planStatus.textContent = tier === 'enhanced' && !active ? '增强月卡暂未开放新购。'
        : !enabled ? '当前站点尚未接入月卡购买服务。'
        : !api.session() ? '登录后可查看月卡购买入口。'
        : unlimited() ? '管理员可直接使用官方 AI 和社区模板。'
        : planError || (active ? '会员已生效。可在模型配置中切换官方 AI 和个人模型。'
          : purchaseUrl?.startsWith('alipays:') && !plans?.offerQrCodes?.[tier] ? '支付平台暂未提供扫码入口。可在手机登录同一个几微账号付款，或刷新获取最新入口。'
          : hasOffers ? '月卡有效 1 个月，到期后可重新购买。' : '会员月卡尚未配置。');
      return {
        signIn: real && tier === 'standard' && !api.session(),
        purchaseUrl,
        qrCodeUrl: purchaseUrl ? plans?.offerQrCodes?.[tier] : '',
        live,
      };
    }

    async function draft(text, mode, signal) {
      const session = api.session();
      if (!session || !hasModel()) throw Error('请先查询 AI 整理次数。');
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mode + ':' + text));
      const fingerprint = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
      if (signal.aborted || session !== api.session()) throw Error('整理已取消。');
      try { pending ||= JSON.parse(sessionStorage.getItem(pendingKey)); } catch { /* 当前页面仍可重试 */ }
      if (pending?.fingerprint !== fingerprint || pending.owner !== api.accountId()) {
        pending = { fingerprint, owner: api.accountId(), operation: crypto.randomUUID() };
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
        if (welcome && Number.isSafeInteger(data.freeRemaining)) {
          welcome.calls = Math.min(welcome.calls, data.freeRemaining);
          if (!welcome.calls && !live) load();
        }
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
    function refreshAfterPayment() {
      if (live && !document.hidden && Date.now() - lastPlanCheck > 1500) {
        loadPlans();
        loadWelcome();
      }
    }
    window.addEventListener('focus', refreshAfterPayment);
    document.addEventListener('visibilitychange', refreshAfterPayment);
    if (live) setInterval(refreshAfterPayment, 60_000);
    render();
    return { accountChanged, activePlan, membershipStatus, wallet: () => wallet, checkIn, selection, draft, ready, unlimited, modelUnavailable,
      ensureAccess: () => {
        if (ready()) return;
        const session = api.session();
        const checkingWelcome = welcomeRequest || (welcome === undefined && loadWelcome());
        if (!checkingWelcome) return load();
        return checkingWelcome.then(() => {
          if (session === api.session() && !ready()) return load();
        });
      },
      checking: () => Boolean(accessRequest || welcomeRequest || plansRequest),
      welcome: () => welcome, claimable: () => claimable,
      ensureWelcome: () => welcome === undefined ? loadWelcome() : undefined, claimWelcome, redeemWelcome,
    };
  }

  window.JWAppWatcha = { create };
})();
