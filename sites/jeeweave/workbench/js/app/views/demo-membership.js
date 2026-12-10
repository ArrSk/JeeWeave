(function () {
  'use strict';

  const monthlyPoints = 300;
  const checkInPoints = 10;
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
    let selectedPlan;
    let testState;

    function dateKey() {
      return new Date().toLocaleDateString('sv-SE');
    }

    function current() {
      if (api.internal.enabled && testState) return testState;
      const saved = api.store.demoMembership;
      const plan = !api.internal.enabled && api.activePlan();
      return {
        tier: plan?.tier || 'free',
        active: Boolean(plan),
        plan,
        balance: Number.isSafeInteger(saved?.balance) && saved.balance >= 0 ? saved.balance : 0,
        lastCheckIn: saved?.lastCheckIn || '',
        openedOn: typeof saved?.openedOn === 'string' ? saved.openedOn : '',
        entries: Array.isArray(saved?.entries) ? saved.entries.filter(entry => entry?.label !== '会员首月到账') : [],
      };
    }

    function render() {
      if (!api.internal.enabled) testState = undefined;
      const state = current();
      api.$$('[data-demo-membership-plan], #demo-member-status').forEach(node => { node.textContent = planNames[state.tier] + '套餐'; });
      api.$('#demo-member-description').textContent = state.plan
        ? '本期剩余 ' + number.format(state.plan.remaining) + ' 次 AI 整理，有效至 '
          + new Date(state.plan.expiresAt * 1000).toLocaleString('zh-CN', { hour12: false }) + '。'
        : state.active ? '首月铢已发放。官方 AI 和可选云存储额度见套餐对比。'
          : '基础工作台、插件和本机备份免费使用。';
      if (!selectedPlan) selectedPlan = state.active ? state.tier : 'standard';
      renderSelection(state);
      checkIn.disabled = state.lastCheckIn === dateKey();
      checkIn.textContent = checkIn.disabled ? '今日已签到' : '签到 +10 铢';
      api.$('#demo-member-balance-caption').textContent = checkIn.disabled
        ? '今天的 10 铢已到账。可在社区兑换模板。'
        : '每日签到可领 10 铢，余额用于兑换社区模板。';
      const balance = api.internal.unlimited ? '无限测试' : number.format(state.balance);
      api.$$('[data-demo-membership-balance]').forEach(node => { node.textContent = balance + ' 铢'; });
      api.$$('[data-demo-balance-amount]').forEach(node => { node.textContent = balance; });
    }

    function canOpen(tier, state) {
      return ranks.indexOf(tier) > ranks.indexOf(state.tier);
    }

    function renderSelection(state) {
      const chosen = selectedPlan;
      planOptions.forEach(input => { input.checked = input.value === chosen; });
      api.$$('[data-current-tier]').forEach(badge => { badge.hidden = badge.dataset.currentTier !== state.tier; });
      api.$('[data-compare-tier]').dataset.compareTier = chosen;
      api.$('#plans-selected-title').textContent = planNames[chosen] + '套餐';
      const descriptions = {
        free: '课表、事项、免费插件与本机备份，每日仍可签到领取 10 铢。',
        standard: '适合定期整理课程通知、待办和笔记。',
        enhanced: '适合每天整理多批资料、保留更多云端备份。',
      };
      api.$('#plans-member-caption').textContent = descriptions[chosen];
      const checkout = api.planSelection(chosen, api.internal.enabled);
      planPurchase.hidden = !checkout.purchaseUrl;
      if (checkout.purchaseUrl) {
        planPurchase.href = checkout.purchaseUrl;
        planPurchase.textContent = '购买' + planNames[chosen] + '沙箱月卡';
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

    function record(state, amount, label) {
      return {
        ...state,
        balance: state.balance + amount,
        entries: [{ amount, label, date: dateKey() }, ...state.entries],
      };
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
      const grant = state.active ? 0 : monthlyPoints;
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
      const grant = state.active ? 0 : monthlyPoints;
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
      const entries = state.entries.filter(entry => entry && Number.isSafeInteger(entry.amount));
      const carriedBalance = state.balance - entries.reduce((sum, entry) => sum + entry.amount, 0);
      const lines = entries.slice(0, 20).map(entry => {
        const amount = (entry.amount > 0 ? '+' : '') + number.format(entry.amount);
        return '<li><div>' + api.esc(String(entry.label ?? '余额变动')) + '<time>'
          + api.esc(String(entry.date ?? '')) + '</time></div><strong>' + amount + ' 铢</strong></li>';
      });
      showDrawer('余额明细', api.internal.unlimited ? '无限测试铢' : '当前可用 ' + number.format(state.balance) + ' 铢',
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
    checkIn.addEventListener('click', () => {
      const state = current();
      const today = dateKey();
      if (state.lastCheckIn === today) return;
      const next = record({ ...state, lastCheckIn: today }, checkInPoints, '每日签到');
      if (api.internal.enabled) testState = next;
      else if (!api.commit('demoMembership', () => { api.store.demoMembership = next; })) return;
      render();
      api.onBalanceChanged();
      api.showToast('签到成功，已领取 10 铢');
    });

    function redeemTemplate(template, price) {
      const state = current();
      if (getBalance() < price || api.templateRecords().some(item => item.id === template.id)) return false;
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

    const getBalance = () => api.internal.unlimited ? Infinity : current().balance;
    return { render, redeemTemplate, getBalance, getEntries: () => current().entries, isActive: () => current().active };
  }

  window.JWAppDemoMembership = { create };
})();
