/**
 * 费用视图（第三阶段从 app.js 迁出）。
 *
 * 渲染、记账/编辑、删除与撤销通过 api 拿 store、提交和抽屉能力；
 * 消费分析仍留在 app.js，由删除回调通过 api 重新渲染。
 */
(function () {
  'use strict';

  var COST_CATEGORIES = ['餐饮', '学习', '器材', '竞赛', '日用', '交通', '收入', '其他'];

  function create(api) {
    var expensePeriod = 'month';
    var expenseOffset = 0;
    var EXPENSE_PALETTE = ['#28a06a', '#5b6ee8', '#22a3ad', '#e0952a', '#9a6bf0', '#c1495e'];

    api.$('#cost-sort').addEventListener('change', renderCosts);

    function expenseBars(costs, period, range) {
      var buckets = api.expenseBuckets(costs, period, range);
      var max = Math.max(...buckets.values, 0);
      return buckets.values.map(function (value, i) {
        var height = value > 0 ? Math.max(6, Math.round(value / max * 100)) : 0;
        var peak = value > 0 && value === max ? ' is-peak' : '';
        return '<div class="bar' + peak + '" title="' + buckets.labels[i] + '：¥' + value.toFixed(2) +
          '"><div class="bar-fill" style="--h:' + height + '%"></div>' +
          '<span class="bar-label">' + buckets.labels[i] + '</span></div>';
      }).join('');
    }

    function renderCosts() {
      var host = api.$('[data-view="costs"] .panel .panel-body.tight');

      var sort = api.$('#cost-sort').value;
      var list = api.store.standalone.costs.slice().sort(function (a, b) {
        var byDate = (b.date || '').localeCompare(a.date || '');
        var byTime = (b.time || '').localeCompare(a.time || '');
        if (sort === 'amount-desc') return Math.abs(b.amount) - Math.abs(a.amount) || byDate || byTime;
        if (sort === 'amount-asc') return Math.abs(a.amount) - Math.abs(b.amount) || byDate || byTime;
        return Number(!a.date) - Number(!b.date) ||
          (sort === 'oldest' ? -byDate : byDate) ||
          Number(!a.time) - Number(!b.time) ||
          (sort === 'oldest' ? -byTime : byTime);
      });

      var today = api.costToday();
      var range = api.expenseRangeOf('month', 0, today);
      var monthCosts = list.filter(function (c) { return c.date >= range.from && c.date <= range.to; });
      var total = monthCosts.reduce(function (s, c) { return s + Math.round(c.amount * 100); }, 0) / 100;
      var spend = api.expenseSum(monthCosts, range.from, range.to);
      var income = total + spend;

      if (host) {
        if (!list.length) {
          host.innerHTML = '<div class="empty-note empty-note-sm" >还没有账目。点右上角「记一笔」。</div>';
        } else {
          host.innerHTML = list.map(function (c) {
            var color = c.amount < 0 ? '#5b6ee8' : '#28a06a';
            var obj = c.objectId ? api.OBJECTS[c.objectId] : null;
            var objName = obj ? obj.name : '';
            return '<div class="row is-clickable" data-cost-open="' + api.esc(c.id) + '" data-belong="' + api.esc(c.objectId || '') + '" style="--c:' + color + '">' +
              '<div class="row-icon" style="--c:' + color + '"><svg class="icon icon-sm"><use href="#i-cost"/></svg></div>' +
              '<div class="row-body">' +
                '<p class="row-title">' + api.esc(c.title) + '</p>' +
                '<p class="row-meta"><span>' + api.esc(c.category || '其他') + '</span>' +
                  '<i class="sep-dot"></i><span>' + api.esc((c.date || '').slice(5).replace('-', '/')) + '</span>' +
                  (objName ? '<i class="sep-dot"></i><span>' + api.esc(objName) + '</span>' : '') +
                '</p>' +
              '</div>' +
              '<div class="row-side"><b class="cost-amount' + (c.amount >= 0 ? ' is-income' : '') + '">' +
                api.costAmountLabel(c.amount) + '</b></div>' +
            '</div>';
          }).join('');
        }
      }

      var sub = api.$('[data-view="costs"] .pagehead-sub');
      if (sub) {
        sub.innerHTML = '<span>' + Number(today.slice(5, 7)) + ' 月</span><i class="sep-dot"></i>' +
          '<span>支出 ¥' + spend.toFixed(2) + '</span><i class="sep-dot"></i>' +
          '<span>结余 <b class="cost-amount' + (total >= 0 ? ' is-income' : '') + '">' + api.costAmountLabel(total) + '</b></span>';
      }

      var statRow = api.$('[data-view="costs"] .stat-row');
      if (statRow) {
        var vals = statRow.querySelectorAll('.stat-value');
        if (vals[0]) vals[0].innerHTML = spend.toFixed(2) + '<small>元</small>';
        if (vals[1]) {
          vals[1].classList.add('cost-amount');
          vals[1].classList.toggle('is-income', total >= 0);
          vals[1].innerHTML = (total >= 0 ? '+' : '') + total.toFixed(2) + '<small>元</small>';
        }
        var previous = api.expenseRangeOf('month', -1, today);
        var previousSpend = api.expenseSum(list, previous.from, previous.to);
        var delta = previousSpend ? Math.round((spend - previousSpend) / previousSpend * 100) : 0;
        api.$('#cost-month-change').textContent = !previousSpend ? '上月无支出'
          : delta === 0 ? '与上月持平' : '比上月' + (delta > 0 ? '多 ' : '少 ') + Math.abs(delta) + '%';
        api.$('#cost-month-income').textContent = '收入 ¥' + income.toFixed(2);
        api.$('#cost-month-bars').innerHTML = expenseBars(monthCosts, 'month', range);
      }

      var catList = api.$('[data-view="costs"] .cat-list');
      if (catList) {
        var byCat = Object.create(null);
        monthCosts.forEach(function (c) {
          if (c.amount >= 0) return;
          byCat[c.category || '其他'] = (byCat[c.category || '其他'] || 0) + Math.round(Math.abs(c.amount) * 100);
        });
        var cats = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; });
        var palette = ['#28a06a', '#5b6ee8', '#22a3ad', '#e0952a', '#9a6bf0'];
        catList.innerHTML = cats.map(function (k, i) {
          var pct = Math.round(byCat[k] / spend);
          return '<div class="cat-row" style="--c:' + palette[i % palette.length] + '">' +
            '<i></i><span class="nm">' + api.esc(k) + '</span>' +
            '<span class="amt">¥' + (byCat[k] / 100).toFixed(2) + '</span>' +
            '<span class="pct">' + pct + '%</span></div>';
        }).join('');
      }

      api.applyScope();
    }

    function findCost(id) {
      return api.store.standalone.costs.find(function (cost) { return cost.id === id; });
    }

    function validateCostObject(id) {
      if (id && !Object.prototype.hasOwnProperty.call(api.OBJECTS, id)) throw Error('没有这个对象：' + id);
    }

    function prepareCostFields(current, input) {
      var fields = {};
      ['title', 'category', 'date', 'time', 'objectId', 'remark'].forEach(function (key) {
        if (!(key in input)) return;
        var value = input[key].trim();
        if (!current || current[key] !== value) fields[key] = value;
      });
      if ('title' in fields && (!fields.title || fields.title.length > 40)) throw Error('请填写 1 到 40 字的名称。');
      if (fields.remark?.length > 400) throw Error('备注最多 400 字。');
      if ('category' in fields && !COST_CATEGORIES.includes(fields.category)) {
        throw Error('分类可选：' + COST_CATEGORIES.join('、'));
      }
      if ('date' in fields) {
        var date = api.parseISO(fields.date);
        if (!date || api.isoOf(date) !== fields.date) throw Error('请填写有效日期（YYYY-MM-DD）。');
      }
      if (fields.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.time)) throw Error('请填写有效时间（HH:MM）。');
      validateCostObject(fields.objectId);

      if ('amount' in input || 'category' in fields) {
        var amount = current ? Math.abs(current.amount) : 0;
        if ('amount' in input) {
          var raw = String(input.amount).trim();
          amount = Number(raw);
          if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(raw) ||
              amount <= 0 || !Number.isSafeInteger(Math.round(amount * 100))) {
            throw Error('金额要大于 0，最多两位小数。');
          }
        }
        var income = 'category' in fields ? fields.category === '收入' : current.amount > 0;
        var signed = income ? amount : -amount;
        if (!current || current.amount !== signed) fields.amount = signed;
      }
      return fields;
    }

    function createCost(fields) {
      validateCostObject(fields.objectId);
      var id = 'cost-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      var record = Object.assign({ id: id }, fields);
      return api.mutateRecord('costs', id, { create: record }, '已记账：' + record.title, 8000);
    }

    function updateCost(cost, fields, expected) {
      validateCostObject(fields.objectId);
      return api.mutateRecord('costs', cost.id, { patch: fields, expected: expected },
        '已修改账目：' + (fields.title || cost.title), 8000);
    }

    function openCostEditor(cost) {
      var drawerTitle = api.$('#drawer-title');
      var drawerSub = api.$('#drawer-sub');
      var drawerBody = api.$('#drawer-body');
      if (!drawerBody) return;

      api.editingCostId = cost ? cost.id : null;
      if (drawerTitle) drawerTitle.textContent = cost ? '编辑账目' : '记一笔';
      if (drawerSub) drawerSub.textContent = '支出填正数，收入也填正数并在类型里选「收入」';

      var catValue = cost ? (cost.category || '') : '餐饮';
      var cats = COST_CATEGORIES.includes(catValue) ? COST_CATEGORIES : [catValue].concat(COST_CATEGORIES);

      drawerBody.innerHTML =
        '<form class="edit-form" id="cost-form" data-command-record="' + api.esc(cost?.id || '') + '">' +
          '<div class="edit-field"><label for="cost-title">名称</label>' +
            '<input id="cost-title" type="text" maxlength="40" placeholder="例如：食堂午餐" value="' + api.esc(cost ? cost.title : '') + '"></div>' +
          '<div class="edit-row2">' +
            '<div class="edit-field"><label for="cost-amount">金额</label>' +
              '<input id="cost-amount" type="number" step="0.01" min="0" placeholder="0.00" value="' +
                (cost ? Math.abs(cost.amount).toFixed(2) : '') + '"></div>' +
            '<div class="edit-field"><label for="cost-cat">类型</label>' +
              '<select id="cost-cat">' + cats.map(function (c) {
                return '<option value="' + api.esc(c) + '"' + (catValue === c ? ' selected' : '') + '>' + api.esc(c || '其他') + '</option>';
              }).join('') + '</select></div>' +
          '</div>' +
          '<div class="edit-field"><label for="cost-date">日期</label>' +
            '<input id="cost-date" type="date" value="' + api.esc(cost?.date || api.costToday()) + '"></div>' +
          '<details class="cost-time-details"><summary>时间（选填）' + (cost && cost.time ? ' · ' + api.esc(cost.time) : '') + '</summary>' +
            '<div class="edit-field"><label for="cost-time">消费时间</label>' +
            '<input id="cost-time" type="time" value="' + api.esc(cost && cost.time || '') + '"></div></details>' +
          api.objectPicker('cost-object', '关联对象', cost && cost.objectId) +
          '<div class="edit-field"><label for="cost-remark">备注</label><textarea id="cost-remark" maxlength="400" rows="2">' + api.esc(cost?.remark || '') + '</textarea></div>' +
          '<p class="edit-error" id="cost-error" hidden></p>' +
        '</form>';

      var foot = drawerBody.parentElement.querySelector('.drawer-foot');
      if (foot) {
        foot.innerHTML = (cost
            ? '<button class="btn btn-ghost btn-sm" type="button" data-cost-delete>删除</button>'
            : '') +
          '<span class="spacer"></span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-close-edit>取消</button>' +
          '<button class="btn btn-primary btn-sm" type="button" data-cost-save>' + (cost ? '保存' : '记下') + '</button>';
      }
      api.closePanelsExcept('drawer');
      api.drawer.classList.add('is-open');
      setTimeout(function () { var t = api.$('#cost-title'); if (t) t.focus(); }, 120);
    }

    document.addEventListener('click', function (e) {
      var row = e.target.closest('[data-cost-open]');
      if (!row) return;
      var cost = findCost(row.dataset.costOpen);
      if (cost) openCostEditor(cost);
    });

    document.addEventListener('click', function (e) {
      if (!e.target.closest('[data-cost-save]')) return;
      var titleEl = api.$('#cost-title');
      var amtEl = api.$('#cost-amount');
      var catEl = api.$('#cost-cat');
      var objEl = api.$('#cost-object');
      var dateEl = api.$('#cost-date');
      var timeEl = api.$('#cost-time');
      var errEl = api.$('#cost-error');

      var cost = api.editingCostId ? findCost(api.editingCostId) : null;
      var input = { title: titleEl.value, category: catEl.value, objectId: objEl.value,
        date: dateEl.value || api.costToday(), remark: api.$('#cost-remark').value };
      if (timeEl.value || (cost && cost.time)) input.time = timeEl.value;
      if (!cost || amtEl.value !== Math.abs(cost.amount).toFixed(2)) input.amount = amtEl.value;
      if (cost && !cost.category && !input.category) delete input.category;
      try {
        if (api.editingCostId && !cost) throw Error('原账目已不存在。');
        var fields = prepareCostFields(cost, input);
        if (!cost) createCost(fields);
        else if (Object.keys(fields).length) updateCost(cost, fields);
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
        return;
      }

      api.closeEditor();
      api.showToast(cost ? '已保存账目' : '已记账：' + titleEl.value.trim());
    });

    document.addEventListener('click', function (e) {
      if (!e.target.closest('[data-cost-delete]') || !api.editingCostId) return;
      var removedCost = findCost(api.editingCostId);
      if (!removedCost) return;
      var removedId = api.editingCostId;
      if (!api.commit('standalone', function () {
        api.store.standalone.costs = api.store.standalone.costs.filter(function (c) { return c.id !== removedId; });
      })) return;
      api.closeEditor();
      renderCosts();
      renderExpenseAnalysis();
      api.renderObjects();
      api.pushUndo('删除账目：' + (removedCost.title || '').slice(0, 12), function () {
        if (!api.commit('standalone', function () { api.store.standalone.costs.push(removedCost); })) throw Error('保存失败');
        renderCosts();
        renderExpenseAnalysis();
        api.renderObjects();
      });
      api.showToast('已删除账目');
    });

      function renderExpenseAnalysis() {
        var stats = document.getElementById('expense-stats');
        if (!stats) return;

        var costs = (api.store.standalone && api.store.standalone.costs) || [];
        var today = api.costToday();
        var range = api.expenseRangeOf(expensePeriod, expenseOffset, today);
        var spend = api.expenseSum(costs, range.from, range.to);
        api.$('#expense-range').textContent = range.from + ' 至 ' + range.to;
        api.$('[data-expense-reset]').disabled = expenseOffset === 0;

        var prevRange = api.expenseRangeOf(expensePeriod, expenseOffset - 1, today);
        var prevSpend = api.expenseSum(costs, prevRange.from, prevRange.to);

        var elapsedDays = api.daysBetweenISO(range.from, expenseOffset === 0 ? today : range.to) + 1;
        var dailyAvg = spend / Math.max(1, elapsedDays);

        var savedBudget = parseFloat(api.store.budget);
        var monthlyBudget = Number.isFinite(savedBudget) ? savedBudget : 2500;
        var budget = expensePeriod === 'week' ? monthlyBudget / 4.3
          : expensePeriod === 'month' ? monthlyBudget
          : monthlyBudget * 12;
        var usedPct = budget > 0 ? Math.round(spend / budget * 100) : 0;

        var deltaHtml;
        if (!prevSpend) {
          deltaHtml = spend > 0 ? '<p class="stat-delta">上一周期没有支出</p>' : '<p class="stat-delta">这个周期还没有支出</p>';
        } else {
          var diff = Math.round((spend - prevSpend) / prevSpend * 100);
          var word = '比上期';
          deltaHtml = '<p class="stat-delta ' + (diff > 0 ? 'up' : diff < 0 ? 'down' : '') + '">' +
            word + (diff > 0 ? '多 ' : diff < 0 ? '少 ' : '持平') + (diff === 0 ? '' : Math.abs(diff) + '%') + '</p>';
        }

        var labelTotal = expenseOffset !== 0 ? '所选期间总支出'
          : expensePeriod === 'week' ? '本周总支出' : expensePeriod === 'month' ? '本月总支出' : '今年总支出';
        var remaining = budget - spend;
        stats.innerHTML =
          '<div class="stat"><p class="stat-label">' + labelTotal + '</p><p class="stat-value">' +
            Math.round(spend).toLocaleString('zh-CN') + '<small>元</small></p>' + deltaHtml + '</div>' +
          '<div class="stat"><p class="stat-label">日均支出</p><p class="stat-value">' +
            dailyAvg.toFixed(1) + '<small>元</small></p><p class="stat-delta">' + (expenseOffset ? '共 ' : '已过 ') + elapsedDays + ' 天</p></div>' +
          '<div class="stat"><p class="stat-label">预算使用</p><p class="stat-value">' +
            usedPct + '<small>%</small></p><p class="stat-delta' + (remaining < 0 ? ' up' : '') + '">' +
            (remaining >= 0 ? '还剩 ¥' + Math.round(remaining).toLocaleString('zh-CN')
                            : '超支 ¥' + Math.round(-remaining).toLocaleString('zh-CN')) + '</p></div>';

        var titleEl = document.getElementById('expense-trend-title');
        if (titleEl) {
          titleEl.textContent = expenseOffset === 0
            ? { week: '本周每天的支出', month: '本月每周支出', year: '今年每月支出' }[expensePeriod]
            : { week: '每日支出', month: '每周支出', year: '每月支出' }[expensePeriod];
        }

        var barsEl = document.getElementById('expense-bars');
        if (barsEl) {
          barsEl.innerHTML = '<div class="bars">' + expenseBars(costs, expensePeriod, range) + '</div>';
        }

        var catEl = document.getElementById('expense-cats');
        if (catEl) {
          var byCat = {};
          costs.forEach(function (c) {
            if (c.amount >= 0 || !c.date || c.date < range.from || c.date > range.to) return;
            var k = c.category || '其他';
            byCat[k] = (byCat[k] || 0) + Math.abs(c.amount);
          });
          var cats = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; });
          if (!cats.length) {
            catEl.innerHTML = '<p class="row-desc">这个周期还没有支出记录。</p>';
          } else {
            catEl.innerHTML = '<div class="cat-list">' + cats.map(function (k, i) {
              var pct = spend > 0 ? Math.round(byCat[k] / spend * 100) : 0;
              return '<div class="cat-row" style="--c:' + EXPENSE_PALETTE[i % EXPENSE_PALETTE.length] + '">' +
                '<i></i><span class="nm">' + api.esc(k) + '</span>' +
                '<span class="amt">¥' + Math.round(byCat[k]).toLocaleString('zh-CN') + '</span>' +
                '<span class="pct">' + pct + '%</span></div>';
            }).join('') + '</div>';
          }
        }

        var noteEl = document.getElementById('expense-note');
        if (noteEl) {
          var topCat = '';
          if (spend > 0) {
            var byCat2 = {};
            costs.forEach(function (c) {
              if (c.amount >= 0 || !c.date || c.date < range.from || c.date > range.to) return;
              var k = c.category || '其他';
              byCat2[k] = (byCat2[k] || 0) + Math.abs(c.amount);
            });
            topCat = Object.keys(byCat2).sort(function (a, b) { return byCat2[b] - byCat2[a]; })[0] || '';
          }
          noteEl.textContent = topCat
            ? '这个周期「' + topCat + '」花得最多，占 ' + Math.round(byCat2[topCat] / spend * 100) + '%。'
            : '这个周期还没有支出。记一笔后，这里会提示花得最多的类别。';
        }

        var seg = document.getElementById('expense-seg');
        if (seg) {
          seg.querySelectorAll('[data-expense-period]').forEach(function (b) {
            b.setAttribute('aria-selected', String(b.dataset.expensePeriod === expensePeriod));
          });
        }
      }

      document.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-expense-period]');
        var step = e.target.closest('[data-expense-step]');
        var reset = e.target.closest('[data-expense-reset]');
        if (!btn && !step && !reset) return;
        if (btn && expensePeriod !== btn.dataset.expensePeriod) {
          expensePeriod = btn.dataset.expensePeriod;
          expenseOffset = 0;
        }
        if (step) expenseOffset += Number(step.dataset.expenseStep);
        if (reset) expenseOffset = 0;
        renderExpenseAnalysis();
      });


    return {
      renderCosts: renderCosts,
      findCost: findCost,
      prepareCostFields: prepareCostFields,
      createCost: createCost,
      updateCost: updateCost,
      openCostEditor: openCostEditor,
      renderExpenseAnalysis: renderExpenseAnalysis,
    };
  }

  window.JWAppViews = window.JWAppViews || {};
  window.JWAppViews.costs = create;
})();
