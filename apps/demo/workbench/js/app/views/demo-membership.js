(function () {
  'use strict';

  const { plans, checkInPoints, checkInLimit, checkInAward } = window.JWMembershipPolicy;
  const ledgerDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit' });
  const number = new Intl.NumberFormat('zh-CN');
  const planNames = { free: '免费', standard: '标准', enhanced: '增强' };
  const planPrices = { free: '¥0', standard: '¥9.90/月', enhanced: '¥19.90/月' };
  const ranks = ['free', 'standard', 'enhanced'];

  function create(api) {
    const checkIn = api.$('#demo-member-checkin');
    const activity = api.$('#demo-member-activity');
    const planAction = api.$('#plans-member-action');
    const planPurchase = api.$('#plans-watcha-purchase');
    const planSignIn = api.$('#plans-watcha-signin');
    const planActivity = api.$('#plans-activity');
    const planOptions = api.$$('[name="plan-choice"]');
    api.$$('[data-plan-price]').forEach(node => { node.textContent = planPrices[node.dataset.planPrice]; });
    api.$$('[data-plan-points]').forEach(node => { node.textContent = plans[node.dataset.planPoints].points + ' 铢/月'; });
    api.$$('[data-plan-calls]').forEach(node => { node.textContent = plans[node.dataset.planCalls].calls + ' 次/月'; });
    let selectedPlan;
    let testState;
    let checkingIn = false;
    const serverWallet = () => api.live && !api.internal.enabled;

    function dateKey() {
      return ledgerDate.format(new Date());
    }

    function current() {
      if (api.internal.enabled && testState) return testState;
      const saved = api.store.demoMembership;
      const wallet = serverWallet() ? api.wallet() : null;
      const plan = !api.internal.enabled && api.activePlan();
      return {
        tier: plan?.tier || 'free',
        active: Boolean(plan),
        plan,
        balance: serverWallet() ? wallet?.balance || 0 : Number.isSafeInteger(saved?.balance) && saved.balance >= 0 ? saved.balance : 0,
        checkInAward: wallet?.checkInAward,
        lastCheckIn: saved?.lastCheckIn || '',
        openedOn: typeof saved?.openedOn === 'string' ? saved.openedOn : '',
        entries: serverWallet() ? wallet?.entries || [] : Array.isArray(saved?.entries) ? saved.entries.filter(entry => entry?.label !== '会员首月到账') : [],
      };
    }

    const welcomeBalance = () => api.internal.enabled || serverWallet() ? 0 : api.welcome()?.balance || 0;
    const totalBalance = state => state.balance + welcomeBalance();

    function render() {
      if (!api.internal.enabled) testState = undefined;
      const state = current();
      const status = serverWallet() ? api.membershipStatus() : '';
      const name = state.active || !status ? planNames[state.tier] + '套餐' : status;
      api.$$('[data-demo-membership-plan], #demo-member-status').forEach(node => { node.textContent = name; });
      api.$('#demo-member-description').textContent = state.plan
        ? '本期剩余 ' + number.format(state.plan.remaining) + ' 次 AI 整理，有效至 '
          + new Date(state.plan.expiresAt * 1000).toLocaleString('zh-CN', { hour12: false }) + '。本期月卡含 '
          + plans[state.tier].points + ' 铢。'
        : state.active ? '首月铢已发放。官方 AI 和可选云存储额度见套餐对比。'
          : status ? status + '。可到订阅套餐页刷新。' : '基础工作台、插件和本机备份免费使用。';
      if (!selectedPlan) selectedPlan = state.active ? state.tier : 'standard';
      renderSelection(state);
      const day = dateKey();
      const checkedIn = state.lastCheckIn === day;
      const award = serverWallet() ? state.checkInAward : checkInAward(state.entries, day);
      checkIn.disabled = checkedIn || !award || checkingIn;
      checkIn.textContent = checkingIn ? '正在签到…' : checkedIn || state.entries.some(row => row.date === day && row.label === '每日签到')
        ? '今日已签到' : award ? '签到 +' + award + ' 铢' : award == null ? '签到' : '本月已领满';
      const legacyBalance = serverWallet() ? api.store.demoMembership?.balance : 0;
      api.$('#demo-member-balance-caption').textContent =
        '每日签到可领 ' + checkInPoints + ' 铢，每个自然月最多 ' + checkInLimit + ' 铢。余额可兑换社区模板。' +
        (legacyBalance > 0 ? ' 此浏览器原有 ' + number.format(legacyBalance) + ' 铢的历史记录保留在工作区备份中，待核对。' : '');
      const loadingWallet = serverWallet() && !api.wallet();
      const balance = api.internal.liveAdmin ? '无限' : api.internal.unlimited ? '无限测试' : number.format(totalBalance(state));
      api.$$('[data-demo-membership-balance]').forEach(node => { node.textContent = loadingWallet ? '待查询' : balance + ' 铢'; });
      api.$$('[data-demo-balance-amount]').forEach(node => { node.textContent = balance; });
    }

    function canOpen(tier, state) {
      return ranks.indexOf(tier) > ranks.indexOf(state.tier);
    }

    function renderSelection(state) {
      const chosen = selectedPlan;
      planOptions.forEach(input => { input.checked = input.value === chosen; });
      api.$$('[data-current-tier]').forEach(badge => {
        badge.hidden = badge.dataset.currentTier !== state.tier || (serverWallet() && !state.active && !!api.membershipStatus());
      });
      api.$('[data-compare-tier]').dataset.compareTier = chosen;
      api.$('#plans-selected-title').textContent = planNames[chosen] + '套餐';
      const descriptions = {
        free: '课表、事项、免费插件与本机备份，签到可获得社区铢。',
        standard: '每期 ' + plans.standard.calls + ' 次 AI 整理和 ' + plans.standard.points + ' 铢。',
        enhanced: '计划提供 ' + plans.enhanced.calls + ' 次 AI 整理和 ' + plans.enhanced.points + ' 铢。暂未开放新购。',
      };
      api.$('#plans-member-caption').textContent = descriptions[chosen];
      const checkout = api.planSelection(chosen, api.internal.enabled);
      const scan = api.$('#plans-watcha-scan');
      const qr = api.$('#plans-watcha-qr');
      scan.hidden = !checkout.qrCodeUrl;
      if (checkout.qrCodeUrl) {
        if (qr.getAttribute('src') !== checkout.qrCodeUrl) qr.src = checkout.qrCodeUrl;
      } else qr.removeAttribute('src');
      planPurchase.hidden = !checkout.purchaseUrl;
      if (checkout.purchaseUrl) {
        planPurchase.href = checkout.purchaseUrl;
        planPurchase.textContent = checkout.purchaseUrl.startsWith('alipays:') ? '在手机支付宝打开'
          : '购买' + planNames[chosen] + (checkout.live ? '月卡' : '沙箱月卡');
      } else planPurchase.removeAttribute('href');
      planSignIn.hidden = !checkout.signIn;
      planAction.hidden = chosen !== 'free' && !api.internal.enabled;
      planAction.disabled = chosen !== 'free' && (!api.internal.enabled || chosen !== state.tier && !canOpen(chosen, state));
      planAction.textContent = chosen === 'free' ? (state.active ? '返回套餐与铢' : '继续使用免费版')
        : !api.internal.enabled ? '暂未开放订阅' : chosen === state.tier ? '查看开通记录'
          : planAction.disabled ? '已包含标准权益'
            : (state.active ? '模拟升级' : '模拟开通') + planNames[chosen];
    }

    function showDrawer(title, subtitle, body, buttons) {
      api.openFormDrawer(title, subtitle, '<div class="account-manager">' + body + '</div>', buttons);
      const heading = api.$('#drawer-title');
      heading.tabIndex = -1;
      heading.focus();
    }

    function record(state, amount, label, grantId) {
      return {
        ...state,
        balance: state.balance + amount,
        entries: [{ amount, label, date: dateKey(), ...(grantId ? { grantId } : {}) }, ...state.entries],
      };
    }

    function syncMonthlyPoints() {
      if (api.internal.enabled || serverWallet()) return;
      const state = current();
      const period = state.plan?.period;
      const points = plans[state.tier]?.points;
      if (!period || !points || state.entries.some(entry => entry?.grantId === period)) return;
      const next = record(state, points, '月卡到账 · ' + planNames[state.tier], period);
      if (api.commit('demoMembership', () => { api.store.demoMembership = next; })) api.onBalanceChanged();
    }

    function showActivation() {
      if (!api.internal.enabled) return;
      const state = current();
      showDrawer('会员开通记录', planNames[state.tier] + '套餐 · 当前套餐',
        '<section class="account-section"><h3>模拟开通</h3><p>'
        + (state.openedOn ? '开通日期 ' + api.esc(state.openedOn) + '。' : '已在此工作台模拟开通。')
        + '</p><p>首月权益已发放。演示订单无扣款、无自动续费。</p></section>',
        '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>');
    }

    function showCheckout(tier) {
      const state = current();
      if (!api.internal.enabled || !canOpen(tier, state)) return;
      const grant = state.active ? 0 : plans[tier].points;
      showDrawer('确认订阅订单', 'Vibe Pay · 模拟付款',
        '<section class="account-section"><h3>订单内容</h3><ul class="account-ledger">'
        + '<li>商品<strong>' + planNames[tier] + '套餐</strong></li><li>' + (grant
          ? '首月到账<strong>+' + grant + ' 铢'
          : '账户余额<strong>沿用已有余额') + '</strong></li>'
        + '<li>拟定月费<strong>' + planPrices[tier] + '</strong></li>'
        + '<li>实际扣款<strong>¥0</strong></li></ul><p>确认后，当前工作台会保存模拟开通记录。</p></section>'
        + '<p class="edit-error" id="demo-member-order-error" role="alert" hidden></p>',
        '<button class="btn btn-ghost btn-sm" type="button" id="demo-member-back">返回套餐</button>'
        + '<span class="spacer"></span>'
        + '<button class="btn btn-primary btn-sm" type="button" id="demo-member-confirm">模拟付款</button>');
      api.$('#demo-member-back').addEventListener('click', () => {
        api.closeEditor();
        planAction.focus();
      });
      api.$('#demo-member-confirm').addEventListener('click', () => confirmOrder(tier));
    }

    function confirmOrder(tier) {
      const state = current();
      if (!api.internal.enabled || !canOpen(tier, state)) return;
      const grant = state.active ? 0 : plans[tier].points;
      const activation = { ...state, tier, active: true, openedOn: dateKey() };
      testState = grant ? record(activation, grant, '会员首月到账') : activation;
      render();
      api.onBalanceChanged();
      showDrawer(grant ? '订阅已开通' : '订阅已升级', planNames[tier] + '套餐 · 模拟订单已完成',
        '<section class="account-section"><h3>已生效</h3><p>' + (grant ? '首月已到账 ' + grant + ' 铢。' : '沿用已有铢余额。')
        + ' 当前可用 ' + number.format(current().balance) + ' 铢。</p></section>',
        '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-nav="settings-membership">返回套餐与铢</button>'
        + '<button class="btn btn-primary btn-sm" type="button" data-nav="community">浏览社区</button>');
    }

    function showActivity() {
      const state = current();
      const welcome = api.internal.enabled || serverWallet() ? [] : api.welcome()?.entries || [];
      const entries = [...welcome, ...state.entries].filter(entry => entry && Number.isSafeInteger(entry.amount))
        .sort((left, right) => String(right.date).localeCompare(String(left.date)));
      const carriedBalance = totalBalance(state) - entries.reduce((sum, entry) => sum + entry.amount, 0);
      const lines = entries.slice(0, 20).map(entry => {
        const amount = (entry.amount > 0 ? '+' : '') + number.format(entry.amount);
        return '<li><div>' + api.esc(String(entry.label ?? '余额变动')) + '<time>'
          + api.esc(String(entry.date ?? '')) + '</time></div><strong>' + amount + ' 铢</strong></li>';
      });
      showDrawer('余额明细', api.internal.liveAdmin ? '无限铢' : api.internal.unlimited ? '无限测试铢'
        : '当前可用 ' + number.format(totalBalance(state)) + ' 铢',
        '<section class="account-section"><h3>最近 20 笔</h3>'
        + (lines.length ? '<ul class="account-ledger">' + lines.join('') + '</ul>' : '<p>暂无明细。签到和兑换模板后，会在此记一笔。</p>')
        + (carriedBalance > 0 ? '<p>开始记录明细前的余额为 ' + number.format(carriedBalance) + ' 铢。</p>' : '')
        + '</section>',
        '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>关闭</button>');
    }

    planOptions.forEach(input => {
      input.addEventListener('change', () => {
        selectedPlan = input.value;
        renderSelection(current());
      });
    });
    planAction.addEventListener('click', () => {
      if (selectedPlan === 'free') api.go('settings-membership');
      else if (selectedPlan === current().tier) showActivation();
      else showCheckout(selectedPlan);
    });
    activity.addEventListener('click', showActivity);
    planActivity.addEventListener('click', showActivity);
    checkIn.addEventListener('click', async () => {
      if (serverWallet()) {
        if (!api.wallet()?.checkInAward || checkingIn) return;
        checkingIn = true;
        render();
        try {
          const award = await api.checkIn();
          if (award) api.showToast('签到成功，已领取 ' + award + ' 铢');
        } catch (error) { api.showToast(error.message); }
        finally { checkingIn = false; render(); }
        return;
      }
      const state = current();
      const today = dateKey();
      const award = checkInAward(state.entries, today);
      if (state.lastCheckIn === today || !award) return;
      const next = record({ ...state, lastCheckIn: today }, award, '每日签到');
      if (api.internal.enabled) testState = next;
      else if (!api.commit('demoMembership', () => { api.store.demoMembership = next; })) return;
      render();
      api.onBalanceChanged();
      api.showToast('签到成功，已领取 ' + award + ' 铢');
    });

    function redeemTemplate(template, price) {
      const state = current();
      if (getBalance() < price || api.templateRecords().some(item => item.id === template.id)) return false;
      if (price && serverWallet()) return api.redeemWelcome(template.id);
      if (price && welcomeBalance() >= price && !api.internal.unlimited) return api.redeemWelcome(template.id);
      const next = price && !api.internal.unlimited ? record(state, -price, '兑换 · ' + template.name) : state;
      const testing = api.internal.enabled;
      if (!api.commit(testing ? 'taskTemplates' : ['demoMembership', 'taskTemplates'], () => {
        const saved = Array.isArray(api.store.taskTemplates) ? api.store.taskTemplates : [];
        api.store.taskTemplates = saved.concat({ ...template, steps: [...template.steps] });
        if (!testing) api.store.demoMembership = next;
      })) return false;
      if (testing) testState = next;
      api.renderTemplates();
      render();
      return true;
    }

    const getBalance = () => api.internal.unlimited ? Infinity : totalBalance(current());
    const canRedeem = price => api.internal.unlimited || welcomeBalance() >= price || current().balance >= price;
    const redemptionSource = price => api.internal.unlimited ? '无限铢' : serverWallet() ? '账号钱包' : welcomeBalance() >= price ? '注册赠礼' : '本机余额';
    return { render, syncMonthlyPoints, redeemTemplate, getBalance, canRedeem, redemptionSource, getEntries: () => current().entries, isActive: () => current().active };
  }

  window.JWAppDemoMembership = { create };
})();
