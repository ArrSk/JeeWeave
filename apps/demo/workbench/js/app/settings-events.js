(function () {
  'use strict';

  var SOURCE_OPTIONS = [
    ['chat', '群消息'], ['email', '邮件'], ['web', '网页'],
    ['voice', '语音'], ['photo', '拍照'], ['note', '其他']
  ];

  function prepareNotice(input, hasObject = () => false) {
    var text = input.text.trim();
    if (!text || text.length > 400) throw Error('请填写 1 到 400 字的原文。');
    var objectId = input.object || '';
    if (objectId && !hasObject(objectId)) throw Error('所属对象不存在。');
    var source = input.source || 'note';
    if (!SOURCE_OPTIONS.some(option => option[0] === source)) throw Error('收件来源无效。');
    var remark = input.remark?.trim() || '';
    if (remark.length > 120) throw Error('备注最多 120 字。');
    return { source: source, text: text, meta: remark || '手动收进 · 今天', type: 'task', objectId: objectId };
  }

  // 设置、备份、收件、模板/复盘与本地账户的入口。
  function install(api) {
    var $ = api.$;
    var backupReadId = 0;

    // 设置页按钮
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-show-guide]')) {
        e.preventDefault();
        api.showGuide();
        return;
      }
      if (e.target.closest('[data-export-json]')) {
        e.preventDefault();
        api.exportJSON();
        return;
      }
      if (e.target.closest('[data-import-json]')) {
        e.preventDefault();
        var picker = api.$('#backup-input');
        if (picker) picker.click();
        return;
      }
      if (e.target.closest('[data-import-examples]')) {
        var session = api.workspaceSession();
        if (!session || !api.personalWorkspace()) return;
        api.openFormDrawer('导入示例', '为当前账号添加虚构资料',
          '<p>添加课程、事项、收件、项目和随记等演示资料。已有记录会保留，示例也可以像普通记录一样编辑。</p>' +
          '<p class="edit-error" data-example-error role="alert" hidden></p>',
          '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-example-confirm>确认导入</button>');
        $('[data-example-confirm]').addEventListener('click', function () {
          if (session === api.workspaceSession() && api.importExamples()) {
            api.showToast('已添加示例资料');
            $('#settings-title').focus();
            return;
          }
          var message = $('[data-example-error]');
          message.textContent = '当前工作区无法写入示例。请确认账号和工作区状态后重试。';
          message.hidden = false;
        });
        $('#drawer .drawer-foot [data-close-edit]').focus();
        return;
      }
      if (e.target.closest('[data-reset-workspace]')) {
        e.preventDefault();
        openResetConfirm();
        return;
      }
    });

    function workspaceSnapshot() {
      var { updatedAt, ...content } = api.store;
      return JSON.stringify(content);
    }

    document.addEventListener('change', function (e) {
      var input = e.target;
      if (!input || input.id !== 'backup-input') return;
      var file = input.files && input.files[0];
      if (!file) return;
      input.value = '';
      var readId = ++backupReadId;
      var before = workspaceSnapshot();
      var session = api.workspaceSession();
      var isCurrentRead = function () {
        return readId === backupReadId && session === api.workspaceSession() && !!$('[data-view="settings"][data-active] [data-settings-page="data"]:not([hidden])');
      };
      var reader = new FileReader();
      reader.onload = function () {
        if (!isCurrentRead()) return;
        var text = String(reader.result || '');
        var parsed;
        try { parsed = JSON.parse(text); }
        catch (error) { api.showToast('无法读取备份：文件不是有效 JSON'); return; }
        var preview = api.validateBackup(parsed);
        if (!preview.ok) {
          api.showToast('无法读取备份：' + preview.reason);
          return;
        }
        var summary = preview.summary;
        api.openFormDrawer('恢复备份', '请核对将要恢复的工作区',
          '<div class="edit-form"><p class="field-box">' + api.esc(file.name) + '</p>' +
          '<p>' + summary.blocks + ' 条安排、' + summary.courses + ' 条课程、' +
            summary.inbox + ' 条收件、' + summary.notes + ' 篇随记、' + summary.costs + ' 条账目。</p>' +
          '<p class="edit-hint">确认后，这份备份将替换当前工作区。</p>' +
          '<p class="edit-error" data-backup-error role="alert" hidden></p></div>',
          '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-backup-confirm>确认恢复</button>');
        $('[data-backup-confirm]').addEventListener('click', function () {
          var result = !isCurrentRead() || workspaceSnapshot() !== before
            ? { ok: false, reason: '工作区已变化，请重新选择备份文件。' }
            : api.importBackup(text);
          if (!result.ok) {
            var message = $('[data-backup-error]');
            message.textContent = result.reason;
            message.hidden = false;
            return;
          }
          api.showToast('已恢复：' + summary.blocks + ' 条安排、' +
            summary.notes + ' 篇随记、' + summary.costs + ' 条账目');
        });
        $('#drawer .drawer-foot [data-close-edit]').focus();
      };
      reader.onerror = function () { if (isCurrentRead()) api.showToast('读取文件失败'); };
      reader.readAsText(file);
    });

    function openResetConfirm() {
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      if (drawerTitle) drawerTitle.textContent = api.personalWorkspace() ? '清空个人工作区？' : '清空并恢复示例？';
      if (drawerSub) drawerSub.textContent = '这一步不可撤销';

      drawerBody.innerHTML =
        '<div class="edit-form">' +
          '<p class="edit-hint">' + (api.personalWorkspace() ? '当前安排、收件、随记和账目将被清空。' : '当前安排、收件、随记和账目将换成最初的示例数据。') + '</p>' +
          '<p class="edit-hint"><b>建议先导出一份备份。</b></p>' +
        '</div>';

      var foot = drawerBody.parentElement.querySelector('.drawer-foot');
      if (foot) {
        foot.innerHTML =
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<span class="spacer"></span>' +
          '<button class="btn btn-primary btn-sm" type="button" data-reset-confirm>确认清空</button>';
      }
      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
    }

    document.addEventListener('click', function (e) {
      if (!e.target.closest('[data-reset-confirm]')) return;
      api.resetWorkspace();
    });

    /* ============================================================
       25. 收进来：新增一条收件
       ============================================================ */

    function prepareInbox(input) {
      return prepareNotice(input, id => Object.hasOwn(api.OBJECTS, id));
    }

    function saveInbox(fields) {
      if (fields.objectId && !Object.hasOwn(api.OBJECTS, fields.objectId)) throw Error('所属对象已不存在，请重新选择。');
      var notice = Object.assign({ id: 'ib-' + crypto.randomUUID() }, fields);
      if (!api.commit('inbox', function () { api.store.inbox = [notice].concat(api.store.inbox); })) throw Error(api.lastSaveError || '收件保存失败，原文仍在此处。');
      api.renderInbox();
      api.syncNavBadges();
      return notice;
    }

    function openNewInbox() {
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      if (drawerTitle) drawerTitle.textContent = '收进来';
      if (drawerSub) drawerSub.textContent = '先接住原文，之后再决定归到哪';

      var srcOptions = SOURCE_OPTIONS.map(function (s) {
        return '<option value="' + s[0] + '">' + s[1] + '</option>';
      }).join('');

      drawerBody.innerHTML =
        '<form class="edit-form" id="inbox-form">' +
          '<div class="edit-field">' +
            '<label for="inbox-text">原文</label>' +
            '<textarea id="inbox-text" rows="4" maxlength="400" placeholder="粘贴一段群消息、邮件或网页摘录…"></textarea>' +
          '</div>' +
          '<div class="edit-field"><label for="inbox-source">来源</label>' +
            '<select id="inbox-source">' + srcOptions + '</select></div>' +
          api.objectPicker('inbox-object', '关联对象', '') +
          '<div class="edit-field"><label for="inbox-remark">备注</label><input id="inbox-remark" maxlength="120"></div>' +
          '<p class="edit-hint">原文先存入收件箱。整理时再选日程或提醒，并核对日期和时间。</p>' +
          '<p class="edit-error" id="inbox-error" hidden></p>' +
        '</form>';

      var foot = drawerBody.parentElement.querySelector('.drawer-foot');
      if (foot) {
        foot.innerHTML = '<span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-inbox-save>收进来</button>';
      }

      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
      setTimeout(function () { var t = api.$('#inbox-text'); if (t) t.focus(); }, 130);
    }

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-new-inbox]')) {
        e.preventDefault();
        openNewInbox();
        return;
      }
      if (!e.target.closest('[data-inbox-save]')) return;

      var textEl = api.$('#inbox-text');
      var srcEl = api.$('#inbox-source');
      var objEl = api.$('#inbox-object');
      var errEl = api.$('#inbox-error');

      var text = (textEl.value || '').trim();
      if (!text) {
        if (errEl) { errEl.textContent = '原文不能为空'; errEl.hidden = false; }
        textEl.focus();
        return;
      }

      try {
        saveInbox(prepareInbox({ text: text, source: srcEl.value, object: objEl.value, remark: api.$('#inbox-remark').value }));
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
        return;
      }
      api.closeEditor();
      api.showToast('已收进收件箱');
    });

    document.addEventListener('click', function (event) {
      var target = event.target;
      if (target.closest('[data-new-template]')) { api.openTemplateEditor(null); return; }
      var edit = target.closest('[data-edit-template]');
      if (edit) {
        var template = api.templateRecords().find(function (item) { return item.id === edit.dataset.editTemplate; });
        if (template) api.openTemplateEditor(template);
        return;
      }
      var mode = target.closest('[data-review-view]');
      if (mode) { api.applyReviewView(mode.dataset.reviewView); return; }
      var follow = target.closest('[data-review-follow]');
      if (follow) {
        var block = api.findBlock(follow.dataset.reviewFollow);
        if (block && !block.done && api.featureOn('tasks')) api.openReviewFollowup(block);
        return;
      }
      var toggle = target.closest('[data-review-toggle]');
      if (toggle) {
        var item = api.findBlock(toggle.dataset.reviewToggle);
        if (!item || !api.featureOn('tasks')) return;
        try {
          api.mutateRecord('blocks', item.id, { patch: { done: !item.done, reviewCompletedOn: item.done ? undefined : api.DEMO_ISO } },
            (item.done ? '已恢复：' : '已完成：') + item.title, 8000);
          var replacement = api.$('[data-review-toggle="' + CSS.escape(item.id) + '"]:not([hidden])', api.$('[data-review-body="' + api.reviewMode + '"]'));
          if (replacement) replacement.focus();
        } catch (error) { api.showToast(error.message); }
        return;
      }
      if (target.closest('[data-review-to-note]')) {
        if (!api.featureOn('notes')) { api.showToast('请先在功能管理打开「随记」。'); return; }
        api.openNoteEditor(null, api.reviewNoteDraft());
        return;
      }
      if (target.closest('[data-open-account]')) { api.openLocalAccount(); return; }
      if (target.closest('[data-account-backup]')) { api.exportJSON(); return; }
      if (target.closest('[data-account-settings]')) {
        api.closeEditor();
        api.go('settings-data');
        var section = api.$('#workspace-data-settings');
        section.scrollIntoView({ block: 'start' });
        api.$('[data-export-json]', section).focus({ preventScroll: true });
      }
    });

    /* ========== 安装提示 ========== */
    document.addEventListener('click', function (e) {
      if (!e.target.closest('[data-install-help]')) return;
      e.preventDefault();
      api.showToast('浏览器地址栏右侧或菜单里可以「安装 / 添加到主屏幕」');
    });


    return { openNewInbox: openNewInbox, prepareInbox: prepareInbox, saveInbox: saveInbox };
  }

  if (typeof module === 'object' && module.exports) module.exports = { prepareNotice };
  else window.JWAppSettingsEvents = { install: install };
})();
