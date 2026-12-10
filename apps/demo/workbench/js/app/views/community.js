(function () {
  'use strict';

  const plugins = [
    { id: 'focus', name: '番茄钟', desc: '按设定的时长集中处理一件事。', preview: ['选择 25 分钟或自定时长', '开始计时，可暂停或继续', '需要时重置计时'], downloads: 1264, likes: 184 },
    { id: 'refman', name: '文献清单', desc: '记下待读论文的来源、年份和关联对象。', preview: ['将论文加入待读清单', '在列表里筛选阅读状态', '打开详情查看来源、年份和关联对象'], downloads: 936, likes: 126 },
    { id: 'exam', name: '备考', desc: '把考试日期、复习目标和每日安排放在一起。', preview: ['核对考试日期', '为各科设置复习目标', '预览并确认复习安排'], downloads: 1058, likes: 163 },
    { id: 'belongings', name: '物品与期限', desc: '追踪借还、保修和归还记录。', preview: ['添加一项借用物品', '核对预计归还日期', '归还后在历史中查看记录'], downloads: 728, likes: 89 },
  ];
  const templates = [
    {
      id: 'tpl-community-exam-review', name: '考前三天复习计划', desc: '用错题归类和限时回测决定最后一天复习什么。',
      price: 60, downloads: 852, likes: 141,
      preview: [
        '诊断薄弱点：列出考纲知识点，从旧作业各抽一道题；标记不会、算错或审题错，选出最影响得分的三类。',
        '限时重做：给三类错题各安排一组同型题；闭卷作答并记耗时，订正时给每类写一句下次先检查什么。',
        '最后回测：只抽测仍会错的类型；把公式、解题触发条件和易错点写成一页，并确认考试时间和所需物品。',
      ],
    },
    {
      id: 'tpl-community-reading', name: '读论文的第一遍', desc: '先判断论文是否值得精读，再留下可复用的笔记。',
      price: 40, downloads: 672, likes: 98,
      preview: [
        '定位问题：记下题目、DOI 和一句研究问题；标出作者最想证明的结论，以及与你项目的关联。',
        '读证据：选一张主图，写清对照组、测量指标和变化方向；记录这张图最直接支持哪条结论。',
        '留决策：写一条可引用的发现、一项限制和一个待核查的问题；给论文标记精读、略读或暂缓。',
      ],
    },
    {
      id: 'tpl-community-project', name: '小组作业开工清单', desc: '把交付物、分工和汇合时间在第一次讨论时定下来。',
      price: 30, downloads: 514, likes: 77,
      preview: [
        '核对交付：列评分项、截止时间和提交格式；把老师要求与小组自行设定的目标分开记。',
        '确认分工：给每项交付指定一位负责人，写清输出、交接对象和最晚交接时间。',
        '安排合稿：预留合并和复核；指定提交人，检查文件命名、引用和链接权限。',
      ],
    },
    {
      id: 'tpl-community-weekly', name: '周末复盘十五分钟', desc: '把下周要补办的事带走，把可以放下的事留在本周。',
      price: 0, downloads: 429, likes: 63,
      preview: [
        '回看 5 分钟：打开本周事项和日历，圈出卡住的任务，分别决定继续、改期或结束。',
        '选重点 5 分钟：写下下周最重要的一件事，列出完成标志和最可能挡住它的事情。',
        '排第一步 5 分钟：约一个能开始的时段、备好第一份资料，并写下被打断时可退到哪一天。',
      ],
    },
    {
      id: 'tpl-community-semester-reset', name: '开学七天整理', desc: '整理课表、课程资料和每周固定的学习时间。',
      price: 0, downloads: 0, likes: 0,
      preview: [
        '校对课表：核对上课周次、教室和老师，把仍待确认的课程单独标记。',
        '整理课程入口：每门课建立一个对象，收好教学平台、课程群和课件链接。',
        '登记关键日：从教学大纲提取作业、实验和考试日期，注明来源及待确认项。',
        '安排固定时段：先锁定通勤和固定课程，给最吃力的课保留一次课后整理。',
        '试跑一周：回看重复提醒和空档，调整容易撞车的安排，保存一份可恢复的备份。',
      ],
    },
    {
      id: 'tpl-community-lecture-recall', name: '课后四步回顾', desc: '用回忆和自测把一节课变成下一次可复习的材料。',
      price: 0, downloads: 0, likes: 0,
      preview: [
        '合上笔记先回忆：写出三个概念及其关系，圈出只能说出名词的地方。',
        '带着疑问核对：对照课件改正误解，给每个未解问题记页码或例题编号。',
        '做两道自测：一道考定义，一道换一个情境应用；先写答案再核对。',
        '安排后续：把仍答不出的点变成复习事项，留下题目、所需资料和完成标准。',
      ],
    },
    {
      id: 'tpl-community-literature-matrix', name: '文献综述证据矩阵', desc: '把检索、筛选和证据抽取拆成可核查的工作。',
      price: 70, downloads: 0, likes: 0,
      preview: [
        '定边界：明确研究问题、近义词和纳入条件，写下检索库、日期和首版检索式。',
        '试检索：挑少量结果检查漏检和误检，补充关键词后记录修改原因。',
        '筛摘要：去重后标记纳入、排除和待定，给排除保留短理由。',
        '建证据矩阵：逐篇记研究对象、方法、关键结果、局限和原文页码。',
        '组织结论：按问题聚类，相冲突的研究并列记下差异和下一轮要查的问题。',
      ],
    },
    {
      id: 'tpl-community-lab-week', name: '实验周准备与交接', desc: '适用于一般实验室的排程、记录与文件交接。',
      price: 50, downloads: 0, likes: 0,
      preview: [
        '明确目标：写下这一周想验证的问题、负责人、预约时段和完成标准。',
        '准备记录：建立带日期和版本的记录表，标注所用设备、资料和数据保存位置。',
        '执行前核对：按实验室现行流程检查授权、场地预约和设备状态，预留异常记录位置。',
        '整理输出：原始结果与处理结果分开保存，在记录中补齐对应关系和处理版本。',
        '交接复盘：写清已完成、异常、未决事项及下次接手人，验证文件链接可访问。',
      ],
    },
    {
      id: 'tpl-community-presentation', name: '组会汇报五步准备', desc: '围绕一个研究问题组织图表、讲稿和问答。',
      price: 50, downloads: 0, likes: 0,
      preview: [
        '定主题：写一句听众听完后应带走的结论，核对时长和听众背景。',
        '排证据：为结论挑两到三张图，每张图写下它要回答的问题。',
        '写讲稿：先讲研究问题和判断依据，再用图解释不确定性与下一步。',
        '限时试讲：计时录一遍，删掉超时段落，记下卡顿和需要补标注的图。',
        '整理问答：列三个可能追问，准备对应数据位置，导出并试开最终文件。',
      ],
    },
    {
      id: 'tpl-community-application-deadline', name: '报名材料截止倒排', desc: '为竞赛、奖学金或项目申请预留审核与提交时间。',
      price: 40, downloads: 0, likes: 0,
      preview: [
        '查要求：把官方通知的链接、提交时区和必交／可选材料逐项记下来。',
        '收集证明：标出需要老师或机构出具的材料，写明联系人和最晚收件时间。',
        '做初稿：按评审要求整理正文，逐项核对文件格式、页数和大小限制。',
        '交叉复核：请同伴从提交入口逆向检查，确认命名、签字和附件权限。',
        '留提交回执：提交后保存成功页面或邮件，在登记表记录版本和时间。',
      ],
    },
    {
      id: 'tpl-community-competition-demo', name: '参赛 Demo 发布前自查', desc: '检查陌生评委能否打开作品并完成主体验。',
      price: 60, downloads: 0, likes: 0,
      preview: [
        '选主流程：用一句话写清评委要完成的任务，准备一份虚构并可重置的样例。',
        '查陌生入口：用未登录窗口打开作品网址、介绍帖和首图，记录加载失败的入口。',
        '走主流程：按评委视角执行一次，并试一次出错后返回，记录阻塞点。',
        '核材料：确认版本、截图、体验步骤和功能说明一致，收好需要提交的文件和链接。',
        '留交付凭据：记录构建版本和公开链接，保存提交回执，并回到参赛中心核对状态。',
      ],
    },
    {
      id: 'tpl-community-monthly-budget', name: '月初预算和月底对账', desc: '把固定支出、日常额度和实际流水对起来。',
      price: 0, downloads: 0, likes: 0,
      preview: [
        '列固定支出：写下本月必要支出和日期，给不确定金额单独留一行。',
        '定日常额度：按餐饮、交通和学习等类别分配预算，留出一笔机动金。',
        '周中抽查：对照账单找漏记或重复，标注异常金额及核对依据。',
        '月底对账：记录预算与实际差额，给偏差最大的类别写一条下月可执行的调整。',
      ],
    },
  ];
  const catalog = [...plugins, ...templates];

  function create(api) {
    const search = api.$('#community-search');
    const view = api.$('[data-view="community"]');
    let filter = 'all';
    const isTemplate = entry => entry.price !== undefined;
    const priceLabel = entry => entry.price ? entry.price + ' 铢' : '免费';
    const acquired = entry => isTemplate(entry)
      ? api.templateRecords().some(item => item.id === entry.id)
      : api.installStage(entry.id) !== 'not-downloaded';
    const liked = entry => acquired(entry) && api.store.communityLikes?.[entry.id] === true;
    const number = new Intl.NumberFormat('zh-CN');

    function info(entry) {
      return { id: entry.id, title: entry.name, kind: isTemplate(entry) ? 'templates' : 'plugins',
        desc: entry.desc, price: entry.price || 0, liked: liked(entry), owned: acquired(entry),
        status: priceLabel(entry) + (api.internal.enabled ? ' · ' + stats(entry) : '') + (acquired(entry) ? ' · 已获取' : '') };
    }

    function find(id) {
      const entry = catalog.find(item => item.id === id);
      if (!entry) throw Error('找不到社区条目，请先用 /community.find 查询。');
      return entry;
    }

    function list(text, kind) {
      const term = (text || '').trim().toLocaleLowerCase();
      return catalog.filter(entry => (!kind || kind === 'all' || (kind === 'owned' ? acquired(entry) : kind === info(entry).kind)) &&
        [entry.id, entry.name, entry.desc, ...entry.preview].some(value => value.toLocaleLowerCase().includes(term))).map(info);
    }

    function setLike(entry, next) {
      if (!acquired(entry)) return false;
      if (!api.commit('communityLikes', () => {
        api.store.communityLikes = { ...api.store.communityLikes, [entry.id]: next };
      })) return false;
      render();
      return true;
    }

    function acquire(entry) {
      if (acquired(entry) || !api.membership.canRedeem(entry.price || 0)) return false;
      return isTemplate(entry)
        ? api.membership.redeemTemplate({ id: entry.id, name: entry.name, objectId: '', steps: entry.preview }, entry.price)
        : api.setInstallStage(entry.id, 'downloaded');
    }

    function stats(entry) {
      const localDownload = isTemplate(entry) ? acquired(entry)
        : acquired(entry) && Object.hasOwn(api.store.installs || {}, entry.id);
      return '下载 ' + number.format(entry.downloads + Number(localDownload))
        + ' · 点赞 ' + number.format(entry.likes + Number(liked(entry)));
    }

    const icon = id => '<svg class="icon icon-sm" aria-hidden="true"><use href="#i-' + id + '"/></svg>';
    function metrics(entry) {
      if (!api.internal.enabled) return '';
      const localDownload = isTemplate(entry) ? acquired(entry) : acquired(entry) && Object.hasOwn(api.store.installs || {}, entry.id);
      const downloads = number.format(entry.downloads + Number(localDownload));
      const likes = number.format(entry.likes + Number(liked(entry)));
      return '<span class="community-metrics"><span role="img" aria-label="下载量 ' + downloads + '" title="下载量">' + icon('download') + downloads
        + '</span><span role="img" aria-label="点赞量 ' + likes + '" title="点赞量">' + icon('heart') + likes + '</span></span>';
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
        + api.esc(entry.desc) + '</p><div class="community-card-foot">' + metrics(entry)
        + '<div class="community-card-actions">'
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
      const shortOfPoints = template && !owned && !api.membership.canRedeem(entry.price);
      let label = template ? (entry.price ? '兑换模板' : '领取模板') : '下载插件';
      if (owned) label = template ? '应用到工作台' : '查看功能管理';
      if (shortOfPoints) label = '查看余额';
      else if (template && entry.price && !owned) label += ' · ' + entry.price + ' 铢';
      const balanceNote = !template || owned || !entry.price ? '' : api.internal.unlimited
        ? '<section class="account-section"><h3>兑换信息</h3><p>使用无限测试铢，普通余额不扣减。</p></section>'
        : '<section class="account-section"><h3>兑换信息</h3>'
        + '<p>可用余额 ' + number.format(balance) + ' 铢。'
        + (shortOfPoints ? (balance < entry.price ? '还差 ' + number.format(entry.price - balance) + ' 铢。' : '注册赠礼和本机余额需要单独扣款。')
          : '从' + api.membership.redemptionSource(entry.price) + '扣款，兑换后总余额 ' + number.format(balance - entry.price) + ' 铢。')
        + '</p></section>';
      const applyNote = template ? '<section class="account-section"><h3>可接入的功能</h3><p>'
        + api.esc(api.skillDestinations(entry.id).join('、'))
        + '。应用前可选择功能、关联对象与日期，并预览将新增的记录。</p></section>' : '';
      const likeLabel = !owned ? '获取后可点赞' : liked(entry) ? '取消点赞' : '点赞';
      api.openFormDrawer(entry.name, priceLabel(entry),
        '<div class="account-manager">' + metrics(entry) + '<section class="account-section"><h3>简介</h3><p>' + api.esc(entry.desc)
        + '</p></section><section class="account-section"><h3>内容预览</h3><ol class="template-steps">'
        + entry.preview.map(step => '<li>' + api.esc(step) + '</li>').join('')
        + '</ol></section>' + applyNote + balanceNote + '</div>',
        '<button class="btn btn-ghost btn-sm community-icon-action" type="button" id="community-like" data-community-command="/community.update -i ' + entry.id + (liked(entry) ? ' -u' : ' -l') + '" aria-pressed="' + liked(entry) + '" aria-label="' + likeLabel + '" title="' + likeLabel + '"' + (owned ? '' : ' disabled') + '>'
        + icon('heart') + '</button><span class="spacer"></span>'
        + '<button class="btn btn-primary btn-sm" type="button" id="community-acquire" data-community-command="'
        + (shortOfPoints ? '/view.settings.membership' : owned ? (template ? '/community.apply -i ' + entry.id : '/view.plugins') : '/community.update -i ' + entry.id + ' -g')
        + '" aria-label="' + label + '" title="' + label + '">' + (owned || shortOfPoints ? label : icon('download')) + '</button>');
      const heading = api.$('#drawer-title');
      heading.tabIndex = -1;
      heading.focus();

      api.$('#community-like').addEventListener('click', () => {
        if (!setLike(entry, !liked(entry))) return;
        openDetail(entry);
        api.$('#community-like').focus();
      });

      api.$('#community-acquire').addEventListener('click', async event => {
        const button = event.currentTarget;
        if (template && owned) {
          api.openSkillApplication(entry.id);
          return;
        }
        if (owned || shortOfPoints) {
          api.closeEditor();
          api.go(shortOfPoints ? 'settings-membership' : 'plugins');
          return;
        }
        if (!api.requireWorkspaceAccount()) return;
        button.disabled = true;
        try {
          const saved = acquire(entry);
          if (!(saved instanceof Promise ? await saved : saved)) return;
          render();
          if (button.isConnected) openDetail(entry);
          api.showToast(template ? '已获取方案，可预览并应用到工作台' : '插件已下载，可在功能管理启用');
        } catch (error) {
          if (button.isConnected) api.showToast(error.message || '兑换失败，请重试。');
        } finally {
          button.disabled = false;
        }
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

    return {
      render, list, describe: id => info(find(id)), balance: api.membership.getBalance,
      testing: () => api.internal.enabled,
      canRedeem: api.membership.canRedeem, redemptionSource: api.membership.redemptionSource,
      hasPlugin: id => plugins.some(entry => entry.id === id),
      openPlugin: id => {
        const entry = plugins.find(item => item.id === id);
        if (!entry) return;
        api.go('community');
        openDetail(entry);
      },
      open: id => openDetail(find(id)),
      apply: id => {
        const entry = find(id);
        if (!isTemplate(entry) || !acquired(entry)) throw Error('请先获取这个社区方案。');
        api.openSkillApplication(id);
      },
      update: (id, action) => {
        const entry = find(id);
        function finish(saved) {
          if (!saved) throw Error('社区操作未保存，请刷新状态后重试。');
          render();
          return info(entry);
        }
        if (!api.requireWorkspaceAccount()) return false;
        const saved = action === 'acquire' ? acquire(entry) : setLike(entry, action === 'like');
        return saved instanceof Promise ? saved.then(finish) : finish(saved);
      }
    };
  }

  if (typeof module === 'object' && module.exports) module.exports = templates;
  else window.JWAppCommunity = { create, templates };
})();
