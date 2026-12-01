(function () {
  'use strict';

  // 文件/账目/课表的导入表单与附件操作。
  function install(api) {
    var $ = api.$;

    /* ========== 课表：导入 CSV ========== */
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-import-courses]')) {
        e.preventDefault();
        api.openFormDrawer('导入课表',
          '粘贴 CSV：名称,教师,地点,星期(1-7),起始节,结束节',
          '<form class="edit-form" id="csv-form">' +
            '<div class="edit-field"><label for="csv-text">CSV 内容</label>' +
              '<textarea id="csv-text" rows="8" placeholder="材料力学,王老师,实验楼A302,1,3,4\n大学英语,周老师,教二311,2,3,4"></textarea></div>' +
            '<p class="edit-hint">每行一门课，逗号分隔。星期用 1–7 表示周一到周日。</p>' +
            '<p class="edit-error" id="csv-error" hidden></p>' +
          '</form>',
          '<span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-csv-save>导入</button>'
        );
        return;
      }

      if (!e.target.closest('[data-csv-save]')) return;
      var text = (api.$('#csv-text') && api.$('#csv-text').value || '').trim();
      var errEl = api.$('#csv-error');
      if (!text) {
        if (errEl) { errEl.textContent = '内容不能为空'; errEl.hidden = false; }
        return;
      }

      var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); });
      var courses = [], bad = [];
      lines.forEach(function (line, i) {
        var cols = line.split(',').map(function (c) { return c.trim(); });
        if (cols.length < 6) { bad.push(i + 1); return; }
        var day = parseInt(cols[3], 10) - 1;
        var s = parseInt(cols[4], 10);
        var en = parseInt(cols[5], 10);
        if (!cols[0] || isNaN(day) || day < 0 || day > 6 || isNaN(s) || isNaN(en) ||
            s < 1 || en > api.periodCount || en < s) { bad.push(i + 1); return; }
        courses.push({
          id: 'c-' + Date.now().toString(36) + '-' + i,
          name: cols[0].slice(0, 30),
          teacher: cols[1] || '',
          room: cols[2] || '',
          day: day, start: s, end: en,
          weekFrom: 1, weekTo: 16,
          color: 'course'
        });
      });

      var added = courses.length;
      if (added) {
        if (!api.commit(['courses', 'objects'], function () {
          api.store.courses = api.store.courses.concat(courses);
          api.linkExistingCourses();
        })) return;
        api.refreshCourseObjects();
        api.renderCourses();
        api.refreshCourseConsumers();
      }
      api.closeEditor();
      api.showToast(added ? ('已导入 ' + added + ' 门课' + (bad.length ? '，' + bad.length + ' 行跳过' : '')) : '没有可导入的行');
    });

    /* ========== 费用：导入 CSV ========== */
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-import-costs]')) {
        e.preventDefault();
        api.openFormDrawer('导入账单',
          '粘贴 CSV：名称,金额,类别（金额为负数表示支出）',
          '<form class="edit-form" id="costcsv-form">' +
            '<div class="edit-field"><label for="costcsv-text">CSV 内容</label>' +
              '<textarea id="costcsv-text" rows="8" placeholder="食堂午餐,-14.50,餐饮\n兼职收入,800,收入"></textarea></div>' +
            '<p class="edit-hint">每行一条，逗号分隔。支出写负数，收入写正数。</p>' +
            '<p class="edit-error" id="costcsv-error" hidden></p>' +
          '</form>',
          '<span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-costcsv-save>导入</button>'
        );
        return;
      }

      if (!e.target.closest('[data-costcsv-save]')) return;
      var text = (api.$('#costcsv-text') && api.$('#costcsv-text').value || '').trim();
      var errEl = api.$('#costcsv-error');
      if (!text) {
        if (errEl) { errEl.textContent = '内容不能为空'; errEl.hidden = false; }
        return;
      }

      var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); });
      var added = 0, bad = 0;
      lines.forEach(function (line, i) {
        var cols = line.split(',').map(function (c) { return c.trim(); });
        if (cols.length < 3) { bad++; return; }
        var amt = parseFloat(cols[1]);
        if (!isFinite(amt) || amt === 0) { bad++; return; }
        api.store.standalone.costs.push({
          id: 'cost-' + Date.now().toString(36) + '-' + i,
          title: cols[0].slice(0, 40),
          amount: amt,
          category: cols[2] || '其他',
          objectId: '',
          date: api.costToday(),
          time: '12:00'
        });
        added++;
      });

      if (added) { api.persist(true); api.renderCosts(); api.renderObjects(); }
      api.closeEditor();
      api.showToast(added ? ('已导入 ' + added + ' 条账目' + (bad ? '，' + bad + ' 行跳过' : '')) : '没有可导入的行');
    });

    /* ========== 预算设置 ========== */
    function openBudgetForm() {
      var cur = api.store.budget || 2500;
      api.openFormDrawer('设置月预算', '用于计算预算使用比例',
        '<form class="edit-form">' +
          '<div class="edit-field"><label for="budget-input">每月预算（元）</label>' +
            '<input id="budget-input" type="number" min="0" step="100" value="' + cur + '"></div>' +
          '<p class="edit-hint">只影响显示，不会限制你记账。</p>' +
        '</form>',
        '<span class="spacer"></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-budget-save>保存</button>'
      );
    }

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-set-budget]')) { e.preventDefault(); openBudgetForm(); return; }
      if (!e.target.closest('[data-budget-save]')) return;
      var v = parseFloat(api.$('#budget-input').value);
      if (!isFinite(v) || v < 0) { api.showToast('请输入有效金额'); return; }
      api.store.budget = v;
      api.persist(true);
      api.renderCosts();
      api.renderExpenseAnalysis();
      api.closeEditor();
      api.showToast('预算已设为 ¥' + v.toFixed(0));
    });

    /* ========== 附件：加入文件 ========== */
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-new-file]')) {
        e.preventDefault();
        var picker = api.$('#file-input');
        if (picker) picker.click();
        else api.showToast('浏览器不支持选择文件');
        return;
      }
    });

    document.addEventListener('change', function (e) {
      var input = e.target;
      if (!input || input.id !== 'file-input') return;
      var files = input.files ? Array.prototype.slice.call(input.files) : [];
      if (!files.length) return;

      var entered = files.map(function (f) {
        return {
          id: 'f-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
          name: f.name,
          size: f.size,
          type: f.type || '未知',
          objectId: '',
          addedAt: api.DEMO_ISO
        };
      });
      input.value = '';
      api.openFormDrawer('确认加入附件', entered.length + ' 个文件',
        '<form class="edit-form" id="file-import-form">' +
          '<ul class="file-import-list">' + entered.map(function (file) {
            return '<li><strong>' + api.esc(file.name) + '</strong><span>' +
              api.esc(api.fileFormatOf(file) + ' · ' + api.fileSizeText(file.size)) + '</span></li>';
          }).join('') + '</ul>' +
          '<div class="edit-field"><span class="field-label" id="file-import-objects-label">统一关联对象（最多 2 个）</span>' +
            '<div class="obj-multi" id="edit-objects" role="group" aria-labelledby="file-import-objects-label">' +
            api.objCheckboxes(api.activeObj ? [api.activeObj] : []) + '</div></div>' +
          '<p class="edit-hint">示例站点只保存文件名、格式和大小。</p>' +
          '<p class="edit-error" role="alert" hidden></p></form>',
        '<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
        '<button class="btn btn-primary btn-sm" type="submit" form="file-import-form" data-file-import-confirm>加入附件</button>');
      api.$('#file-import-form').addEventListener('submit', function (event) {
        event.preventDefault();
        var ids = api.readObjChecks();
        var records = entered.map(function (record) {
          return Object.assign({}, record, { objectId: ids[0] || '', objectIds: ids });
        });
        if (!api.commit('standalone', function () {
          api.store.standalone.files = (api.store.standalone.files || []).concat(records);
        })) {
          var error = event.target.querySelector('.edit-error');
          error.textContent = api.lastSaveError || '保存失败，本次未加入文件。';
          error.hidden = false;
          return;
        }
        api.filesView.setFilter('all');
        api.closeEditor();
        api.renderFiles();
        api.showToast('已加入 ' + records.length + ' 个文件');
      });
    });

    document.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-file-filter]');
      if (!chip) return;
      e.preventDefault();
      api.filesView.setFilter(chip.dataset.fileFilter);
      var focus = document.activeElement === chip;
      api.renderFiles();
      if (focus) api.$('[data-file-filter="' + CSS.escape(api.filesView.getFilter()) + '"]').focus();
    });

    document.addEventListener('click', function (e) {
      var row = e.target.closest('[data-file-open]');
      if (row) {
        e.preventDefault();
        api.openFileDetail(row.dataset.fileOpen);
        return;
      }
      var save = e.target.closest('[data-file-save-objects]');
      if (save) {
        var files = api.store.standalone.files || [];
        var index = files.findIndex(function (f) { return f.id === save.dataset.fileSaveObjects; });
        if (index === -1) return;
        var oldFile = files[index];
        var updated = Object.assign({}, oldFile);
        api.applyObjChecks(updated);
        files[index] = updated;
        if (!api.persist(true)) {
          files[index] = oldFile;
          return;
        }
        api.closeEditor();
        api.renderFiles();
        api.showToast('已保存附件关联');
        return;
      }
      var del = e.target.closest('[data-file-delete]');
      if (!del) return;
      e.preventDefault();
      api.store.standalone.files = (api.store.standalone.files || []).filter(function (f) { return f.id !== del.dataset.fileDelete; });
      api.persist(true);
      api.closeEditor();
      api.renderFiles();
      api.showToast('已移除文件');
    });


    return {};
  }

  window.JWAppForms = { install: install };
})();
