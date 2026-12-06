(function () {
  'use strict';

  const h = UI.h;
  const icon = UI.icon;

  let reorderMode = false;
  const search = { q: '', tagIds: [] };

  const selectMode = { on: false, folders: {}, articles: {} };
  let selCountEl = null;

  function tokens(q) {
    return String(q || '').toLowerCase().split(/[\s\u3000]+/).filter(Boolean);
  }

  function hitAll(hay, toks) {
    const s = String(hay || '').toLowerCase();
    return toks.every(function (t) { return s.indexOf(t) >= 0; });
  }

  function hasTag(a, id) {
    return (a.tagIds || []).indexOf(id) >= 0;
  }

  function authorOf(a) {
    if (a.authorName) return a.authorName;
    return a.builtin ? 'CC' : '';
  }

  function orderedTags(a, priority) {
    const tags = DATA.tagsOf(a);
    if (!priority || !priority.length) return tags;
    const rank = function (t) {
      const i = priority.indexOf(t.id);
      return i < 0 ? priority.length : i;
    };
    return tags.slice().sort(function (x, y) {
      const rx = rank(x);
      const ry = rank(y);
      if (rx !== ry) return rx - ry;
      return String(x.name).localeCompare(String(y.name), 'zh');
    });
  }

  function fitTagLine(box) {
    if (!box || !box.isConnected || !box.clientWidth) return;
    const chips = Array.prototype.slice.call(box.querySelectorAll('[data-tag]'));
    if (!chips.length) return;
    const dots = h('span', { class: 'tag-more', text: '…' });
    box.appendChild(dots);
    let n = 0;
    while (box.scrollWidth > box.clientWidth && chips.length && n < 30) {
      chips.pop().remove();
      n++;
    }
    if (!n) dots.remove();
  }

  function tagLine(tags) {
    if (!tags.length) return null;
    const box = h('div', { class: 'tags oneline' });
    tags.forEach(function (t) {
      box.appendChild(h('span', {
        class: 'tag dot',
        'data-tag': t.id,
        style: { color: t.color || '#7a6bd6' },
        text: t.name
      }));
    });
    requestAnimationFrame(function () { fitTagLine(box); });
    return box;
  }

  function pickTags() {
    return new Promise(function (resolve) {
      const sel = search.tagIds.slice();
      const body = h('div');
      const listBox = h('div', { class: 'menu' });
      const q = h('input', { class: 'input', type: 'search', placeholder: '搜索标签' });

      const paintList = function () {
        listBox.textContent = '';
        const kw = String(q.value || '').trim().toLowerCase();
        DATA.index.tags
          .filter(function (t) { return !kw || String(t.name).toLowerCase().indexOf(kw) >= 0; })
          .sort(function (a, b) { return DATA.tagUsage(b.id) - DATA.tagUsage(a.id); })
          .forEach(function (t) {
            const on = sel.indexOf(t.id) >= 0;
            listBox.appendChild(h('button', {
              class: 'menu-item' + (on ? ' on' : ''),
              onclick: function () {
                const i = sel.indexOf(t.id);
                if (i >= 0) sel.splice(i, 1);
                else sel.push(t.id);
                paintList();
              }
            }, [
              h('span', { class: 'tag dot', style: { color: t.color || '#7a6bd6' }, text: t.name }),
              h('span', { class: 'muted', text: on ? '已选' : DATA.tagUsage(t.id) + ' 篇' })
            ]));
          });
        if (!listBox.children.length) {
          listBox.appendChild(h('div', { class: 'empty compact', text: '没有标签' }));
        }
      };

      q.addEventListener('input', paintList);
      paintList();
      body.appendChild(q);
      body.appendChild(listBox);

      UI.modal({
        title: '按标签筛选',
        body: body,
        buttons: [
          { label: '清空', onClick: function () { resolve([]); } },
          { label: '完成', primary: true, onClick: function () { resolve(sel); } }
        ]
      });
    });
  }

  function searchBar(paint) {
    const wrap = h('div', { class: 'searchbar' });

    const clear = h('button', {
      class: 'search-clear',
      text: '×',
      style: { display: search.q ? '' : 'none' }
    });
    const input = h('input', {
      type: 'search',
      placeholder: '搜标题 / 作者 / 文件夹，空格分开',
      value: search.q
    });
    input.addEventListener('input', function () {
      search.q = input.value;
      clear.style.display = search.q ? '' : 'none';
      paint();
    });
    clear.addEventListener('click', function () {
      search.q = '';
      input.value = '';
      clear.style.display = 'none';
      input.focus();
      paint();
    });

    wrap.appendChild(h('div', { class: 'search-field' }, [
      h('span', { class: 'ico', html: icon('search', 16) }),
      input,
      clear
    ]));

    const tagBtn = h('button', { class: 'search-tag-btn' });
    const paintTag = function () {
      const names = search.tagIds.map(function (id) {
        const t = DATA.tag(id);
        return t ? t.name : '';
      }).filter(Boolean);
      tagBtn.textContent = names.length ? '标签：' + names.join('、') : '按标签筛选';
      tagBtn.classList.toggle('on', names.length > 0);
    };
    tagBtn.addEventListener('click', async function () {
      const picked = await pickTags();
      if (!picked) return;
      search.tagIds = picked;
      paintTag();
      paint();
    });
    paintTag();
    wrap.appendChild(tagBtn);
    return wrap;
  }

  function fillResults(res) {
    const toks = tokens(search.q);
    const wantTags = search.tagIds;
    res.textContent = '';

    const folders = wantTags.length ? [] : DATA.index.folders.filter(function (f) {
      return hitAll(f.name + ' ' + DATA.pathLabel(f.id), toks);
    });

    const arts = DATA.index.articles.filter(function (a) {
      if (wantTags.length && !wantTags.every(function (id) { return hasTag(a, id); })) return false;
      if (!toks.length) return true;
      const hay = [a.title, a.authorName, DATA.pathLabel(a.folderId), a.summary].join(' ');
      return hitAll(hay, toks);
    });

    if (!folders.length && !arts.length) {
      res.appendChild(h('div', { class: 'empty compact' }, [
        h('div', { text: '没有找到' }),
        h('div', { class: 'muted', style: { marginTop: '6px' }, text: '试试少打几个字，或换个标签' })
      ]));
      return;
    }

    res.appendChild(h('div', {
      class: 'muted',
      style: { marginBottom: '8px' },
      text: '找到 ' + arts.length + ' 篇文章' + (folders.length ? ' · ' + folders.length + ' 个文件夹' : '')
    }));

    if (folders.length) {
      res.appendChild(h('div', { class: 'section-title', text: '文件夹' }));
      const list = listEl();
      folders.forEach(function (f) { list.appendChild(rowFolder(f)); });
      res.appendChild(list);
    }

    if (arts.length) {
      res.appendChild(h('div', { class: 'section-title', text: '文章' }));
      const list = listEl();
      arts.forEach(function (a) { list.appendChild(rowArticle(a, true)); });
      res.appendChild(list);
    }
  }

  async function newFolder(parentId) {
    const name = await UI.prompt('新建文件夹', '', '例如：巴黎-主线');
    if (!name) return;
    try {
      const f = await DATA.addFolder(parentId, name);
      App.refresh();
      return f;
    } catch (e) {
      UI.toast(e.message);
    }
  }

  async function newArticle(folderId) {
    const a = await DATA.addArticle(folderId, { title: '未命名文章' });
    App.go('#/article/' + a.id + '/edit');
  }

  async function renameFolder(f) {
    const name = await UI.prompt('重命名文件夹', f.name);
    if (!name || name === f.name) return;
    try {
      await DATA.renameFolder(f.id, name);
      await App.refreshKeep();
    } catch (e) {
      UI.toast(e.message);
    }
  }

  function folderChoices(excludeId) {
    const out = [{ id: null, label: '根目录' }];
    const walk = function (parentId, depth) {
      DATA.childrenOf(parentId).forEach(function (f) {
        if (excludeId && (f.id === excludeId || DATA.descendants(excludeId).indexOf(f.id) >= 0)) return;
        out.push({ id: f.id, label: '　'.repeat(depth + 1).replace(/　/g, '· ') + f.name, depth: depth });
        walk(f.id, depth + 1);
      });
    };
    walk(null, 0);
    return out;
  }

  async function chooseFolder(title, excludeId) {
    return new Promise(function (resolve) {
      const list = h('div', { class: 'menu' });
      folderChoices(excludeId).forEach(function (c) {
        list.appendChild(h('button', {
          class: 'menu-item',
          onclick: function () {
            UI.closeTopModal();
            resolve(c.id);
          }
        }, h('span', { text: c.label })));
      });
      UI.modal({
        title: title,
        body: list,
        buttons: [{ label: '取消', onClick: function () { resolve(undefined); } }]
      });
    });
  }

  async function moveFolder(f) {
    const target = await chooseFolder('移动到', f.id);
    if (target === undefined) return;
    try {
      await DATA.moveFolder(f.id, target);
      await App.refreshKeep();
      UI.toast('已移动');
    } catch (e) {
      UI.toast(e.message);
    }
  }

  async function moveArticle(a) {
    const target = await chooseFolder('移动到');
    if (target === undefined) return;
    await DATA.moveArticle(a.id, target);
    await App.refreshKeep();
    UI.toast('已移动');
  }

  async function deleteFolder(f) {
    const n = DATA.countArticles(f.id, true);
    const ok = await UI.confirm(
      '删除文件夹',
      '「' + f.name + '」及其 ' + n + ' 篇文章会被移到回收站，可以恢复。',
      '删除',
      true
    );
    if (!ok) return;
    await DATA.deleteFolder(f.id);
    await App.refreshKeep();
    UI.toast('已移入回收站');
  }

  async function deleteArticle(a) {
    const ok = await UI.confirm('删除文章', '「' + a.title + '」会移到回收站，可以恢复。', '删除', true);
    if (!ok) return;
    await DATA.deleteArticle(a.id);
    await App.refreshKeep();
    UI.toast('已移入回收站');
  }

  async function folderMenu(f) {
    const pick = await UI.menu(f.name, [
      { key: 'rename', label: '重命名' },
      { key: 'move', label: '移动到…' },
      { key: 'delete', label: '删除', danger: true }
    ]);
    if (!pick) return;
    if (pick === 'rename') renameFolder(f);
    else if (pick === 'move') moveFolder(f);
    else if (pick === 'delete') deleteFolder(f);
  }

  async function articleMenu(a) {
    const pick = await UI.menu(a.title, [
      { key: 'edit', label: '编辑' },
      { key: 'move', label: '移动到…' },
      { key: 'share', label: '分享成网页', hint: '得到一份能直接打开的 html' },
      { key: 'rename', label: '重命名' },
      { key: 'delete', label: '删除', danger: true }
    ]);
    if (!pick) return;
    if (pick === 'edit') App.go('#/article/' + a.id + '/edit');
    else if (pick === 'move') moveArticle(a);
    else if (pick === 'rename') renameArticle(a);
    else if (pick === 'share') {
      if (window.TRANSFER) window.TRANSFER.exportArticle(a.id);
      else UI.toast('导出功能还没接上');
    } else if (pick === 'delete') deleteArticle(a);
  }

  async function renameArticle(a) {
    const name = await UI.prompt('重命名文章', a.title, '文章标题');
    if (name === null) return;
    const title = name.trim();
    if (!title) {
      UI.toast('标题不能为空');
      return;
    }
    if (title === a.title) return;
    await DATA.updateArticle(a.id, { title: title });
    await App.refreshKeep();
    UI.toast('已重命名');
  }

  async function sortMenu(parentId) {
    const body = h('div', { class: 'opt-grid' });
    let sheet = null;

    const done = function () {
      if (sheet) sheet.close();
    };

    const btn = function (label, onClick, opts) {
      const o = opts || {};
      return h('button', {
        class: 'opt-btn' + (o.wide ? ' wide' : '') + (o.on ? ' on' : ''),
        type: 'button',
        text: label,
        onclick: onClick
      });
    };

    body.appendChild(btn('手动排序', async function () {
      done();
      reorderMode = true;
      App.refresh();
    }, { wide: true }));

    [
      ['名称 A→Z', 'name', false],
      ['名称 Z→A', 'name', true],
      ['最近修改优先', 'time', true],
      ['最早修改优先', 'time', false]
    ].forEach(function (it) {
      body.appendChild(btn(it[0], async function () {
        done();
        await DATA.sortBy('folder', parentId, it[1], it[2]);
        await DATA.sortBy('article', parentId, it[1], it[2]);
        App.refresh();
        UI.toast('已重新排序');
      }));
    });

    const seg = h('div', { class: 'opt-seg' });
    const segBtns = [];
    [1, 2, 3].forEach(function (n) {
      const b = btn(n + ' 列', async function () {
        DATA.settings.guideColumns = n;
        await DATA.save();
        await App.refreshKeep();
        segBtns.forEach(function (x, i) {
          x.classList.toggle('on', i + 1 === n);
        });
      }, { on: cols() === n });
      segBtns.push(b);
      seg.appendChild(b);
    });
    body.appendChild(seg);

    sheet = UI.modal({
      title: '排序与排版',
      body: body,
      buttons: [{ label: '完成', primary: true }]
    });
  }

  function selCounts() {
    const all = {};
    Object.keys(selectMode.folders).forEach(function (id) {
      all[id] = 1;
      DATA.descendants(id).forEach(function (d) {
        all[d] = 1;
      });
    });
    const allIds = Object.keys(all);
    let articles = 0;
    allIds.forEach(function (id) {
      articles += DATA.articlesOf(id).length;
    });
    Object.keys(selectMode.articles).forEach(function (id) {
      const a = DATA.article(id);
      if (a && allIds.indexOf(a.folderId) < 0) articles += 1;
    });
    return { folders: allIds.length, articles: articles };
  }

  function checkBox(on) {
    return h('span', { class: 'check' + (on ? ' on' : ''), html: on ? icon('check', 13) : '' });
  }

  function paintCheck(row, on) {
    const box = row.querySelector('.check');
    if (box) {
      box.className = 'check' + (on ? ' on' : '');
      box.innerHTML = on ? icon('check', 13) : '';
    }
    row.classList.toggle('picked', !!on);
  }

  function updateSelBar() {
    if (!selCountEl) return;
    const c = selCounts();
    selCountEl.textContent = '已选 ' + c.articles + ' 篇' +
      (c.folders ? ' · ' + c.folders + ' 个文件夹' : '');
  }

  function togglePick(row, kind, item) {
    const bag = kind === 'folder' ? selectMode.folders : selectMode.articles;
    if (bag[item.id]) delete bag[item.id];
    else bag[item.id] = 1;
    paintCheck(row, !!bag[item.id]);
    updateSelBar();
  }

  function startSelect() {
    selectMode.on = true;
    selectMode.folders = {};
    selectMode.articles = {};
    App.refresh();
    UI.toast('勾文章或文件夹；勾文件夹会把里面所有文章一起带上');
  }

  function stopSelect() {
    selectMode.on = false;
    selectMode.folders = {};
    selectMode.articles = {};
    selCountEl = null;
    App.refresh();
  }

  async function exportSelection() {
    if (!window.TRANSFER) return;
    const c = selCounts();
    if (!c.articles) {
      UI.toast('还没勾到文章');
      return;
    }
    const ok = await window.TRANSFER.exportPackSelection(
      Object.keys(selectMode.folders),
      Object.keys(selectMode.articles)
    );
    if (ok) stopSelect();
  }

  function selBar() {
    selCountEl = h('div', { class: 'sel-count' });
    const bar = h('div', { class: 'selbar' }, [
      selCountEl,
      h('div', { class: 'sel-actions' }, [
        h('button', { class: 'btn sm', text: '取消', onclick: stopSelect }),
        h('button', { class: 'btn sm primary', text: '导出', onclick: exportSelection })
      ])
    ]);
    updateSelBar();
    return bar;
  }

  let drag = null;

  function siblingsOf(kind, parentId) {
    return kind === 'folder' ? DATA.childrenOf(parentId) : DATA.articlesOf(parentId);
  }

  function autoScroll(y) {
    const view = document.getElementById('view');
    if (!view) return;
    const box = view.getBoundingClientRect();
    if (y < box.top + 70) view.scrollTop -= 8;
    else if (y > box.bottom - 70) view.scrollTop += 8;
  }

  function scrollLoop() {
    if (!drag) return;
    autoScroll(drag.y);
    requestAnimationFrame(scrollLoop);
  }

  function onDragMove(e) {
    if (!drag) return;
    drag.y = e.clientY;
    drag.x = e.clientX;
    drag.el.style.transform = 'translateY(0)';
  }

  async function onDragEnd() {
    if (!drag) return;
    const item = drag;
    drag = null;
    item.el.classList.remove('dragging');
    const ids = siblingsOf(item.kind, item.parentId).map(function (s) {
      return s.id;
    }).filter(function (id) {
      return id !== item.id;
    });

    const twoCols = cols() > 1;
    let best = null;
    let bestDist = Infinity;
    UI.$$('.row', item.el.parentNode).forEach(function (r) {
      if (r === item.el) return;
      const b = r.getBoundingClientRect();
      const dx = item.x - (b.left + b.width / 2);
      const dy = item.y - (b.top + b.height / 2);
      const d = dx * dx + dy * dy;
      if (d < bestDist) { bestDist = d; best = { row: r, box: b }; }
    });

    let pos = ids.length;
    if (best) {
      const i = ids.indexOf(best.row.dataset.id);
      if (i >= 0) {
        const b = best.box;
        const cy = b.top + b.height / 2;
        const cx = b.left + b.width / 2;
        const before = twoCols
          ? (item.y < cy - b.height * 0.3) ||
            (Math.abs(item.y - cy) <= b.height * 0.3 && item.x < cx)
          : item.y < cy;
        pos = i + (before ? 0 : 1);
      }
    }
    ids.splice(pos, 0, item.id);
    await DATA.reorder(item.kind, item.parentId, ids);
    App.refresh();
  }

  function bindDrag(row, kind, item) {
    row.addEventListener('pointerdown', function (e) {
      if (!reorderMode || e.button) return;
      const startY = e.clientY;
      const timer = setTimeout(function () {
        drag = { kind: kind, parentId: kind === 'folder' ? (item.parentId || null) : item.folderId, id: item.id, el: row, x: e.clientX, y: e.clientY };
        row.classList.add('dragging');
        row._lpAt = Date.now();
        if (navigator.vibrate) navigator.vibrate(10);
        window.addEventListener('pointermove', onDragMove);
        window.addEventListener('pointerup', onDragEnd, { once: true });
        window.addEventListener('pointercancel', onDragEnd, { once: true });
        requestAnimationFrame(scrollLoop);
      }, 240);
      const cancel = function () { clearTimeout(timer); };
      row.addEventListener('pointerup', cancel, { once: true });
      row.addEventListener('pointerleave', cancel, { once: true });
      row.addEventListener('pointermove', function (ev) {
        if (Math.abs(ev.clientY - startY) > 10) cancel();
      });
    });
  }

  function cols() {
    const n = DATA.settings ? Number(DATA.settings.guideColumns) : 1;
    return n === 2 || n === 3 ? n : 1;
  }

  function listEl() {
    return h('div', { class: 'list' + (cols() > 1 ? ' cols-' + cols() : '') });
  }

  function rowFolder(f) {
    const direct = DATA.countArticles(f.id, false);
    const deep = DATA.countArticles(f.id, true);
    const badge = deep > direct ? '含子级 ' + deep + ' 篇' : direct + ' 篇';

    let trailing = null;
    if (!selectMode.on) {
      trailing = h('button', {
        class: 'icon-btn row-more',
        html: icon(cols() > 1 ? 'morev' : 'more', 18),
        onclick: function (e) {
          e.stopPropagation();
          folderMenu(f);
        }
      });
    }

    const row = h('div', { class: 'row' }, [
      checkBox(!!selectMode.folders[f.id]),
      h('span', { class: 'ico', html: icon('folder', 20) }),
      h('div', { class: 'row-main' }, [
        h('div', { class: 'row-title', text: f.name }),
        h('div', { class: 'row-sub', text: badge })
      ]),
      trailing
    ]);

    row.dataset.id = f.id;
    bindDrag(row, 'folder', f);

    row.addEventListener('click', function () {
      if (reorderMode) return;
      if (selectMode.on) {
        togglePick(row, 'folder', f);
        return;
      }
      if (row._lpAt && Date.now() - row._lpAt < 900) return;
      App.go('#/guide/' + f.id);
    });
    return row;
  }

  function rowArticle(a, showPath) {
    const tags = showPath ? orderedTags(a, search.tagIds) : DATA.tagsOf(a);
    const who = authorOf(a);
    const main = h('div', { class: 'row-main' }, [
      h('div', { class: 'row-title-line' }, [
        h('div', { class: 'row-title', text: a.title }),
        who ? h('span', { class: 'row-author', text: who }) : null
      ]),
      tagLine(tags),
      showPath
        ? h('div', { class: 'row-sub', text: DATA.pathLabel(a.folderId) })
        : null
    ]);

    let trailing = null;
    if (!selectMode.on) {
      trailing = h('button', {
        class: 'icon-btn row-more',
        html: icon(cols() > 1 ? 'morev' : 'more', 18),
        onclick: function (e) {
          e.stopPropagation();
          articleMenu(a);
        }
      });
    }

    const row = h('div', { class: 'row' }, [
      checkBox(!!selectMode.articles[a.id]),
      h('span', { class: 'ico', html: icon('doc', 20) }),
      main,
      trailing
    ]);

    row.dataset.id = a.id;
    bindDrag(row, 'article', a);

    row.addEventListener('click', function () {
      if (reorderMode) return;
      if (selectMode.on) {
        togglePick(row, 'article', a);
        return;
      }
      if (row._lpAt && Date.now() - row._lpAt < 900) return;
      App.go('#/article/' + a.id);
    });
    return row;
  }

  function breadcrumb(folder) {
    const path = DATA.pathOf(folder.id);
    const wrap = h('div', {
      class: 'chips',
      style: { marginBottom: '10px', flexWrap: 'wrap' }
    });
    const mk = function (label, id) {
      wrap.appendChild(h('button', {
        class: 'chip' + (id === folder.id ? ' on' : ''),
        text: label,
        onclick: function () {
          App.go(id ? '#/guide/' + id : '#/guide');
        }
      }));
    };
    mk('全部', null);
    path.forEach(function (f) {
      mk(f.name, f.id);
    });
    return wrap;
  }

  function builtinUpdate() {
    const v = String((DATA.index.meta && DATA.index.meta.builtinUpdatedAt) || '');
    const m = v.match(/^(\d{4})-(\d{1,2})/);
    return m ? m[1] + '.' + Number(m[2]) : '';
  }

  async function render(parts) {
    const folderId = parts && parts[0] ? parts[0] : null;
    const folder = folderId ? DATA.folder(folderId) : null;
    if (folderId && !folder) {
      App.setTitle('攻略');
      return h('div', { class: 'empty' }, ['这个文件夹不存在了']);
    }

    const parentId = folder ? folder.id : null;
    const childFolders = DATA.childrenOf(parentId);
    const articles = DATA.articlesOf(parentId);

    let sub;
    if (folder) {
      const total = DATA.countArticles(folder.id, true);
      sub = articles.length + ' 篇文章' + (total > articles.length ? '（含子级 ' + total + ' 篇）' : '');
    } else {
      const bu = builtinUpdate();
      sub = DATA.index.articles.length + ' 篇文章 · ' + childFolders.length + ' 个文件夹'
        + (bu ? ' · 内置攻略更新 ' + bu : '');
    }
    App.setTitle(folder ? folder.name : '攻略', sub);

    const actions = [];
    if (reorderMode) {
      actions.push({
        icon: 'check', label: '完成排序',
        onClick: function () {
          reorderMode = false;
          App.refresh();
        }
      });
    } else if (selectMode.on) {
      actions.push({ icon: 'close', label: '退出', onClick: stopSelect });
    } else {
      actions.push({
        icon: 'sort', label: '排序',
        onClick: function () { sortMenu(parentId); }
      });
      actions.push({
        icon: 'box', label: '选择导出',
        onClick: function () { startSelect(); }
      });
      actions.push({
        icon: 'add', label: '新建',
        onClick: function () { addMenu(parentId, folder); }
      });
    }
    App.setActions(actions);

    if (folder) {
      App.showBack(true, function () {
        App.go(folder.parentId ? '#/guide/' + folder.parentId : '#/guide');
      });
    } else {
      App.showBack(false);
    }

    const box = h('div', { class: selectMode.on ? 'selecting' : '' });
    if (folder) box.appendChild(breadcrumb(folder));

    const normal = h('div');
    const results = h('div', { style: { display: 'none' } });
    const paint = function () {
      const active = !!(search.q.trim() || search.tagIds.length);
      normal.style.display = active ? 'none' : '';
      results.style.display = active ? '' : 'none';
      if (active) fillResults(results);
    };

    if (!folder) box.appendChild(searchBar(paint));
    box.appendChild(normal);
    box.appendChild(results);

    if (!childFolders.length && !articles.length) {
      normal.appendChild(h('div', { class: 'empty' }, [
        h('span', { class: 'big', text: '🗂' }),
        h('div', { text: '这里是空的' }),
        h('div', { class: 'muted', style: { marginTop: '8px' }, text: '用右上角 + 新建文件夹或文章' })
      ]));
      paint();
      return box;
    }

    if (childFolders.length) {
      const list = listEl();
      childFolders.forEach(function (f) { list.appendChild(rowFolder(f)); });
      normal.appendChild(list);
    }

    if (articles.length) {
      normal.appendChild(h('div', { class: 'section-title', text: '文章' }));
      const list = listEl();
      articles.forEach(function (a) { list.appendChild(rowArticle(a)); });
      normal.appendChild(list);
    }

    if (reorderMode) {
      normal.appendChild(h('div', {
        class: 'muted',
        style: { marginTop: '16px', textAlign: 'center' },
        text: '长按某一行就能拖动排序，拖到屏幕上下边缘会自动滚动，改完点右上角「完成排序」'
      }));
    }

    if (selectMode.on) box.appendChild(selBar());

    paint();
    return box;
  }

  async function addMenu(parentId, folder) {
    const depth = folder ? DATA.depthOf(folder.id) : 0;
    const items = [{ key: 'article', label: '新建文章' }];
    if (depth < 3) items.push({ key: 'folder', label: '新建文件夹' });
    const pick = await UI.menu('新建', items);
    if (!pick) return;
    if (pick === 'article') newArticle(parentId);
    else if (pick === 'folder') newFolder(parentId);
  }

  window.PAGE_GUIDE = { render: render };
})();
