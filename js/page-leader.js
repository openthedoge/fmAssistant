(function () {
  'use strict';

  const h = UI.h;
  const icon = UI.icon;

  const state = {
    selection: {},
    dim: new Set()
  };

  function groups() {
    return (DATA.index.filters && DATA.index.filters.groups) || [];
  }

  function optLabel(o) {
    return typeof o === 'string' ? o : o.label || o.key;
  }
  function optKey(o) {
    return typeof o === 'string' ? o : o.key;
  }

  function picked(g) {
    return state.selection[g.key] || (state.selection[g.key] = []);
  }

  function capOf(g) {
    return g.pick || 99;
  }

  function complete() {
    return groups().every(function (g) {
      return picked(g).length >= capOf(g);
    });
  }

  function toggle(g, key) {
    const arr = picked(g);
    const i = arr.indexOf(key);
    if (i >= 0) {
      arr.splice(i, 1);
    } else {
      const cap = capOf(g);
      if (cap && arr.length >= cap) {
        UI.toast('「' + g.label + '」最多选 ' + cap + ' 个');
        return;
      }
      arr.push(key);
    }
    state.dim.clear();
    App.refreshKeep();
  }

  function coverOf(l) {
    if (!l.images || !l.images.length) return '';
    const idx = typeof l.cover === 'number' && l.cover < l.images.length ? l.cover : 0;
    return l.images[idx];
  }

  function hairLabel(key) {
    const g = groups().filter(function (x) { return x.key === 'hair'; })[0];
    if (!g) return key;
    const o = g.options.filter(function (x) { return optKey(x) === key; })[0];
    return o ? optLabel(o) : key;
  }

  function traitLine(l) {
    const g = groups().filter(function (x) { return x.key === 'features'; })[0];
    const feats = (l.features || []).map(function (k) {
      const o = g && g.options.filter(function (x) { return optKey(x) === k; })[0];
      return o ? optLabel(o) : k;
    });
    return [hairLabel(l.hair)].concat(feats).join(' · ');
  }

  async function removeLeader(l) {
    const ok = await UI.confirm(
      '删除「' + l.name + '」',
      '这条记录会从档案里移除，它的图片也一起删掉，其他组合不受影响。',
      '删除',
      true
    );
    if (!ok) return;
    await DATA.deleteLeader(l.id);
    state.dim.delete(l.id);
    App.refreshKeep();
  }

  const PHOTO_SIZE = 384;

  function cropSquare(path, size) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h) {
          reject(new Error('图片尺寸读不出来'));
          return;
        }
        const side = Math.min(w, h);
        const sx = Math.floor((w - side) / 2);
        const sy = Math.floor((h - side) / 2);
        const cv = document.createElement('canvas');
        cv.width = size;
        cv.height = size;
        const ctx = cv.getContext('2d');
        if (ctx.imageSmoothingQuality !== undefined) ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(cv.toDataURL('image/jpeg', 0.9).split(',')[1]);
      };
      img.onerror = function () { reject(new Error('图片读不出来')); };
      img.src = STORE.url(path);
    });
  }

  async function pickPhoto(set) {
    const res = await STORE.pickImage('images/leaders/' + set.id);
    if (!res || !res.ok) {
      if (res && res.error) UI.toast(res.error);
      return { canceled: true };
    }
    try {
      const b64 = await cropSquare(res.path, PHOTO_SIZE);
      const target = 'images/leaders/' + set.id + '/c_' + Date.now().toString(36) + '.jpg';
      await STORE.writeBase64(target, b64);
      if (res.path && res.path !== target) await STORE.remove(res.path);
      return { path: target };
    } catch (e) {
      UI.toast('图片处理失败：' + (e && e.message ? e.message : e));
      return { canceled: true };
    }
  }

  async function addInCombo() {
    const set = DATA.activeSet();
    if (!set) return;
    if (!STORE.isBridge) {
      UI.toast('浏览器里选不了图，先存一条没图的记录');
    }
    let path = '';
    if (STORE.isBridge) {
      const picked = await pickPhoto(set);
      if (picked.canceled) return;
      path = picked.path;
    }
    const hairG = groups().filter(function (g) { return g.key === 'hair'; })[0];
    const featG = groups().filter(function (g) { return g.key === 'features'; })[0];
    const form = await leaderForm({
      title: '补一个嫌疑人',
      okLabel: '添加',
      hair: hairG ? (state.selection[hairG.key] || [])[0] : '',
      features: featG ? (state.selection[featG.key] || []).slice() : []
    });
    if (!form) {
      if (path) await STORE.remove(path);
      return;
    }
    await DATA.addLeaderInCombo(state.selection, form.name, path, {
      hair: form.hair,
      features: form.features
    });
    App.refreshKeep();
  }

  function leaderForm(initial) {
    const init = initial || {};
    return new Promise(function (resolve) {
      const nameInput = h('input', { class: 'input', placeholder: '名字', value: init.name || '' });
      const hairGroup = groups().filter(function (g) { return g.key === 'hair'; })[0];
      const featGroup = groups().filter(function (g) { return g.key === 'features'; })[0];
      let hair = init.hair || (hairGroup ? optKey(hairGroup.options[0]) : '');
      const feats = (init.features || []).slice();

      const hairRow = h('div', { class: 'chips', style: { marginTop: '6px' } });
      const paintHair = function () {
        hairRow.innerHTML = '';
        (hairGroup ? hairGroup.options : []).forEach(function (o) {
          hairRow.appendChild(h('button', {
            class: 'chip' + (optKey(o) === hair ? ' on' : ''),
            text: optLabel(o),
            onclick: function () { hair = optKey(o); paintHair(); }
          }));
        });
      };
      paintHair();

      const featRow = h('div', { class: 'chips', style: { marginTop: '6px' } });
      const paintFeat = function () {
        featRow.innerHTML = '';
        (featGroup ? featGroup.options : []).forEach(function (o) {
          featRow.appendChild(h('button', {
            class: 'chip' + (feats.indexOf(optKey(o)) >= 0 ? ' on' : ''),
            text: optLabel(o),
            onclick: function () {
              const k = optKey(o);
              const i = feats.indexOf(k);
              if (i >= 0) feats.splice(i, 1);
              else if (featGroup && feats.length >= capOf(featGroup)) {
                UI.toast('最多选 ' + capOf(featGroup) + ' 个');
                return;
              } else feats.push(k);
              paintFeat();
            }
          }));
        });
      };
      paintFeat();

      const box = h('div', {}, [
        nameInput,
        h('div', { class: 'muted', style: { marginTop: '10px' }, text: '发色' }),
        hairRow,
        h('div', { class: 'muted', style: { marginTop: '10px' }, text: '特征（最多 3 个）' }),
        featRow
      ]);

      UI.modal({
        title: init.title || '新增首领',
        body: box,
        buttons: [
          { label: '取消', onClick: function () { resolve(null); } },
          {
            label: init.okLabel || '添加', primary: true, onClick: function () {
              const name = nameInput.value.trim();
              if (!name) { UI.toast('先写个名字'); return; }
              resolve({ name: name, hair: hair, features: feats.slice() });
            }
          }
        ]
      });
    });
  }

  async function addLeader() {
    const set = DATA.activeSet();
    if (!set) return;
    let path = '';
    if (STORE.isBridge) {
      const picked = await pickPhoto(set);
      if (picked.canceled) return;
      path = picked.path;
    }
    const data = await leaderForm({ title: '新增首领', okLabel: '添加' });
    if (!data) {
      if (path) await STORE.remove(path);
      return;
    }
    set.leaders.push({
      id: 'l_' + Math.random().toString(36).slice(2, 8),
      name: data.name,
      hair: data.hair,
      features: data.features,
      images: path ? [path] : [],
      cover: 0
    });
    await DATA.save();
    App.refreshKeep();
  }

  function clearAll() {
    state.selection = {};
    state.dim.clear();
    App.refreshKeep();
  }

  function renderFilters() {
    const box = h('div');
    const anyPicked = groups().some(function (g) { return picked(g).length > 0; });
    if (anyPicked) {
      const head = h('div', { class: 'filter-head' });
      head.appendChild(h('span', { class: 'muted', text: '筛选中' }));
      head.appendChild(h('button', {
        class: 'filter-clear',
        text: '清空条件',
        onclick: function () { clearAll(); }
      }));
      box.appendChild(head);
    }
    groups().forEach(function (g) {
      const arr = picked(g);
      const cap = capOf(g);
      const block = h('div', { class: 'filter-block' });
      block.appendChild(h('div', { class: 'filter-label' }, [
        h('span', { text: g.label }),
        h('span', { text: '已选 ' + arr.length + ' / ' + cap })
      ]));
      const row = h('div', { class: 'chips' });
      g.options.forEach(function (o) {
        const key = optKey(o);
        const on = arr.indexOf(key) >= 0;
        const full = !on && cap && arr.length >= cap;
        row.appendChild(h('button', {
          class: 'chip' + (on ? ' on' : ''),
          text: optLabel(o),
          disabled: full,
          onclick: function () { toggle(g, key); }
        }));
      });
      block.appendChild(row);
      box.appendChild(block);
    });
    return box;
  }

  function addCard() {
    const glyph = h('div', { class: 'add-glyph' });
    glyph.innerHTML = icon('add', 26);
    const card = h('div', { class: 'leader-card add-card' }, [
      h('div', { class: 'add-inner' }, [
        glyph,
        h('div', { class: 'add-text', text: '添加图片' })
      ])
    ]);
    card.addEventListener('click', function (e) {
      e.stopPropagation();
      addInCombo();
    });
    return card;
  }

  function leaderCard(l) {
    const cover = coverOf(l);
    const card = h('div', { class: 'leader-card' + (state.dim.has(l.id) ? ' dim' : '') }, [
      cover
        ? h('img', { src: STORE.url(cover), alt: l.name, loading: 'lazy' })
        : h('div', {
            class: 'leader-name',
            style: { aspectRatio: '1 / 1', alignItems: 'center', justifyContent: 'center' },
            text: '没有图片'
          }),
      h('div', { class: 'leader-name' }, [
        h('span', { text: l.name }),
        (l.images && l.images.length) ? null : h('span', { class: 'hint', text: '无图' })
      ]),
      h('div', { class: 'leader-traits', text: traitLine(l) })
    ]);

    let timer = null;
    let longPressed = false;

    card.addEventListener('pointerdown', function () {
      longPressed = false;
      timer = setTimeout(function () {
        timer = null;
        longPressed = true;
        card._lpAt = Date.now();
        if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.isActive)) {
        navigator.vibrate(12);
      }
        removeLeader(l);
      }, 520);
    });
    card.addEventListener('pointerup', function () {
      if (timer) { clearTimeout(timer); timer = null; }
    });
    card.addEventListener('pointercancel', function () {
      if (timer) { clearTimeout(timer); timer = null; }
    });
    card.addEventListener('click', function () {
      if (longPressed || (card._lpAt && Date.now() - card._lpAt < 900)) return;
      if (state.dim.has(l.id)) state.dim.delete(l.id);
      else state.dim.add(l.id);
      App.refreshKeep();
    });

    return card;
  }

  function setDate(s) {
    const v = String((s && s.updatedAt) || '');
    const m = v.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
    if (!m) return '';
    return m[1] + '.' + Number(m[2]) + (m[3] ? '.' + Number(m[3]) : '');
  }

  async function openSetMenu() {
    const ix = DATA.index;
    const cur = DATA.activeSet();
    const items = ix.leaderSets.map(function (s) {
      const d = setDate(s);
      return {
        key: 'set:' + s.id,
        label: s.name + (s.id === ix.activeSet ? '（当前）' : ''),
        hint: s.leaders.length + ' 人' + (d ? ' · 更新 ' + d : '')
      };
    });
    if (ix.leaderSets.length < (ix.maxSets || 3)) {
      items.push({ key: '__new', label: '新建空白档案', hint: '最多 ' + (ix.maxSets || 3) + ' 套' });
    }
    if (cur) {
      items.push({ key: '__copy', label: '复制这份档案到…', hint: '新建一份，或覆盖已有' });
      items.push({ key: '__export', label: '导出这份档案', hint: '发给别人' });
      if (!cur.builtin) {
        items.push({ key: '__del', label: '删除这份档案', hint: '不可撤销' });
      }
    }

    const pick = await UI.menu('首领档案', items);
    if (!pick) return;

    if (pick.indexOf('set:') === 0) {
      await DATA.setActiveSet(pick.slice(4));
      App.refreshKeep();
      return;
    }
    if (pick === '__new') {
      const name = await UI.prompt('档案名字', '我的首领');
      if (!name) return;
      const made = await DATA.createLeaderSet(name);
      if (!made) { UI.toast('最多 ' + (ix.maxSets || 3) + ' 套档案'); return; }
      App.refreshKeep();
      return;
    }
    if (pick === '__copy') {
      const room = ix.leaderSets.length < (ix.maxSets || 3);
      const others = ix.leaderSets.filter(function (s) {
        return s.id !== cur.id && !s.builtin;
      });
      const opts = [];
      if (room) opts.push({ key: '__blank', label: '新建空白档案', hint: cur.name + ' 副本' });
      others.forEach(function (s) {
        opts.push({
          key: 'set:' + s.id,
          label: '覆盖「' + s.name + '」',
          hint: s.leaders.length + ' 人' + (setDate(s) ? ' · 更新 ' + setDate(s) : '')
        });
      });
      if (!opts.length) {
        UI.toast('没有空位了，也没有能覆盖的自定义档案');
        return;
      }
      const to = await UI.menu('把「' + cur.name + '」复制到', opts);
      if (!to) return;
      if (to === '__blank') {
        const madeId = await DATA.copyLeaderSet(cur.id, null);
        if (!madeId) { UI.toast('复制失败'); return; }
        UI.toast('已复制成「' + cur.name + ' 副本」');
        App.refreshKeep();
        return;
      }
      const targetId = to.slice(4);
      const target = ix.leaderSets.filter(function (s) { return s.id === targetId; })[0];
      if (!target) return;
      const ok = await UI.confirm(
        '覆盖档案「' + target.name + '」',
        '它原来的 ' + target.leaders.length + ' 个首领和图片，会被「' + cur.name + '」的 '
          + cur.leaders.length + ' 个替换掉，不能撤销。',
        '覆盖', true
      );
      if (!ok) return;
      const doneId = await DATA.copyLeaderSet(cur.id, targetId);
      if (!doneId) { UI.toast('复制失败'); return; }
      UI.toast('已覆盖「' + target.name + '」');
      App.refreshKeep();
      return;
    }
    if (pick === '__export') {
      if (window.TRANSFER) TRANSFER.exportLeaderSet(ix.activeSet);
      return;
    }
    if (pick === '__del') {
      const ok = await UI.confirm(
        '删除档案「' + cur.name + '」',
        '这套档案里的 ' + cur.leaders.length + ' 个首领和图片会一起删掉，其他档案不受影响。',
        '删除', true
      );
      if (!ok) return;
      await DATA.deleteLeaderSet(cur.id);
      App.refreshKeep();
    }
  }

  async function render() {
    const set = DATA.activeSet();
    const d = setDate(set);
    App.setTitle('首领', set
      ? set.name + ' · ' + set.leaders.length + ' 人' + (d ? ' · 更新 ' + d : '')
      : '没有首领档案');
    App.showBack(false);
    App.subClick(openSetMenu);

    if (!set) {
      App.setActions([]);
      return h('div', { class: 'empty compact' }, [
        h('div', { text: '还没有首领档案' }),
        h('button', {
          class: 'btn', style: { marginTop: '12px' }, text: '新建一套档案',
          onclick: function () { openSetMenu(); }
        })
      ]);
    }

    const done = complete();

    App.setActions([
      { icon: 'add', label: '新增首领', onClick: addLeader }
    ]);

    const box = h('div');
    box.appendChild(renderFilters());

    if (!done) {
      const need = groups().filter(function (g) {
        return picked(g).length < capOf(g);
      }).map(function (g) {
        return g.label + ' ' + (capOf(g) - picked(g).length) + ' 个';
      });
      box.appendChild(h('div', { class: 'empty compact' }, [
        h('div', { text: '还差：' + need.join('、') }),
        h('div', { class: 'muted', style: { marginTop: '6px' }, text: '发色 1 个 + 外观特征 3 个，勾满就出结果。' })
      ]));
      return box;
    }

    const hits = DATA.matchLeaders(state.selection);
    box.appendChild(h('div', {
      class: 'section-title',
      text: '命中 ' + hits.length + ' 人'
    }));

    const grid = h('div', { class: 'leader-grid' });
    hits.forEach(function (l) {
      grid.appendChild(leaderCard(l));
    });
    grid.appendChild(addCard());
    box.appendChild(grid);

    if (!hits.length) {
      box.appendChild(h('div', {
        class: 'muted', style: { marginTop: '12px', textAlign: 'center' },
        text: '这个组合还没收录，点上方的格子补一张。'
      }));
    }

    if (state.dim.size) {
      box.appendChild(h('div', {
        class: 'muted', style: { marginTop: '14px', textAlign: 'center' },
        text: '已排除 ' + state.dim.size + ' 人（再点一下恢复）'
      }));
    }

    return box;
  }

  window.PAGE_LEADER = { render: render, addInCombo: addInCombo };
})();
