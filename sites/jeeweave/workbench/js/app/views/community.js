(function () {
  'use strict';

  const plugins = [
    { id: 'focus', name: '番茄钟', desc: '用专注时段和短休息把一项任务推进一小步。', preview: ['选择 25 分钟或自定时长', '开始计时，可暂停或继续', '结束后查看专注记录'], downloads: 1264, likes: 184 },
    { id: 'refman', name: '文献清单', desc: '记录待读论文、阅读状态与引用信息。', preview: ['将论文加入待阅读清单', '浏览标题、作者及来源', '读完后更新状态和备忘'], downloads: 936, likes: 126 },
    { id: 'exam', name: '备考', desc: '把考试日期、复习目标和每日安排放在一起。', preview: ['核对考试日期', '为各科设置复习目标', '预览并确认复习安排'], downloads: 1058, likes: 163 },
    { id: 'belongings', name: '物品与期限', desc: '追踪借还、保修和归还记录。', preview: ['添加一项借用物品', '核对预计归还日期', '归还后在历史中查看记录'], downloads: 728, likes: 89 },
  ];
  const templates = [
    { id: 'tpl-community-exam-review', name: '考前三天复习计划', desc: '用错题归类和限时回测决定最后一天复习什么。', preview: ['第一天：按知识点整理错题', '第二天：限时重做高频错题', '第三天：回看仍未掌握的知识点'], price: 60, downloads: 852, likes: 141 },
    { id: 'tpl-community-reading', name: '读论文的第一遍', desc: '先判断论文是否值得精读，再留下可复用的笔记。', preview: ['读摘要和讨论，写下研究问题', '看主图并标出支持结论的证据', '记录一个疑问和后续阅读方向'], price: 40, downloads: 672, likes: 98 },
    { id: 'tpl-community-project', name: '小组作业开工清单', desc: '把交付物、分工和汇合时间在第一次讨论时定下来。', preview: ['核对作业要求和最终截止时间', '按交付物分工并约定汇合节点', '预留一轮合稿和统一检查'], price: 30, downloads: 514, likes: 77 },
    { id: 'tpl-community-weekly', name: '周末复盘十五分钟', desc: '把下周要补办的事带走，把可以放下的事留在本周。', preview: ['回看未完成事项，决定延期或结束', '选出下周最重要的一件事', '为第一步留出一段时间'], price: 0, downloads: 429, likes: 63 },
  ];
  const catalog = [...plugins, ...templates];

  function create(api) {
    const search = api.$('#community-search');
    const view = api.$('[data-view="community"]');
    let filter = 'all';
    const isTemplate = entry => entry.price !== undefined;
    const priceLabel = entry => entry.price ? entry.price + ' 铢' : '免费';
    const liked = entry => api.store.communityLikes?.[entry.id] === true;
    const acquired = entry => isTemplate(entry)
      ? api.templateRecords().some(item => item.id === entry.id)
      : api.installStage(entry.id) !== 'not-downloaded';
    const number = new Intl.NumberFormat('zh-CN');

    function stats(entry) {
      const localDownload = isTemplate(entry) ? acquired(entry)
        : acquired(entry) && Object.hasOwn(api.store.installs || {}, entry.id);
      return '下载 ' + number.format(entry.downloads + Number(localDownload))
        + ' · 点赞 ' + number.format(entry.likes + Number(liked(entry)));
    }

    function render() {
      const query = search.value.trim().toLocaleLowerCase();
      const visible = entry => (filter !== 'owned' || acquired(entry)) &&
        [entry.name, entry.desc, ...entry.preview].some(text => text.toLocaleLowerCase().includes(query));
      const shownPlugins = filter === 'templates' ? [] : plugins.filter(visible);
      const shownTemplates = filter === 'plugins' ? [] : templates.filter(visible);
      renderSection('#community-plugins', shownPlugins);
      renderSection('#community-templates', shownTemplates);
      api.$('#community-plugin-section').hidden = shownPlugins.length === 0;
      api.$('#community-template-section').hidden = shownTemplates.length === 0;
      api.$('#community-empty').hidden = shownPlugins.length + shownTemplates.length > 0;
    }

    function renderSection(selector, entries) {
      api.$(selector).innerHTML = entries.map(entry => (
        '<article class="panel community-card"><div class="community-card-head"><h3>' + api.esc(entry.name)
        + '</h3><strong class="community-price">' + (entry.price ? '<svg class="icon zhu-icon" aria-hidden="true"><use href="#i-zhu"/></svg>' : '')
        + priceLabel(entry) + '</strong></div><p>'
        + api.esc(entry.desc) + '</p><div class="community-card-foot"><span>' + stats(entry)
        + (acquired(entry) ? ' · 已获取' : '') + '</span><div class="community-card-actions">'
        + '<button class="btn btn-ghost btn-sm" type="button" data-community-detail="'
        + entry.id + '" aria-label="查看' + api.esc(entry.name) + '">详情</button>'
        + (isTemplate(entry) && acquired(entry) ? '<button class="btn btn-primary btn-sm" type="button" data-community-apply="'
          + entry.id + '" aria-label="应用' + api.esc(entry.name) + '">应用</button>' : '')
        + '</div></div></article>'
      )).join('');
    }

    function openDetail(entry) {
      const template = isTemplate(entry);
      const owned = acquired(entry);
      const balance = api.membership.getBalance();
      const shortOfPoints = template && !owned && balance < entry.price;
      let label = template ? (entry.price ? '兑换模板' : '领取模板') : '下载插件';
      if (owned) label = template ? '应用到工作台' : '查看功能管理';
      if (shortOfPoints) label = '查看余额';
      else if (template && entry.price && !owned) label += ' · ' + entry.price + ' 铢';
      const balanceNote = !template || owned || !entry.price ? '' : '<section class="account-section"><h3>兑换信息</h3>'
        + '<p>可用余额 ' + number.format(balance) + ' 铢。'
        + (shortOfPoints ? '还差 ' + number.format(entry.price - balance) + ' 铢。'
          : '兑换后剩余 ' + number.format(balance - entry.price) + ' 铢。')
        + '</p></section>';
      const applyNote = template ? '<section class="account-section"><h3>可接入的功能</h3><p>'
        + api.esc(api.skillDestinations(entry.id).join('、'))
        + '。应用前可选择功能、关联对象与日期，并预览将新增的记录。</p></section>' : '';
      api.openFormDrawer(entry.name, priceLabel(entry) + ' · ' + stats(entry),
        '<div class="account-manager"><section class="account-section"><h3>简介</h3><p>' + api.esc(entry.desc)
        + '</p></section><section class="account-section"><h3>内容预览</h3><ol class="template-steps">'
        + entry.preview.map(step => '<li>' + api.esc(step) + '</li>').join('')
        + '</ol></section>' + applyNote + balanceNote + '</div>',
        '<button class="btn btn-ghost btn-sm" type="button" id="community-like" aria-pressed="' + liked(entry) + '">'
        + (liked(entry) ? '已点赞' : '点赞') + '</button><span class="spacer"></span>'
        + '<button class="btn btn-primary btn-sm" type="button" id="community-acquire">' + label + '</button>');
      const heading = api.$('#drawer-title');
      heading.tabIndex = -1;
      heading.focus();

      api.$('#community-like').addEventListener('click', () => {
        if (!api.commit('communityLikes', () => {
          api.store.communityLikes = { ...api.store.communityLikes, [entry.id]: !liked(entry) };
        })) return;
        render();
        openDetail(entry);
        api.$('#community-like').focus();
      });

      api.$('#community-acquire').addEventListener('click', () => {
        if (template && owned) {
          api.openSkillApplication(entry.id);
          return;
        }
        if (owned || shortOfPoints) {
          api.closeEditor();
          api.go(shortOfPoints ? 'settings-membership' : 'plugins');
          return;
        }
        const ok = template
          ? api.membership.redeemTemplate({ id: entry.id, name: entry.name, objectId: '', steps: entry.preview }, entry.price)
          : api.setInstallStage(entry.id, 'downloaded');
        if (!ok) return;
        render();
        openDetail(entry);
        api.showToast(template ? '已获取方案，可预览并应用到工作台' : '插件已下载，可在功能管理启用');
      });
    }

    search.addEventListener('input', render);
    view.addEventListener('click', event => {
      const apply = event.target.closest('[data-community-apply]');
      if (apply) {
        api.openSkillApplication(apply.dataset.communityApply);
        return;
      }
      const tab = event.target.closest('[data-community-filter]');
      if (tab) {
        filter = tab.dataset.communityFilter;
        view.querySelectorAll('[data-community-filter]').forEach(button => {
          button.setAttribute('aria-pressed', String(button === tab));
        });
        render();
        return;
      }
      const trigger = event.target.closest('[data-community-detail]');
      if (!trigger) return;
      const entry = catalog.find(item => item.id === trigger.dataset.communityDetail);
      if (entry) openDetail(entry);
    });

    return { render };
  }

  window.JWAppCommunity = { create };
})();
