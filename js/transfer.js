(function () {
  'use strict';

  const h = UI.h;
  const FORMAT = 'cckerfm';
  const FORMAT_VERSION = 1;

  function rid(prefix) {
    return prefix + Math.random().toString(36).slice(2, 8);
  }

  function safeName(s) {
    return String(s || '未命名').replace(/[\\/:*?"<>|\n\r\t]/g, '_').slice(0, 60);
  }

  function stamp() {
    const iso = UI.nowIso();
    return iso.slice(0, 10).replace(/-/g, '') + '-' + iso.slice(11, 16).replace(':', '');
  }

  function pickerOn() {
    return !DATA.settings || DATA.settings.exportPicker !== false;
  }

  function reportSave(res, okText) {
    if (res && res.ok) {
      UI.toast(okText + (res.saved ? '：' + res.saved : ''));
      return true;
    }
    if (res && res.canceled) {
      UI.toast('已取消，什么都没写');
      return false;
    }
    UI.toast((res && res.error) || '导出失败');
    return false;
  }

  function mimeOf(path) {
    const ext = (path.split('.').pop() || '').toLowerCase();
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'gif') return 'image/gif';
    if (ext === 'bmp') return 'image/bmp';
    return 'image/jpeg';
  }

  function requireBridge() {
    if (!STORE.isBridge) {
      UI.toast('这个功能要在手机上用');
      return false;
    }
    return true;
  }

  async function exportArticle(id) {
    if (!requireBridge()) return;
    const a = DATA.article(id);
    if (!a) return;
    UI.toast('正在生成…');
    const body = await DATA.readBody(id);

    const tmp = document.createElement('div');
    tmp.innerHTML = body || '';
    UI.$$('img', tmp).forEach(function (img) {
      const p = img.getAttribute('data-img');
      if (!p) return;
      const b64 = STORE.readBase64(p);
      if (b64) img.setAttribute('src', 'data:' + mimeOf(p) + ';base64,' + b64);
      else img.remove();
    });

    const tags = DATA.tagsOf(a).map(function (t) {
      return t.name;
    }).join('、');

    const html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + UI.esc(a.title) + '</title><style>' +
      'body{max-width:720px;margin:0 auto;padding:24px 18px 60px;' +
      'font:16px/1.75 -apple-system,"Noto Sans SC","Microsoft YaHei",sans-serif;color:#1b1e24;background:#fff}' +
      'h1{font-size:24px;line-height:1.35;margin:0 0 8px}' +
      '.meta{color:#6f7683;font-size:13px;margin-bottom:16px}' +
      '.summary{border-left:3px solid #c8102e;background:#fdf2f4;padding:8px 12px;margin:14px 0;font-size:14px}' +
      'img{max-width:100%;height:auto;border-radius:10px;display:block;margin:12px auto}' +
      'blockquote{border-left:3px solid #e0e3e9;color:#5c636f;margin:12px 0;padding:4px 12px}' +
      'hr{border:0;border-top:1px solid #e0e3e9;margin:18px 0}' +
      'a{color:#c8102e}' +
      '</style></head><body>' +
      '<h1>' + UI.esc(a.title) + '</h1>' +
      '<div class="meta">' + UI.esc(a.authorName || '未署名') + ' · ' +
      UI.esc(UI.fmtDate(a.updatedAt || a.createdAt)) +
      (tags ? ' · ' + UI.esc(tags) : '') + '</div>' +
      (a.summary ? '<div class="summary">' + UI.esc(a.summary) + '</div>' : '') +
      tmp.innerHTML + '</body></html>';

    const rel = 'export-one/' + safeName(a.title) + '.html';
    await STORE.writeText('.staging/' + rel, html);

    const shareName = '分享-' + safeName(a.title) + '.html';
    const res = await STORE.exportFile(rel, shareName, 'text/html', pickerOn());
    reportSave(res, '已保存');
  }

  async function clearExport() {
    await STORE.remove('.staging/export');
    await STORE.mkdir('.staging/export');
  }

  function manifest(kind, scope, counts) {
    return {
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      schemaVersion: DATA.index.schemaVersion || 3,
      contentVersion: DATA.index.contentVersion || 1,
      kind: kind,
      scope: scope,
      exportedAt: UI.nowIso(),
      exportedBy: {
        authorId: DATA.settings.authorId,
        authorName: DATA.settings.authorName
      },
      counts: counts
    };
  }

  async function exportBackup() {
    if (!requireBridge()) return;
    UI.toast('正在打包备份…');
    try {
      await clearExport();
      await STORE.writeText('.staging/export/index.json', JSON.stringify(DATA.index));
      await STORE.writeText('.staging/export/settings.json', JSON.stringify(DATA.settings, null, 2));

      for (const a of DATA.index.articles) {
        const body = await DATA.readBody(a.id);
        await STORE.writeText('.staging/export/articles/' + a.id + '.html', body || '');
      }

      STORE.copyTree('images', '.staging/export/images');

      const mf = manifest('backup', 'all', {
        folders: DATA.index.folders.length,
        articles: DATA.index.articles.length,
        tags: DATA.index.tags.length,
        leaders: (DATA.activeSet() ? DATA.activeSet().leaders.length : 0)
      });
      await STORE.writeText('.staging/export/manifest.json', JSON.stringify(mf, null, 2));

      const res = await STORE.exportZip('CC备份-' + stamp() + '.zip', pickerOn());
      reportSave(res, '已保存');
    } catch (e) {
      UI.toast('导出失败：' + e.message);
    }
  }

  function collectPick(folderIds, articleIds) {
    const picked = [];
    (folderIds || []).forEach(function (id) {
      if (picked.indexOf(id) < 0) picked.push(id);
      DATA.descendants(id).forEach(function (d) {
        if (picked.indexOf(d) < 0) picked.push(d);
      });
    });
    const arts = DATA.index.articles.filter(function (a) {
      return picked.indexOf(a.folderId) >= 0 || (articleIds || []).indexOf(a.id) >= 0;
    });
    return { folderIds: picked, articles: arts };
  }

  async function writePack(folderIds, articles, scope) {
    await clearExport();
    const bodies = {};
    for (const a of articles) {
      bodies[a.id] = await DATA.readBody(a.id);
    }
    const payload = {
      folders: DATA.index.folders.filter(function (f) { return folderIds.indexOf(f.id) >= 0; }),
      articles: articles.map(function (a) {
        return { meta: a, body: bodies[a.id] || '' };
      }),
      tags: DATA.index.tags
    };
    await STORE.writeText('.staging/export/pack.json', JSON.stringify(payload));
    STORE.copyTree('images', '.staging/export/images');
    const mf = manifest('pack', scope, {
      folders: payload.folders.length,
      articles: payload.articles.length,
      tags: payload.tags.length
    });
    await STORE.writeText('.staging/export/manifest.json', JSON.stringify(mf, null, 2));
    const res = await STORE.exportZip('CC攻略包-' + stamp() + '.zip', pickerOn());
    reportSave(res, '已保存');
  }

  async function exportPack(folderId) {
    if (!requireBridge()) return;
    const picks = collectPick(folderId ? [folderId] : DATA.index.folders.map(function (f) {
      return f.id;
    }), []);
    if (!picks.articles.length) {
      UI.toast('这下面还没有文章');
      return;
    }
    const ok = await UI.confirm(
      '导出攻略包',
      '包含 ' + picks.folderIds.length + ' 个文件夹、' + picks.articles.length + ' 篇文章。' +
      '别人导入时会另起一份，不会覆盖他自己的内容。',
      '导出'
    );
    if (!ok) return;

    UI.toast('正在打包…');
    try {
      await writePack(picks.folderIds, picks.articles, folderId || 'all');
    } catch (e) {
      UI.toast('导出失败：' + e.message);
    }
  }

  async function exportPackSelection(folderIds, articleIds) {
    if (!requireBridge()) return false;
    const picks = collectPick(folderIds || [], articleIds || []);
    if (!picks.articles.length) {
      UI.toast('选中的内容里还没有文章');
      return false;
    }
    const ok = await UI.confirm(
      '导出攻略包',
      '勾了 ' + (folderIds || []).length + ' 个文件夹、' + (articleIds || []).length + ' 篇单独的文章，' +
      '实际包含 ' + picks.articles.length + ' 篇文章。导入时另起一份，不会覆盖别人的内容。',
      '导出'
    );
    if (!ok) return false;

    UI.toast('正在打包…');
    try {
      await writePack(picks.folderIds, picks.articles, 'selection');
      return true;
    } catch (e) {
      UI.toast('导出失败：' + e.message);
      return false;
    }
  }

  function countImages(set) {
    let n = 0;
    (set.leaders || []).forEach(function (l) {
      n += (l.images || []).length;
    });
    return n;
  }

  async function exportLeaderSet(setId) {
    if (!requireBridge()) return;
    const sets = DATA.index.leaderSets || [];
    const set = sets.filter(function (s) {
      return s.id === (setId || DATA.index.activeSet);
    })[0];
    if (!set) {
      UI.toast('没有可导出的档案');
      return;
    }
    if (!set.leaders.length) {
      UI.toast('这份档案还是空的');
      return;
    }
    const ok = await UI.confirm(
      '导出首领档案',
      '「' + set.name + '」共 ' + set.leaders.length + ' 个首领、' + countImages(set) + ' 张图。' +
      '别人导入后只能放进空的档案位，不会覆盖他自己的档案。',
      '导出'
    );
    if (!ok) return;

    UI.toast('正在打包档案…');
    try {
      await clearExport();
      const payload = {
        set: {
          id: set.id,
          name: set.name,
          createdAt: set.createdAt,
          leaders: set.leaders
        }
      };
      await STORE.writeText('.staging/export/set.json', JSON.stringify(payload));
      STORE.copyTree('images/leaders/' + set.id, '.staging/export/images/leaders/' + set.id);
      const mf = manifest('leaders', set.id, {
        sets: 1,
        leaders: set.leaders.length,
        images: countImages(set)
      });
      mf.setName = set.name;
      await STORE.writeText('.staging/export/manifest.json', JSON.stringify(mf, null, 2));
      const res = await STORE.exportZip('CC首领档案-' + safeName(set.name) + '-' + stamp() + '.zip', pickerOn());
      reportSave(res, '已保存');
    } catch (e) {
      UI.toast('导出失败：' + e.message);
    }
  }

  async function importLeaderSet(mf, dir) {
    const raw = await STORE.readText(dir + 'set.json');
    if (!raw) {
      UI.toast('档案包里没有内容');
      return;
    }
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch (e) {
      UI.toast('档案包坏了');
      return;
    }
    const set = payload.set;
    if (!set || !Array.isArray(set.leaders)) {
      UI.toast('档案包格式不对');
      return;
    }

    const who = (mf.exportedBy && mf.exportedBy.authorName) || '未知';
    const srcId = set.id || '';
    const maxSets = DATA.index.maxSets || 3;
    const sets = DATA.index.leaderSets;
    const hasRoom = sets.length < maxSets;
    const imgs = countImages(set);
    const desc = '来自「' + who + '」：' + set.leaders.length + ' 个首领、' + imgs + ' 张图。';

    const nid = 'ls_' + Math.random().toString(36).slice(2, 7);
    const active = DATA.activeSet();
    let replaceSet = null;

    if (hasRoom) {
      const ok = await UI.confirm(
        '导入首领档案',
        desc + '会放进新的档案位（' + (sets.length + 1) + '/' + maxSets + '），不影响现有档案。',
        '导入'
      );
      if (!ok) return;
    } else {
      if (active && (active.builtin || active.id === 'ls_builtin')) {
        const rest = sets.filter(function (s) {
          return !(s.builtin || s.id === 'ls_builtin');
        });
        UI.toast(rest.length
          ? '档案位满了，先切到自己的档案再导入'
          : '档案位满了，先删掉一套自定义档案');
        return;
      }
      replaceSet = active;
      const ok = await UI.confirm(
        '档案位满了',
        desc + '已经存了 ' + sets.length + ' 套（上限 ' + maxSets + '）。只能替换当前档案「' +
        (active ? active.name : '') + '」，它原来的 ' + (active ? countImages(active) : 0) + ' 张图会被删掉。',
        '替换',
        true
      );
      if (!ok) return;
    }

    const src = '.staging/import/images/leaders/' + srcId;
    const copied = STORE.copyTree(src, 'images/leaders/' + nid);
    if (!copied && srcId) STORE.copyTree('.staging/import/images', 'images');

    const leaders = set.leaders.map(function (l) {
      return {
        id: l.id || rid('l_'),
        name: l.name || '未命名',
        hair: l.hair || '',
        features: (l.features || []).slice(),
        images: (l.images || []).map(function (p) {
          if (srcId && p.indexOf('images/leaders/' + srcId + '/') === 0) {
            return 'images/leaders/' + nid + '/' + p.slice(('images/leaders/' + srcId + '/').length);
          }
          return p;
        }),
        cover: l.cover || 0
      };
    });

    if (replaceSet) {
      STORE.remove('images/leaders/' + replaceSet.id);
      DATA.index.leaderSets = sets.filter(function (s) {
        return s.id !== replaceSet.id;
      });
    }
    DATA.index.leaderSets.push({
      id: nid,
      name: (set.name || '导入的档案') + (hasRoom ? '' : '（替换）'),
      builtin: false,
      createdAt: UI.nowIso(),
      leaders: leaders
    });
    DATA.index.activeSet = nid;
    DATA.normalize();
    await DATA.save();
    UI.toast('档案已导入（' + leaders.length + ' 人）');
    App.refresh();
  }

  function normalizeTag(packTag) {
    const exist = DATA.index.tags.filter(function (t) {
      return t.name === packTag.name;
    })[0];
    if (exist) return exist.id;
    const t = {
      id: rid('t_'),
      name: packTag.name,
      color: packTag.color || '#7a6bd6',
      source: 'user',
      createdAt: UI.nowIso()
    };
    DATA.index.tags.push(t);
    return t.id;
  }

  function pickTargetFolder(title, hint) {
    return new Promise(function (resolve) {
      let done = false;
      const finish = function (v) {
        if (done) return;
        done = true;
        resolve(v);
      };
      const list = h('div', { class: 'list' });
      const item = function (label, value, depth) {
        const row = h('div', {
          class: 'row',
          style: { paddingLeft: (12 + depth * 14) + 'px' }
        }, [h('div', { class: 'row-title', text: label })]);
        row.addEventListener('click', function () {
          finish(value);
          m.close();
        });
        list.appendChild(row);
      };
      if (hint) {
        list.appendChild(h('div', { class: 'muted', style: { padding: '0 2px 8px' }, text: hint }));
      }
      item('根目录', null, 0);
      DATA.index.folders.forEach(function (f) {
        item(f.name, f.id, DATA.depthOf(f.id));
      });
      const m = UI.modal({
        title: title || '导入到哪里',
        body: list,
        buttons: [{ label: '取消' }],
        onClose: function () { finish(undefined); }
      });
    });
  }

  async function importPack(payload, targetParentId) {
    const nextOrder = function (parentId) {
      let max = -1;
      DATA.index.folders.forEach(function (f) {
        if ((f.parentId || null) === (parentId || null) && f.order > max) max = f.order;
      });
      DATA.index.articles.forEach(function (a) {
        if ((a.folderId || null) === (parentId || null) && a.order > max) max = a.order;
      });
      return max + 1;
    };
    const folderMap = {};
    payload.folders.forEach(function (f) {
      const nid = rid('f_');
      folderMap[f.id] = nid;
      const parent = f.parentId && folderMap[f.parentId] ? folderMap[f.parentId] : (targetParentId || null);
      DATA.index.folders.push({
        id: nid,
        name: f.name,
        parentId: parent,
        order: nextOrder(parent),
        builtin: false,
        createdAt: UI.nowIso()
      });
    });

    const tagMap = {};
    payload.tags.forEach(function (t) {
      tagMap[t.id] = normalizeTag(t);
    });

    for (const item of payload.articles) {
      const meta = item.meta;
      const nid = rid('a_');
      DATA.index.articles.push({
        id: nid,
        title: meta.title,
        folderId: folderMap[meta.folderId] || targetParentId || null,
        tagIds: (meta.tagIds || []).map(function (t) { return tagMap[t]; }).filter(Boolean),
        summary: meta.summary || '',
        authorId: meta.authorId || '',
        authorName: meta.authorName || '外部作者',
        order: nextOrder(folderMap[meta.folderId] || targetParentId || null),
        createdAt: meta.createdAt || UI.nowIso(),
        updatedAt: meta.updatedAt || UI.nowIso(),
        builtin: false
      });
      await STORE.writeText('articles/' + nid + '.html', item.body || '');
    }
  }

  async function importAny() {
    if (!requireBridge()) return;
    const res = await STORE.importZip();
    if (!res || !res.ok) {
      if (res && res.error && res.error !== '已取消') UI.toast(res.error);
      return;
    }

    const dir = '.staging/import/';
    const mfRaw = await STORE.readText(dir + 'manifest.json');
    if (!mfRaw) {
      UI.toast('这不是 CC攻略包 的文件');
      return;
    }
    let mf;
    try {
      mf = JSON.parse(mfRaw);
    } catch (e) {
      UI.toast('包里的 manifest 坏了');
      return;
    }
    if (mf.format !== FORMAT) {
      UI.toast('不是 CC攻略包 的文件');
      return;
    }

    const counts = mf.counts || {};
    const who = (mf.exportedBy && mf.exportedBy.authorName) || '未知';
    const same = mf.exportedBy && mf.exportedBy.authorId === DATA.settings.authorId;

    if (mf.kind === 'leaders') {
      await importLeaderSet(mf, dir);
      return;
    }

    if (mf.kind === 'backup') {
      const ok = await UI.confirm(
        '恢复备份',
        '来自「' + who + '」，' + (counts.articles || 0) + ' 篇文章。恢复会替换当前全部攻略内容。',
        '恢复',
        true
      );
      if (!ok) return;
      const rawIndex = await STORE.readText(dir + 'index.json');
      const rawSettings = await STORE.readText(dir + 'settings.json');
      if (!rawIndex) {
        UI.toast('备份里没有 index.json');
        return;
      }
      STORE.copyTree('.staging/import/images', 'images');
      const idx = JSON.parse(rawIndex);
      DATA.index = idx;
      if (rawSettings) {
        try {
          const s = JSON.parse(rawSettings);
          if (!same) {
            s.authorId = DATA.settings.authorId;
            s.authorName = DATA.settings.authorName;
          }
          DATA.settings = s;
        } catch (e) {  }
      }
      DATA.normalize();
      DATA.bodies.clear();
      await DATA.save();
      UI.toast('已恢复');
      location.hash = '#/guide';
      App.refresh();
      return;
    }

    const rawPack = await STORE.readText(dir + 'pack.json');
    if (!rawPack) {
      UI.toast('包里没有内容');
      return;
    }
    const payload = JSON.parse(rawPack);
    const ok = await UI.confirm(
      '导入攻略包',
      '来自「' + who + '」：' + (payload.folders || []).length + ' 个文件夹、' +
      (payload.articles || []).length + ' 篇文章。会作为新内容追加进来，不会覆盖你的。',
      '下一步'
    );
    if (!ok) return;

    const target = await pickTargetFolder(
      '导入到哪个文件夹',
      '「' + (payload.folders || []).length + ' 个文件夹、' + (payload.articles || []).length + ' 篇文章」会放进这里'
    );
    if (target === undefined) return;

    STORE.copyTree('.staging/import/images', 'images');
    await importPack(payload, target);
    await DATA.save();
    UI.toast('导入完成');
    location.hash = target ? '#/guide/' + target : '#/guide';
    App.refresh();
  }

  async function cleanup() {
    await STORE.remove('.staging/import');
    await STORE.remove('.staging/export');
  }

  window.TRANSFER = {
    exportArticle: exportArticle,
    exportLeaderSet: exportLeaderSet,
    exportBackup: exportBackup,
    exportPack: exportPack,
    exportPackSelection: exportPackSelection,
    importAny: importAny,
    cleanup: cleanup
  };
})();
