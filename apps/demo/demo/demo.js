/* JeeWeave · Sites competition demo
   Local-only interactions. No network calls, no storage of demo data. */

(() => {
  'use strict';

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, reduceMotion.matches ? Math.min(ms, 220) : ms));

  /* ---------- toast ---------- */

  const toastRegion = $('.toast-region');

  function toast(message) {
    if (!toastRegion) return;
    while (toastRegion.children.length >= 3) toastRegion.firstElementChild.remove();
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = message;
    toastRegion.appendChild(node);
    setTimeout(() => {
      node.classList.add('is-out');
      setTimeout(() => node.remove(), 240);
    }, 2800);
  }

  /* ---------- reveal ---------- */

  const revealItems = $$('[data-reveal]');

  if ('IntersectionObserver' in window && !reduceMotion.matches) {
    revealItems.forEach((item) => item.classList.add('reveal-init'));
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );
    revealItems.forEach((item) => observer.observe(item));
  }

  /* ---------- mobile menu ---------- */

  const menuButton = $('.menu-btn');
  const mobileMenu = $('#mobile-menu');
  let menuOpen = false;

  function setMenu(open) {
    if (!menuButton || !mobileMenu) return;
    menuOpen = open;
    mobileMenu.hidden = !open;
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
    const icon = menuButton.querySelector('use');
    if (icon) icon.setAttribute('href', open ? '#i-close' : '#i-menu');
    document.body.classList.toggle('is-locked', open);
  }

  menuButton?.addEventListener('click', () => setMenu(!menuOpen));
  mobileMenu?.addEventListener('click', (event) => {
    if (event.target.closest('a')) setMenu(false);
  });
  window.addEventListener('resize', () => {
    if (menuOpen && window.innerWidth > 860) setMenu(false);
  });

  /* ---------- journey ---------- */

  const stepCards = $$('.step-card');
  const journeyPanels = $$('.journey-panel');
  const windowStep = $('[data-window-step]');
  const noticeCard = $('[data-notice]');
  const noticeMarks = $$('[data-notice] mark');
  const draftTitle = $('#draft-title');
  const draftActions = $$('[data-draft-action]');
  const checkedCount = $('[data-checked-count]');
  const resultCount = $('[data-result-count]');
  const resultCountInline = $('[data-result-count-inline]');
  const resultObject = $('[data-result-object]');
  const panelForStep = { 1: 'source', 2: 'draft', 3: 'done' };
  const initialTitle = draftTitle ? draftTitle.defaultValue : '';

  let journeyStep = 1;
  let hasDraft = false;
  let confirmed = false;

  function checkedActions() {
    return draftActions.filter((box) => box.checked).length;
  }

  function refreshDraftCount() {
    if (checkedCount) checkedCount.textContent = `${checkedActions()} 项`;
  }

  function setJourney(step) {
    const focusWasInPanel = !!document.activeElement?.closest('.journey-panel');
    journeyStep = step;
    stepCards.forEach((card) => {
      const n = Number(card.dataset.step);
      const done = n < step || (n === 3 && confirmed);
      card.classList.toggle('is-active', n === step);
      card.classList.toggle('is-done', done);
      if (n === step) card.setAttribute('aria-current', 'step');
      else card.removeAttribute('aria-current');
    });
    if (windowStep) windowStep.textContent = `步骤 ${step} / 3`;
    journeyPanels.forEach((panel) => {
      panel.hidden = panel.dataset.panel !== panelForStep[step];
    });
    if (focusWasInPanel) { const visible = journeyPanels.find(panel => !panel.hidden); visible?.setAttribute('tabindex', '-1'); visible?.focus({ preventScroll: true }); }
  }

  function clearReadingState() {
    noticeCard?.classList.remove('is-reading');
    noticeMarks.forEach((mark) => mark.classList.remove('is-found'));
  }

  function runExtract(button) {
    hasDraft = true;
    confirmed = false;
    refreshDraftCount();
    setJourney(2);
    toast('固定样本已展开为草稿 · 未调用模型、未写入资料');
  }

  function runConfirm(button) {
    const selected = draftActions.filter(box => box.checked);
    if (!selected.length) { toast('至少保留一项行动，或先预览笔记草稿'); return; }
    confirmed = true;
    hasDraft = true;
    resultCount.textContent = `${selected.length} 项行动`;
    resultCountInline.textContent = String(selected.length);
    resultObject.textContent = draftTitle.value.trim() || initialTitle;
    const output = $('[data-result-actions]');
    output.replaceChildren();
    selected.forEach(box => {
      const row = document.createElement('div');
      row.className = 'mini-row is-new';
      const time = document.createElement('time'); time.textContent = '建议';
      const dot = document.createElement('span'); dot.className = 'mini-dot dot-blue';
      const body = document.createElement('div');
      const title = document.createElement('strong'); title.textContent = box.closest('label').querySelector('strong').textContent;
      const meta = document.createElement('small'); meta.textContent = box.closest('label').querySelector('small').textContent;
      body.append(title, meta); row.append(time, dot, body); output.append(row);
    });
    $$('.result-stages li').forEach((row,index) => {
      const field = $$('.stage-field input')[index];
      if (field && row.querySelector('small')) row.querySelector('small').textContent = field.value || '时间待确认';
    });
    setJourney(3);
    toast('已更新本窗口预览 · 不写入新版 Demo');
  }

  function resetJourney(announce = true) {
    confirmed = false;
    hasDraft = false;
    clearReadingState();
    draftActions.forEach((box) => {
      box.checked = true;
    });
    if (draftTitle) draftTitle.value = initialTitle;
    $$('.stage-field input').forEach(input => { input.value = input.defaultValue; });
    $('#journey-note-preview').hidden = true;
    $('[data-result-actions]').replaceChildren();
    refreshDraftCount();
    setJourney(1);
    if (announce) toast('演示已重置 · 从第一条通知重新开始');
  }

  stepCards.forEach((card) => {
    card.addEventListener('click', () => {
      const target = Number(card.dataset.step);
      if (target === journeyStep) return;
      if (target === 2 && !hasDraft) {
        toast('先点“整理这条通知”，生成一份待确认的草稿');
        return;
      }
      if (target === 3 && !confirmed) {
        toast('先确认草稿，它才会进入今天');
        return;
      }
      setJourney(target);
    });
  });

  draftActions.forEach((box) => box.addEventListener('change', () => { confirmed = false; refreshDraftCount(); setJourney(journeyStep); }));
  $$('.journey-panel input').forEach(input => input.addEventListener('input', () => { confirmed = false; $('#journey-note-preview').hidden = true; setJourney(journeyStep); }));

  $$('[data-source][data-goto-step]').forEach((chip) => {
    chip.addEventListener('click', () => {
      setJourney(1);
      $('#journey')?.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
    });
  });

  $$('[data-journey]').forEach((button) => {
    const action = button.dataset.journey;
    if (action === 'extract') button.addEventListener('click', () => runExtract(button));
    if (action === 'confirm') button.addEventListener('click', () => runConfirm(button));
    if (action === 'undo') {
      button.addEventListener('click', () => {
        confirmed = false;
        setJourney(2);
        toast('已撤销 · 回到待确认的草稿');
      });
    }
    if (action === 'reset') button.addEventListener('click', () => resetJourney());
    if (action === 'note') {
      button.addEventListener('click', () => { const preview = $('#journey-note-preview'); preview.hidden = false; preview.textContent = `笔记草稿预览：${draftTitle.value.trim() || initialTitle}。保留原通知与待确认问题；当前未保存。`; });
    }
  });

  /* ---------- workspace tabs ---------- */

  const viewTabs = $$('[data-view-tab]');
  const sideViews = $$('[data-side-view]');
  const appViews = $$('.app-view');
  const breadcrumb = $('[data-breadcrumb]');
  const viewNames = { today: '今天', items: '事项', object: '对象', calendar: '日历' };

  function setView(view, focusTab = false) {
    if (!viewNames[view]) return;
    viewTabs.forEach((tab) => {
      const active = tab.dataset.viewTab === view;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focusTab) tab.focus();
    });
    sideViews.forEach((item) => {
      if (item.dataset.sideView === view) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    appViews.forEach((panel) => {
      panel.hidden = panel.id !== `view-${view}`;
    });
    if (breadcrumb) breadcrumb.textContent = viewNames[view];
  }

  viewTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => setView(tab.dataset.viewTab));
    tab.addEventListener('keydown', (event) => {
      let next = null;
      if (event.key === 'ArrowRight') next = (index + 1) % viewTabs.length;
      if (event.key === 'ArrowLeft') next = (index - 1 + viewTabs.length) % viewTabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = viewTabs.length - 1;
      if (next === null) return;
      event.preventDefault();
      setView(viewTabs[next].dataset.viewTab, true);
    });
  });

  sideViews.forEach((item) => {
    item.addEventListener('click', () => setView(item.dataset.sideView));
  });

  $$('[data-scroll="workspace"]').forEach((button) => {
    button.addEventListener('click', () => {
      setView('today');
      $('#workspace')?.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
    });
  });

  /* ---------- item drawer ---------- */

  const drawer = $('[data-drawer]');
  const overlay = $('[data-drawer-overlay]');
  const drawerClose = $('[data-drawer-close]');
  const drawerTitle = $('[data-drawer-title]');
  const drawerMeta = $('[data-drawer-meta]');
  const drawerSource = $('[data-drawer-source]');
  const drawerNote = $('[data-drawer-note]');
  let lastFocus = null;
  let drawerOpen = false;

  function setDrawer(open, trigger) {
    if (!drawer || !overlay) return;
    drawerOpen = open;
    if (open) {
      lastFocus = trigger || document.activeElement;
      drawer.classList.add('is-open');
      drawer.setAttribute('aria-hidden', 'false');
      overlay.hidden = false;
      document.body.classList.add('is-locked');
      setTimeout(() => { if (drawerOpen) drawerClose?.focus(); }, 60);
    } else {
      drawer.classList.remove('is-open');
      drawer.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('is-locked');
      setTimeout(() => {
        if (!drawerOpen) overlay.hidden = true;
      }, 300);
      lastFocus?.focus?.();
      lastFocus = null;
    }
  }

  $$('[data-open-item]').forEach((button) => {
    button.addEventListener('click', () => {
      if (!drawer) return;
      if (drawerTitle) drawerTitle.textContent = button.dataset.itemTitle || '事项';
      if (drawerMeta) drawerMeta.textContent = button.dataset.itemMeta || '';
      if (drawerSource) drawerSource.textContent = button.dataset.itemSource || '演示数据';
      if (drawerNote) drawerNote.textContent = button.dataset.itemNote || '这条事项没有备注。';
      setMenu(false);
      setDrawer(true, button);
    });
  });

  drawerClose?.addEventListener('click', () => setDrawer(false));
  overlay?.addEventListener('click', () => setDrawer(false));

  drawer?.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const focusable = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', drawer).filter(
      (node) => !node.disabled && node.offsetParent !== null
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (drawerOpen) {
      setDrawer(false);
      return;
    }
    if (menuOpen) setMenu(false);
  });

  /* ---------- modules ---------- */

  const moduleToggles = $$('[data-module]');
  const moduleParts = $$('[data-module-part]');
  const moduleCount = $('[data-module-count]');
  const previewEmpty = $('[data-preview-empty]');
  const moduleNames = {
    courses: '课程表',
    items: '事项',
    notes: '笔记',
    calendar: '日历',
    reminders: '提醒',
    capture: '网页采集',
  };

  function refreshModules(announce) {
    let enabled = 0;
    moduleToggles.forEach((toggle) => {
      const on = toggle.checked;
      if (on) enabled += 1;
      toggle.setAttribute('aria-checked', String(on));
      moduleParts.forEach((part) => {
        if (part.dataset.modulePart === toggle.dataset.module) part.classList.toggle('is-off', !on);
      });
      if (announce && announce === toggle.dataset.module) {
        toast(`${moduleNames[toggle.dataset.module]}已${on ? '启用' : '关闭'} · ${on ? '重新出现在预览里' : '已有资料仍然保留'}`);
      }
    });
    if (moduleCount) moduleCount.textContent = String(enabled);
    if (previewEmpty) previewEmpty.hidden = enabled > 0;
  }

  moduleToggles.forEach((toggle) => {
    toggle.addEventListener('change', () => refreshModules(toggle.dataset.module));
  });

  refreshModules();

  /* ---------- cloud vision demo ---------- */

  const cloudPanel = $('[data-cloud]');
  const cloudButton = $('[data-cloud-sync]');
  const cloudStatus = $('[data-cloud-status]');
  const cloudAccount = $('[data-cloud-account]');
  let syncing = false;
  let syncedOnce = false;

  async function runSync() {
    if (!cloudPanel || !cloudButton || syncing) return;
    syncing = true;
    cloudButton.disabled = true;
    cloudPanel.classList.remove('is-synced');
    cloudPanel.classList.add('is-syncing');
    if (cloudStatus) cloudStatus.textContent = '正在加密上传演示数据…';
    await wait(1800);
    cloudPanel.classList.remove('is-syncing');
    cloudPanel.classList.add('is-synced');
    if (cloudStatus) cloudStatus.textContent = syncedOnce ? '已是最新 · 3 台设备均已同步' : '已同步 3 台设备 · 刚刚';
    if (cloudAccount) cloudAccount.textContent = '已登录 · 张同学（演示）';
    const label = cloudButton.querySelector('span');
    if (label) label.textContent = '再同步一次';
    cloudButton.disabled = false;
    syncing = false;
    toast(syncedOnce ? '已是最新 · 概念演示，没有上传任何数据' : '同步完成 · 概念演示，没有上传任何数据');
    syncedOnce = true;
  }

  cloudButton?.addEventListener('click', runSync);

  /* ---------- generic demo toasts ---------- */

  $$('[data-toast]').forEach((button) => {
    button.addEventListener('click', () => toast(button.dataset.toast));
  });

  /* ---------- initial state ---------- */

  refreshDraftCount();
  setJourney(1);
})();
