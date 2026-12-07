(function () {
  'use strict';

  // 事项页的完成勾选与打开编辑器。
  function install(api) {
    document.addEventListener('click', function (e) {
      var toggle = e.target.closest('[data-task-toggle]');
      if (toggle) {
        e.preventDefault();
        e.stopPropagation();
        var id = toggle.dataset.taskToggle;
        var block = api.findBlock(id);
        if (api.isExamSession(block)) {
          var restoreFocus = document.activeElement === toggle;
          try {
            api.mutateRecord('blocks', id, { patch: { done: !block.done } },
              (block.done ? '恢复复习段：' : '完成复习段：') + block.title.slice(0, 12), 8000);
          } catch (error) { api.showToast(error.message); return; }
          if (restoreFocus) {
            var view = document.querySelector('[data-view][data-active]');
            var replacement = view && view.querySelector('[data-task-toggle="' + CSS.escape(id) + '"]');
            if (replacement) replacement.focus();
          }
          return;
        }
        try { api.toggleBlockDone(id); }
        catch (error) { api.showToast(error.message); }
        return;
      }

      var row = e.target.closest('[data-task-open]');
      if (!row) return;
      e.preventDefault();
      api.openEditor(row.dataset.taskOpen);
    });
  }

  window.JWAppTaskEvents = { install: install };
})();
