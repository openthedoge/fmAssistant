(function () {
  'use strict';

  const h = UI.h;

  const APP_VERSION = 'alpha-6';
  const DEFAULT_ABOUT = {
    app: 'CC攻略包',
    author: 'CC',
    repo: '',
    lines: ['本应用为玩家自制，与游戏官方无关。']
  };
  function aboutData() {
    const a = (typeof window !== 'undefined' && window.ABOUT) || {};
    return {
      app: a.app || DEFAULT_ABOUT.app,
      author: a.author || DEFAULT_ABOUT.author,
      repo: a.repo || '',
      lines: (a.lines && a.lines.length) ? a.lines : DEFAULT_ABOUT.lines
    };
  }

  function section(title) {
    return h('div', { class: 'section-title', text: title });
  }

  function kv(label, value, onClick, hint) {
    const row = h('div', { class: 'kv', style: onClick ? { cursor: 'pointer' } : {} }, [
      h('span', { class: 'k', text: label }),
      h('span', { class: 'v', text: value }),
      hint ? h('span', { class: 'muted', text: hint }) : null
    ]);
    if (onClick) row.addEventListener('click', onClick);
    return row;
  }

  function card(children) {
    return h('div', { class: 'card' }, children);
  }

  function tagManager() {
    const box = h('div');
    const paint = function () {
      box.innerHTML = '';
      DATA.index.tags
        .slice()
        .sort(function (a, b) { return DATA.tagUsage(b.id) - DATA.tagUsage(a.id); })
        .forEach(function (t) {
          const used = DATA.tagUsage(t.id);
          const row = h('div', { class: 'row' }, [
            h('span', { class: 'tag dot', text: t.name, style: { color: t.color } }),
            h('div', { class: 'row-main' }),
            h('span', { class: 'count-badge', text: used + ' 篇' }),
            h('button', {
              class: 'icon-btn', style: { background: 'transparent', width: '28px', height: '28px' },
              html: UI.icon('more', 18),
              onclick: function (e) {
                e.stopPropagation();
                tagMenu(t, paint);
              }
            })
          ]);
          box.appendChild(row);
        });
      box.appendChild(h('button', {
        class: 'btn', style: { marginTop: '10px', width: '100%' }, text: '+ 新建标签',
        onclick: async function () {
          const name = await UI.prompt('标签名字');
          if (!name) return;
          const tag = await DATA.addTag(name, null);
          const color = await UI.pickColor(tag ? tag.color : null);
          if (color && tag) await DATA.updateTagColor(tag.id, color);
          paint();
        }
      }));
    };
    paint();
    UI.modal({ title: '管理标签', body: box, buttons: [{ label: '完成', primary: true }] });
  }

  async function tagMenu(t, refresh) {
    const pick = await UI.menu(t.name, [
      { key: 'rename', label: '重命名' },
      { key: 'color', label: '改颜色', hint: t.color },
      { key: 'merge', label: '合并到…' },
      { key: 'delete', label: '删除', danger: true, hint: DATA.tagUsage(t.id) + ' 篇在用' }
    ]);
    if (!pick) return;
    if (pick === 'rename') {
      const name = await UI.prompt('标签名字', t.name);
      if (name) await DATA.renameTag(t.id, name);
    } else if (pick === 'color') {
      const color = await UI.pickColor(t.color);
      if (color) await DATA.updateTagColor(t.id, color);
    } else if (pick === 'merge') {
      const target = await pickTag(t.id);
      if (target) await DATA.mergeTag(t.id, target);
    } else if (pick === 'delete') {
      const used = DATA.tagUsage(t.id);
      const ok = await UI.confirm(
        '删除标签',
        used ? '有 ' + used + ' 篇文章在用，删掉会从这些文章里移除。' : '确认删除？',
        '删除', true
      );
      if (!ok) return;
      await DATA.deleteTag(t.id);
    }
    refresh();
  }

  function pickTag(exceptId) {
    return new Promise(function (resolve) {
      const list = h('div', { class: 'menu' });
      DATA.index.tags.filter(function (t) {
        return t.id !== exceptId;
      }).forEach(function (t) {
        list.appendChild(h('button', {
          class: 'menu-item',
          onclick: function () { UI.closeTopModal(); resolve(t.id); }
        }, [
          h('span', { class: 'tag dot', text: t.name, style: { color: t.color } }),
          h('span', { class: 'menu-hint', text: DATA.tagUsage(t.id) + ' 篇' })
        ]));
      });
      UI.modal({
        title: '合并到哪个标签', body: list,
        buttons: [{ label: '取消', onClick: function () { resolve(null); } }]
      });
    });
  }

  async function recyclePanel() {
    const cfg = DATA.settings.recycle;
    const usage = DATA.recycleUsage();
    const box = h('div');

    const list = h('div');
    const paint = function () {
      list.innerHTML = '';
      const items = DATA.recycleList();
      if (!items.length) {
        list.appendChild(h('div', { class: 'muted', style: { padding: '16px 0' }, text: '回收站是空的' }));
        return;
      }
      items.forEach(function (r) {
        const n = (r.articles || []).length;
        const row = h('div', { class: 'row' }, [
          h('div', { class: 'row-main' }, [
            h('div', { class: 'row-title', text: r.name }),
            h('div', {
              class: 'row-sub',
              text: (r.kind === 'folder' ? '文件夹' : '文章') + ' · ' + n + ' 篇 · ' + UI.fmtDate(r.at)
            })
          ]),
          h('button', {
            class: 'btn sm', text: '恢复',
            onclick: async function () {
              await DATA.restoreRecycle(r.id);
              UI.toast('已恢复');
              paint();
              App.refreshKeep();
            }
          })
        ]);
        list.appendChild(row);
      });
    };
    paint();

    const retain = h('div', { class: 'kv' }, [
      h('span', { class: 'k', text: '保留时长' }),
      h('span', {
        class: 'v', text: cfg.retainDays ? cfg.retainDays + ' 天' : '永久', style: { cursor: 'pointer' },
        onclick: async function () {
          const pick = await UI.menu('保留多久', [
            { key: 7, label: '7 天' }, { key: 30, label: '30 天' }, { key: 60, label: '60 天' },
            { key: 90, label: '90 天' }, { key: 0, label: '永久保留', hint: '注意占用' }
          ]);
          if (pick === null) return;
          cfg.retainDays = Number(pick);
          await DATA.save();
          recyclePanel();
        }
      })
    ]);

    const cap = h('div', { class: 'kv' }, [
      h('span', { class: 'k', text: '最多保留' }),
      h('span', {
        class: 'v', text: cfg.maxItems ? cfg.maxItems + ' 条' : '不限', style: { cursor: 'pointer' },
        onclick: async function () {
          const pick = await UI.menu('最多保留几条', [
            { key: 10, label: '10 条' }, { key: 100, label: '100 条' }, { key: 300, label: '300 条' },
            { key: 500, label: '500 条' }, { key: 0, label: '不限' }
          ]);
          if (pick === null) return;
          cfg.maxItems = Number(pick);
          await DATA.save();
          recyclePanel();
        }
      })
    ]);

    box.appendChild(h('div', { class: 'muted', style: { marginBottom: '8px' },
      text: '现在有 ' + usage.entries + ' 条 / ' + usage.articles + ' 篇文章在回收站' }));
    box.appendChild(retain);
    box.appendChild(cap);
    box.appendChild(h('div', { style: { height: '10px' } }));
    box.appendChild(list);
    box.appendChild(h('div', { class: 'row-actions' }, [
      h('button', {
        class: 'btn danger', text: '清空回收站', style: { flex: '1' },
        onclick: async function () {
          const ok = await UI.confirm('清空回收站', '里面的内容将永久消失，无法恢复。', '清空', true);
          if (!ok) return;
          await DATA.emptyRecycle();
          UI.toast('已清空');
          paint();
          App.refreshKeep();
        }
      })
    ]));

    box.appendChild(h('div', { class: 'muted', style: { margin: '16px 0 4px' }, text: '清理无引用文件' }));
    box.appendChild(h('div', { class: 'muted', style: { marginBottom: '8px' },
      text: '删掉的文章正文、没人再引用的图片会留在数据目录里。模板和回收站里用到的图片算「在用」，不会被清掉。' }));
    box.appendChild(h('div', { class: 'row-actions' }, [
      h('button', {
        class: 'btn', text: '扫描可清理的文件', style: { flex: '1' },
        onclick: async function () {
          const junk = await DATA.scanJunk();
          if (junk === null) {
            UI.toast('浏览器预览里读不到文件列表，装到手机上才能清理');
            return;
          }
          const total = junk.images.length + junk.bodies.length;
          if (!total) {
            UI.toast('没有可清理的文件');
            return;
          }
          const mb = junk.bytes / 1024 / 1024;
          const size = mb >= 0.1 ? mb.toFixed(1) + ' MB' : Math.max(1, Math.round(junk.bytes / 1024)) + ' KB';
          const ok = await UI.confirm(
            '清理无引用文件',
            '可清理 ' + total + ' 个文件（约 ' + size + '）：图片 ' + junk.images.length + ' 张、正文 ' +
              junk.bodies.length + ' 篇。删掉就找不回来了。',
            '清理',
            true
          );
          if (!ok) return;
          const n = await DATA.cleanJunk(junk);
          UI.toast('已清理 ' + n + ' 个文件');
        }
      })
    ]));

    UI.modal({ title: '回收站', body: box, buttons: [{ label: '关闭', primary: true }] });
  }

  async function render() {
    App.setTitle('设置', 'CC攻略包');
    App.showBack(false);
    App.setActions([]);

    const s = DATA.settings;
    const box = h('div');

    box.appendChild(section('作者'));
    const nameRow = kv('我的名字', s.authorName || '点击改名', async function () {
      const name = await UI.prompt('显示名字', s.authorName, '例如 CC');
      if (!name) return;
      s.authorName = name;
      await DATA.save();
      nameRow.querySelector('.v').textContent = name;
      UI.toast('已保存');
    });
    box.appendChild(card([
      nameRow,
      kv('身份标识', 'CC#' + String(s.authorId || '').slice(0, 4)),
      h('div', { class: 'muted', style: { marginTop: '8px' },
        text: '写文章和导出时会带上这个名字。身份标识用来区分同名的人。' })
    ]));

    box.appendChild(section('外观'));
    const themeRow = kv('主题', s.theme === 'light' ? '浅色' : '深色', async function () {
      s.theme = s.theme === 'light' ? 'dark' : 'light';
      await DATA.save();
      App.applyTheme();
      themeRow.querySelector('.v').textContent = s.theme === 'light' ? '浅色' : '深色';
    });
    box.appendChild(card([themeRow]));

    box.appendChild(section('内容'));
    box.appendChild(card([
      kv('文章', DATA.index.articles.length + ' 篇'),
      kv('文件夹', DATA.index.folders.length + ' 个'),
      kv('标签', DATA.index.tags.length + ' 个', tagManager)
    ]));

    await DATA.loadPack();
    const packRow = kv('复制原始档案包', '版本：' + (DATA.packVersion() || '—'), async function () {
      const ix = DATA.index;
      const max = ix.maxSets || 3;
      if (ix.leaderSets.length < max) {
        UI.toast('正在复制首领立绘…');
        const made = await DATA.copyPackToNew('');
        if (!made) {
          UI.toast('复制失败');
          return;
        }
        UI.toast('已复制成「' + made.name + '」');
      } else {
        const opts = ix.leaderSets.map(function (s) {
          return { key: 'set:' + s.id, label: '覆盖「' + s.name + '」', hint: s.leaders.length + ' 人' };
        });
        const pick = await UI.menu('档案位满了，覆盖哪一套', opts);
        if (!pick) return;
        const target = DATA.setById(pick.slice(4));
        if (!target) return;
        const ok = await UI.confirm(
          '覆盖「' + target.name + '」',
          '它原来的 ' + target.leaders.length + ' 个首领和图片会被原始档案包替换，不能撤销。',
          '覆盖', true
        );
        if (!ok) return;
        UI.toast('正在复制首领立绘…');
        const done = await DATA.copyLeaderSet(DATA.packSet().id, target.id);
        if (!done) {
          UI.toast('复制失败');
          return;
        }
        UI.toast('已覆盖「' + target.name + '」');
      }
      packRow.querySelector('.v').textContent = '版本：' + (DATA.packVersion() || '—');
      App.refreshKeep();
    });
    box.appendChild(section('首领档案'));
    box.appendChild(card([
      packRow,
      kv('我的档案', DATA.index.leaderSets.length + ' / ' + (DATA.index.maxSets || 3) + ' 套'),
      h('div', { class: 'muted', style: { marginTop: '8px' },
        text: '原始档案包只读，复制出来之后才能在首领页里改。' })
    ]));

    box.appendChild(section('回收站'));
    box.appendChild(card([
      kv('回收站', DATA.recycleUsage().entries + ' 条', recyclePanel)
    ]));

    const posRow = kv('自选位置', s.exportPicker === false ? '关' : '开', async function () {
      s.exportPicker = s.exportPicker === false;
      await DATA.save();
      posRow.querySelector('.v').textContent = s.exportPicker === false ? '关' : '开';
    });
    box.appendChild(section('备份与分享'));
    box.appendChild(card([
      kv('导出完整备份', '含图片，可还原', function () {
        if (window.TRANSFER) TRANSFER.exportBackup();
      }),
      kv('导出全部攻略包', '给别人用，追加导入', function () {
        if (window.TRANSFER) TRANSFER.exportPack(null);
      }),
      kv('导入备份 / 攻略包 / 档案', '从 zip 读回', function () {
        if (window.TRANSFER) TRANSFER.importAny();
      }),
      posRow
    ]));

    box.appendChild(section('关于'));
    const ab = aboutData();
    const intro = h('div', { class: 'about' });
    ab.lines.forEach(function (line) {
      intro.appendChild(h('p', { class: 'about-p', text: line }));
    });
    const repo = ab.repo || '';
    const repoRow = repo
      ? kv('仓库', repo.replace(/^https?:\/\//, ''), function () { window.location.href = repo; })
      : kv('仓库', '待填写');
    box.appendChild(card([
      kv('应用', ab.app + ' ' + APP_VERSION),
      kv('作者', ab.author),
      repoRow,
      intro
    ]));

    return box;
  }

  window.PAGE_SETTINGS = { render: render };
})();
