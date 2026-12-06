(function () {
  'use strict';

  const SCHEMA = 3;
  const INDEX_PATH = 'index.json';
  const SETTINGS_PATH = 'settings.json';
  const BACKUP_DIR = 'backup';

  const TAG_NAME_MAX = 10;
  const TAGS_PER_ARTICLE = 5;
  const DEFAULT_TAG_COLOR = '#7a6bd6';
  const BUILTIN_SET_ID = 'ls_builtin';
  const PACK_ID = 'ls_pack';
  const PACK_MANIFEST = 'seed/packs/leaders/manifest.json';
  const DEFAULT_SET_NAME = '首领立绘';

  function isBuiltinSet(set) {
    return !!(set && (set.builtin || set.id === BUILTIN_SET_ID || set.id === PACK_ID));
  }

  function nextSetName(existing) {
    const used = existing.map(function (s) { return s.name; });
    if (used.indexOf(DEFAULT_SET_NAME) < 0) return DEFAULT_SET_NAME;
    let n = 2;
    while (used.indexOf(DEFAULT_SET_NAME + ' ' + n) >= 0) n++;
    return DEFAULT_SET_NAME + ' ' + n;
  }

  function charWidth(ch) {
    const c = ch.codePointAt(0);
    if (c === undefined) return 1;
    const wide =
      (c >= 0x1100 && c <= 0x115f) ||
      (c >= 0x2e80 && c <= 0xa4cf) ||
      (c >= 0xac00 && c <= 0xd7a3) ||
      (c >= 0xf900 && c <= 0xfaff) ||
      (c >= 0xfe10 && c <= 0xfe19) ||
      (c >= 0xfe30 && c <= 0xfe6f) ||
      (c >= 0xff00 && c <= 0xff60) ||
      (c >= 0xffe0 && c <= 0xffe6);
    return wide ? 2 : 1;
  }

  function tagWidth(str) {
    let w = 0;
    for (const ch of String(str == null ? '' : str)) w += charWidth(ch);
    return w;
  }

  function checkTagName(name) {
    const s = String(name == null ? '' : name).trim();
    if (!s) throw new Error('标签名不能为空');
    if (tagWidth(s) > TAG_NAME_MAX) {
      throw new Error('标签名最多 10 个宽度：中文算 2，英文数字算 1');
    }
    return s;
  }

  function rid(prefix) {
    return prefix + Math.random().toString(36).slice(2, 8);
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    let s = '';
    for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }

  function defaultSettings() {
    return {
      schemaVersion: SCHEMA,
      authorId: uuid(),
      authorName: '',
      theme: 'dark',
      defaultSort: 'manual',
      guideColumns: 1,
      searchScopeDefault: 'all',
      recycle: { retainDays: 30, maxItems: 300 },
      autoBackup: { enabled: true, maxKeep: 20 },
      installAt: UI.nowIso()
    };
  }

  const DATA = {
    index: null,
    settings: null,
    bodies: new Map(),
    saving: false,
    pendingSave: false,
    lastBackupAt: 0,

    async load() {
      await STORE.init();

      const rawSettings = await STORE.readText(SETTINGS_PATH);
      if (rawSettings) {
        try {
          DATA.settings = JSON.parse(rawSettings);
        } catch (e) {
          DATA.settings = null;
        }
      }
      if (!DATA.settings) {
        DATA.settings = defaultSettings();
        await STORE.writeText(SETTINGS_PATH, JSON.stringify(DATA.settings, null, 2));
      }
      DATA.settings = Object.assign(defaultSettings(), DATA.settings);
      DATA.settings.recycle = Object.assign({ retainDays: 30, maxItems: 300 }, DATA.settings.recycle);
      DATA.settings.autoBackup = Object.assign({ enabled: true, maxKeep: 20 }, DATA.settings.autoBackup);
      const gc = Number(DATA.settings.guideColumns);
      DATA.settings.guideColumns = (gc === 2 || gc === 3) ? gc : 1;

      if (DATA.settings.authorName === '我') {
        DATA.settings.authorName = '';
        await STORE.writeText(SETTINGS_PATH, JSON.stringify(DATA.settings, null, 2));
      }

      const rawIndex = await STORE.readText(INDEX_PATH);
      if (rawIndex) {
        try {
          DATA.index = JSON.parse(rawIndex);
        } catch (e) {
          DATA.index = null;
        }
      }
      if (!DATA.index) {
        DATA.index = emptyIndex();
      }
      DATA.normalize();

      if (DATA.settings.tagColorAll !== true) {
        DATA.index.tags.forEach(function (t) {
          t.color = DEFAULT_TAG_COLOR;
        });
        DATA.settings.tagColorAll = true;
        await DATA.save();
      }

      DATA.index.meta = DATA.index.meta || {};
      if (DATA.index.meta.builtinSetPurged !== true) {
        DATA.index.meta.builtinSetPurged = true;
        await STORE.remove('images/leaders/' + BUILTIN_SET_ID);
        await DATA.save();
      }
      return DATA.index;
    },

    async loadPack() {
      if (DATA.pack) return DATA.pack;
      const raw = await STORE.readPackText(PACK_MANIFEST);
      if (!raw) return null;
      try {
        DATA.pack = JSON.parse(raw);
      } catch (e) {
        DATA.pack = null;
      }
      return DATA.pack;
    },

    packSet() {
      const p = DATA.pack;
      if (!p) return null;
      return {
        id: PACK_ID,
        name: p.name || DEFAULT_SET_NAME,
        builtin: true,
        readOnly: true,
        version: p.version || '',
        updatedAt: p.version || '',
        createdAt: p.createdAt || '',
        leaders: p.leaders || []
      };
    },

    packVersion() {
      const p = DATA.pack;
      if (!p) return '';
      return p.version || '';
    },

    normalize() {
      const ix = DATA.index;
      ix.schemaVersion = ix.schemaVersion || SCHEMA;
      ix.folders = ix.folders || [];
      ix.articles = ix.articles || [];
      ix.tags = ix.tags || [];
      ix.templates = ix.templates || [];
      ix.leaderSets = (ix.leaderSets || []).filter(function (s) {
        return !isBuiltinSet(s);
      });
      ix.recycle = ix.recycle || [];
      ix.filters = ix.filters || { groups: [] };
      ix.maxSets = ix.maxSets || 3;
      ix.leaderSets.forEach(function (s) {
        s.updatedAt = s.updatedAt || s.createdAt || '';
      });
      const hasActive = ix.leaderSets.some(function (s) {
        return s.id === ix.activeSet;
      });
      if (!hasActive) ix.activeSet = ix.leaderSets.length ? ix.leaderSets[0].id : '';
      ix.articles.forEach(function (a) {
        a.tagIds = a.tagIds || [];
      });
    },

    async save(opts) {
      if (DATA.saving) {
        DATA.pendingSave = true;
        return;
      }
      DATA.saving = true;
      try {
        DATA.index.meta = DATA.index.meta || {};
        DATA.index.meta.updatedAt = UI.nowIso();
        await STORE.writeText(INDEX_PATH, JSON.stringify(DATA.index));
        await STORE.writeText(SETTINGS_PATH, JSON.stringify(DATA.settings, null, 2));
        await DATA.maybeBackup();
      } finally {
        DATA.saving = false;
        if (DATA.pendingSave) {
          DATA.pendingSave = false;
          await DATA.save(opts);
        }
      }
    },

    async maybeBackup() {
      const cfg = DATA.settings.autoBackup;
      if (!cfg || !cfg.enabled) return;
      const now = Date.now();
      if (now - DATA.lastBackupAt < 10 * 60 * 1000) return;
      DATA.lastBackupAt = now;
      const name = BACKUP_DIR + '/index-' + now + '.json';
      await STORE.writeText(name, JSON.stringify(DATA.index));
      const files = await STORE.list(BACKUP_DIR);
      const list = files
        .filter(function (f) {
          return !f.dir && /^index-\d+\.json$/.test(f.name);
        })
        .sort(function (a, b) {
          return a.name < b.name ? -1 : 1;
        });
      const maxKeep = cfg.maxKeep || 20;
      while (list.length > maxKeep) {
        const old = list.shift();
        await STORE.remove(BACKUP_DIR + '/' + old.name);
      }
    },

    bodyPath(articleId) {
      return 'articles/' + articleId + '.html';
    },

    async readBody(articleId) {
      if (DATA.bodies.has(articleId)) return DATA.bodies.get(articleId);
      const text = await STORE.readText(DATA.bodyPath(articleId));
      DATA.bodies.set(articleId, text);
      return text;
    },

    async writeBody(articleId, html) {
      DATA.bodies.set(articleId, html);
      return STORE.writeText(DATA.bodyPath(articleId), html);
    },

    async removeBody(articleId) {
      DATA.bodies.delete(articleId);
      return STORE.remove(DATA.bodyPath(articleId));
    },

    folder(id) {
      return DATA.index.folders.find(function (f) {
        return f.id === id;
      }) || null;
    },

    childrenOf(parentId) {
      return DATA.index.folders
        .filter(function (f) {
          return (f.parentId || null) === (parentId || null);
        })
        .sort(function (a, b) {
          return a.order - b.order;
        });
    },

    articlesOf(folderId) {
      return DATA.index.articles
        .filter(function (a) {
          return a.folderId === folderId;
        })
        .sort(function (a, b) {
          return a.order - b.order;
        });
    },

    pathOf(folderId) {
      const out = [];
      let cur = DATA.folder(folderId);
      let guard = 0;
      while (cur && guard++ < 20) {
        out.unshift(cur);
        cur = cur.parentId ? DATA.folder(cur.parentId) : null;
      }
      return out;
    },

    pathLabel(folderId) {
      return DATA.pathOf(folderId)
        .map(function (f) {
          return f.name;
        })
        .join(' / ');
    },

    depthOf(folderId) {
      return DATA.pathOf(folderId).length;
    },

    descendants(folderId) {
      const out = [];
      const walk = function (pid) {
        DATA.index.folders.forEach(function (f) {
          if ((f.parentId || null) === pid) {
            out.push(f.id);
            walk(f.id);
          }
        });
      };
      walk(folderId);
      return out;
    },

    countArticles(folderId, deep) {
      const ids = [folderId].concat(deep ? DATA.descendants(folderId) : []);
      return DATA.index.articles.filter(function (a) {
        return ids.indexOf(a.folderId) >= 0;
      }).length;
    },

    siblingNameTaken(parentId, name, exceptId) {
      return DATA.childrenOf(parentId).some(function (f) {
        return f.id !== exceptId && f.name === name;
      });
    },

    async addFolder(parentId, name) {
      if (DATA.siblingNameTaken(parentId, name)) {
        throw new Error('同一层里已有同名文件夹');
      }
      const siblings = DATA.childrenOf(parentId);
      const folder = {
        id: rid('f_'),
        name: name,
        parentId: parentId || null,
        order: siblings.length,
        builtin: false,
        createdAt: UI.nowIso()
      };
      DATA.index.folders.push(folder);
      await DATA.save();
      return folder;
    },

    async renameFolder(id, name) {
      const f = DATA.folder(id);
      if (!f) return;
      if (DATA.siblingNameTaken(f.parentId, name, id)) {
        throw new Error('同一层里已有同名文件夹');
      }
      f.name = name;
      await DATA.save();
    },

    canMoveFolder(id, targetParentId) {
      if (id === targetParentId) return false;
      if (!targetParentId) return true;
      return DATA.descendants(id).indexOf(targetParentId) < 0;
    },

    async moveFolder(id, targetParentId) {
      const f = DATA.folder(id);
      if (!f) return;
      if (!DATA.canMoveFolder(id, targetParentId)) {
        throw new Error('不能移动到自己的子文件夹里');
      }
      if (DATA.siblingNameTaken(targetParentId, f.name, id)) {
        throw new Error('目标位置已有同名文件夹');
      }
      if (DATA.depthOf(targetParentId) + 1 + depthBelow(id) > 3) {
        throw new Error('最多支持 3 层文件夹');
      }
      f.parentId = targetParentId || null;
      f.order = DATA.childrenOf(targetParentId).length;
      await DATA.save();
    },

    async deleteFolder(id) {
      const ids = [id].concat(DATA.descendants(id));
      const articles = DATA.index.articles.filter(function (a) {
        return ids.indexOf(a.folderId) >= 0;
      });
      const bodies = {};
      for (const a of articles) {
        bodies[a.id] = await DATA.readBody(a.id);
      }
      DATA.index.recycle.push({
        id: rid('r_'),
        kind: 'folder',
        name: DATA.folder(id) ? DATA.folder(id).name : '文件夹',
        at: UI.nowIso(),
        folders: DATA.index.folders.filter(function (f) {
          return ids.indexOf(f.id) >= 0;
        }),
        articles: articles.map(function (a) {
          return { meta: a, body: bodies[a.id] || '' };
        })
      });
      DATA.index.folders = DATA.index.folders.filter(function (f) {
        return ids.indexOf(f.id) < 0;
      });
      DATA.index.articles = DATA.index.articles.filter(function (a) {
        return ids.indexOf(a.folderId) < 0;
      });
      articles.forEach(function (a) {
        DATA.bodies.delete(a.id);
      });
      await DATA.save();
    },

    article(id) {
      return DATA.index.articles.find(function (a) {
        return a.id === id;
      }) || null;
    },

    async addArticle(folderId, patch) {
      const siblings = DATA.articlesOf(folderId);
      const article = Object.assign(
        {
          id: rid('a_'),
          title: '未命名',
          folderId: folderId,
          tagIds: [],
          summary: '',
          authorId: DATA.settings.authorId,
          authorName: DATA.settings.authorName,
          order: siblings.length,
          createdAt: UI.nowIso(),
          updatedAt: UI.nowIso(),
          builtin: false
        },
        patch || {}
      );
      DATA.index.articles.push(article);
      await DATA.writeBody(article.id, '');
      await DATA.save();
      return article;
    },

    async updateArticle(id, patch) {
      const a = DATA.article(id);
      if (!a) return;
      Object.assign(a, patch);
      a.updatedAt = UI.nowIso();
      if (patch.authorName === undefined) a.authorName = DATA.settings.authorName;
      if (patch.authorId === undefined) a.authorId = DATA.settings.authorId;
      await DATA.save();
    },

    async deleteArticle(id) {
      const a = DATA.article(id);
      if (!a) return;
      const body = await DATA.readBody(id);
      DATA.index.recycle.push({
        id: rid('r_'),
        kind: 'article',
        name: a.title,
        at: UI.nowIso(),
        folders: [],
        articles: [{ meta: a, body: body }]
      });
      DATA.index.articles = DATA.index.articles.filter(function (x) {
        return x.id !== id;
      });
      DATA.bodies.delete(id);
      await DATA.removeBody(id);
      await DATA.save();
    },

    async moveArticle(id, folderId) {
      const a = DATA.article(id);
      if (!a) return;
      a.folderId = folderId;
      a.order = DATA.articlesOf(folderId).length;
      await DATA.save();
    },

    async reorder(kind, parentId, orderedIds) {
      orderedIds.forEach(function (id, i) {
        const item = kind === 'folder' ? DATA.folder(id) : DATA.article(id);
        if (item) item.order = i;
      });
      await DATA.save();
    },

    async sortBy(kind, parentId, by, desc) {
      const items = kind === 'folder' ? DATA.childrenOf(parentId) : DATA.articlesOf(parentId);
      items.sort(function (a, b) {
        let r;
        if (by === 'name') r = a.name ? a.name.localeCompare(b.name, 'zh') : a.title.localeCompare(b.title, 'zh');
        else r = String(a.updatedAt || a.createdAt || '').localeCompare(String(b.updatedAt || b.createdAt || ''));
        return desc ? -r : r;
      });
      items.forEach(function (it, i) {
        it.order = i;
      });
      await DATA.save();
    },

    tag(id) {
      return DATA.index.tags.find(function (t) {
        return t.id === id;
      }) || null;
    },

    tagsOf(article) {
      return (article.tagIds || [])
        .map(function (id) {
          return DATA.tag(id);
        })
        .filter(Boolean);
    },

    tagUsage(tagId) {
      return DATA.index.articles.filter(function (a) {
        return (a.tagIds || []).indexOf(tagId) >= 0;
      }).length;
    },

    async addTag(name, color) {
      const clean = checkTagName(name);
      const exist = DATA.index.tags.find(function (t) {
        return t.name === clean;
      });
      if (exist) return exist;
      const tag = {
        id: rid('t_'),
        name: clean,
        color: color || '#7a6bd6',
        source: 'user',
        createdAt: UI.nowIso()
      };
      DATA.index.tags.push(tag);
      await DATA.save();
      return tag;
    },

    async renameTag(id, name) {
      const t = DATA.tag(id);
      if (!t) return;
      const clean = checkTagName(name);
      const dup = DATA.index.tags.find(function (x) {
        return x.id !== id && x.name === clean;
      });
      if (dup) throw new Error('已经有同名标签了');
      t.name = clean;
      await DATA.save();
    },

    async updateTagColor(id, color) {
      const t = DATA.tag(id);
      if (!t) return false;
      const val = String(color || '').trim().toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(val)) return false;
      t.color = val;
      await DATA.save();
      return true;
    },

    async mergeTag(fromId, toId) {
      DATA.index.articles.forEach(function (a) {
        if ((a.tagIds || []).indexOf(fromId) >= 0) {
          a.tagIds = a.tagIds.filter(function (x) {
            return x !== fromId;
          });
          if (a.tagIds.indexOf(toId) < 0) a.tagIds.push(toId);
        }
      });
      DATA.index.tags = DATA.index.tags.filter(function (t) {
        return t.id !== fromId;
      });
      await DATA.save();
    },

    async deleteTag(id) {
      DATA.index.articles.forEach(function (a) {
        a.tagIds = (a.tagIds || []).filter(function (x) {
          return x !== id;
        });
      });
      DATA.index.tags = DATA.index.tags.filter(function (t) {
        return t.id !== id;
      });
      await DATA.save();
    },

    activeSet() {
      return DATA.index.leaderSets.find(function (s) {
        return s.id === DATA.index.activeSet;
      }) || DATA.index.leaderSets[0] || null;
    },

    setById(id) {
      return DATA.index.leaderSets.find(function (s) {
        return s.id === id;
      }) || null;
    },

    async ensureDefaultSet() {
      const ix = DATA.index;
      if (ix.leaderSets.length) {
        if (!DATA.activeSet()) ix.activeSet = ix.leaderSets[0].id;
        return DATA.activeSet();
      }
      if (DATA._ensuring) return DATA._ensuring;
      DATA._ensuring = (async function () {
        if (window.UI) UI.toast('正在复制首领立绘…');
        const first = await DATA.copyPackToNew(nextSetName([]));
        DATA._ensuring = null;
        return first || DATA.activeSet();
      })();
      try {
        return await DATA._ensuring;
      } finally {
        DATA._ensuring = null;
      }
    },

    async copyPackToNew(name) {
      const ix = DATA.index;
      const max = ix.maxSets || 3;
      if (ix.leaderSets.length >= max) return null;
      await DATA.loadPack();
      const src = DATA.packSet();
      if (!src) return null;
      const destId = 'ls_' + Math.random().toString(36).slice(2, 7);
      const leaders = [];
      for (const l of src.leaders) {
        const nid = 'l_' + Math.random().toString(36).slice(2, 8);
        const rec = {
          id: nid,
          name: l.name,
          hair: l.hair,
          features: (l.features || []).slice(),
          images: [],
          cover: 0
        };
        for (const p of (l.images || [])) {
          const ext = (String(p).split('.').pop() || 'jpg').toLowerCase();
          const np = 'images/leaders/' + destId + '/' + nid + '.' + ext;
          const b64 = await STORE.packBase64(p);
          if (b64) {
            await STORE.writeBase64(np, b64);
            rec.images.push(np);
          }
        }
        leaders.push(rec);
      }
      const made = {
        id: destId,
        name: name || nextSetName(ix.leaderSets),
        builtin: false,
        createdAt: UI.nowIso(),
        updatedAt: UI.nowIso(),
        leaders: leaders
      };
      ix.leaderSets.push(made);
      ix.activeSet = destId;
      await DATA.save();
      return made;
    },

    touchSet(set) {
      if (!set) return;
      set.updatedAt = UI.nowIso();
    },

    async copyLeaderSet(fromId, toId) {
      const ix = DATA.index;
      let src = ix.leaderSets.find(function (s) { return s.id === fromId; });
      let fromPack = false;
      if (!src && fromId === PACK_ID) {
        await DATA.loadPack();
        src = DATA.packSet();
        fromPack = true;
      }
      if (!src) return null;
      let dest = null;
      if (toId) {
        dest = ix.leaderSets.find(function (s) { return s.id === toId; });
        if (!dest) return null;
        if (isBuiltinSet(dest)) return null;
      }
      const destId = dest ? dest.id : 'ls_' + Math.random().toString(36).slice(2, 7);
      const leaders = [];
      for (let i = 0; i < src.leaders.length; i++) {
        const l = src.leaders[i];
        const nid = 'l_' + Math.random().toString(36).slice(2, 8);
        const rec = {
          id: nid,
          name: l.name,
          hair: l.hair,
          features: (l.features || []).slice(),
          images: [],
          cover: 0
        };
        const paths = l.images || [];
        for (let j = 0; j < paths.length; j++) {
          const p = paths[j];
          const ext = (p.split('.').pop() || 'jpg').toLowerCase();
          const np = 'images/leaders/' + destId + '/' + nid + '.' + ext;
          try {
            const b64 = fromPack ? await STORE.packBase64(p) : STORE.readBase64(p);
            if (b64) {
              await STORE.writeBase64(np, b64);
              rec.images.push(np);
            }
          } catch (e) {  }
        }
        leaders.push(rec);
      }
      if (dest) {
        const old = dest.leaders || [];
        dest.leaders = leaders;
        dest.updatedAt = UI.nowIso();
        await DATA.save();
        for (let i = 0; i < old.length; i++) {
          for (const p of (old[i].images || [])) {
            try { await STORE.remove(p); } catch (e) {  }
          }
        }
      } else {
        const made = {
          id: destId,
          name: nextSetName(ix.leaderSets),
          builtin: false,
          createdAt: UI.nowIso(),
          updatedAt: UI.nowIso(),
          leaders: leaders
        };
        ix.leaderSets.push(made);
        ix.activeSet = destId;
        await DATA.save();
      }
      return destId;
    },

    async setActiveSet(id) {
      DATA.index.activeSet = id;
      await DATA.save();
    },

    async createLeaderSet(name) {
      const ix = DATA.index;
      const max = ix.maxSets || 3;
      if (ix.leaderSets.length >= max) return null;
      const id = 'ls_' + Math.random().toString(36).slice(2, 7);
      ix.leaderSets.push({
        id: id, name: name, builtin: false,
        createdAt: UI.nowIso(), updatedAt: UI.nowIso(), leaders: []
      });
      ix.activeSet = id;
      await DATA.save();
      return ix.leaderSets[ix.leaderSets.length - 1];
    },

    async deleteLeaderSet(id) {
      const ix = DATA.index;
      const idx = ix.leaderSets.findIndex(function (s) { return s.id === id; });
      if (idx < 0) return false;
      const set = ix.leaderSets[idx];
      if (isBuiltinSet(set)) return false;
      ix.leaderSets.splice(idx, 1);
      if (ix.activeSet === id) {
        ix.activeSet = ix.leaderSets.length ? ix.leaderSets[0].id : '';
      }
      await DATA.save();
      for (let i = 0; i < set.leaders.length; i++) {
        const paths = set.leaders[i].images || [];
        for (let j = 0; j < paths.length; j++) {
          try { await STORE.remove(paths[j]); } catch (e) {  }
        }
      }
      return true;
    },

    matchLeaders(selection) {
      const set = DATA.activeSet();
      if (!set) return [];
      const groups = DATA.index.filters.groups || [];
      const anyPicked = groups.some(function (g) { return (selection[g.key] || []).length > 0; });
      if (!anyPicked) return [];
      return set.leaders.filter(function (l) {
        return groups.every(function (g) {
          const picked = selection[g.key] || [];
          if (!picked.length) return true;
          const value = l[g.key];
          const values = Array.isArray(value) ? value : value ? [value] : [];

          if (g.match === 'exact' || g.key === 'features') {
            if (values.length !== picked.length) return false;
            return picked.every(function (p) { return values.indexOf(p) >= 0; });
          }
          return picked.every(function (p) {
            return values.indexOf(p) >= 0;
          });
        });
      });
    },

    async setLeaderImageCover(leaderId, index) {
      const set = DATA.activeSet();
      const l = set && set.leaders.find(function (x) {
        return x.id === leaderId;
      });
      if (!l) return;
      l.cover = index;
      DATA.touchSet(set);
      await DATA.save();
    },

    async updateLeader(leaderId, patch) {
      const set = DATA.activeSet();
      const l = set && set.leaders.find(function (x) {
        return x.id === leaderId;
      });
      if (!l) return;
      Object.assign(l, patch);
      DATA.touchSet(set);
      await DATA.save();
    },

    async deleteLeader(leaderId) {
      const set = DATA.activeSet();
      if (!set) return null;
      const i = set.leaders.findIndex(function (x) {
        return x.id === leaderId;
      });
      if (i < 0) return null;
      if (isBuiltinSet(set) && !set.leaders[i].custom) return null;
      const gone = set.leaders.splice(i, 1)[0];
      DATA.touchSet(set);
      await DATA.save();
      for (const p of (gone.images || [])) {
        try { await STORE.remove(p); } catch (e) {  }
      }
      return gone;
    },

    async addLeaderInCombo(sel, name, imagePath, cfg) {
      const set = DATA.activeSet();
      if (!set) return null;
      const groups = DATA.index.filters.groups || [];
      const hairG = groups.filter(function (g) { return g.key === 'hair'; })[0];
      const featG = groups.filter(function (g) { return g.key === 'features'; })[0];
      const conf = cfg || {};
      const hair = conf.hair || (hairG ? (sel[hairG.key] || [])[0] : '');
      const feats = (conf.features || (featG ? (sel[featG.key] || []).slice() : [])).slice();
      const rec = {
        id: 'l_' + Math.random().toString(36).slice(2, 8),
        name: name,
        hair: hair,
        features: feats,
        images: imagePath ? [imagePath] : [],
        cover: 0,
        custom: true
      };
      set.leaders.push(rec);
      DATA.touchSet(set);
      await DATA.save();
      return rec;
    }
  };

  DATA.recycleList = function () {
    return DATA.index.recycle.slice().sort(function (a, b) {
      return String(b.at).localeCompare(String(a.at));
    });
  };

  DATA.recycleUsage = function () {
    let n = 0;
    DATA.index.recycle.forEach(function (r) {
      n += (r.articles || []).length;
    });
    return { entries: DATA.index.recycle.length, articles: n };
  };

  DATA.restoreRecycle = async function (rid0) {
    const e = DATA.index.recycle.filter(function (r) {
      return r.id === rid0;
    })[0];
    if (!e) return;
    e.folders.forEach(function (f) {
      if (DATA.folder(f.id)) return;
      if (f.parentId && !DATA.folder(f.parentId)) f.parentId = null;
      DATA.index.folders.push(f);
    });
    for (const item of e.articles) {
      if (DATA.article(item.meta.id)) continue;
      if (item.meta.folderId && !DATA.folder(item.meta.folderId)) item.meta.folderId = null;
      DATA.index.articles.push(item.meta);
      await STORE.writeText('articles/' + item.meta.id + '.html', item.body || '');
    }
    DATA.index.recycle = DATA.index.recycle.filter(function (r) {
      return r.id !== rid0;
    });
    await DATA.save();
  };

  DATA.purgeRecycle = async function (rid0) {
    DATA.index.recycle = DATA.index.recycle.filter(function (r) {
      return r.id !== rid0;
    });
    await DATA.save();
  };

  DATA.emptyRecycle = async function () {
    DATA.index.recycle = [];
    await DATA.save();
  };

  DATA.sweepRecycle = async function () {
    const cfg = DATA.settings.recycle || { retainDays: 30, maxItems: 300 };
    const limitMs = (cfg.retainDays || 30) * 24 * 3600 * 1000;
    const now = Date.now();
    let list = DATA.recycleList();
    list = list.filter(function (r) {
      if (!cfg.retainDays) return true;
      return now - new Date(r.at).getTime() < limitMs;
    });
    const max = cfg.maxItems || 300;
    if (max && list.length > max) list = list.slice(0, max);
    const keep = {};
    list.forEach(function (r) { keep[r.id] = true; });
    const before = DATA.index.recycle.length;
    DATA.index.recycle = DATA.index.recycle.filter(function (r) {
      return keep[r.id];
    });
    if (DATA.index.recycle.length !== before) await DATA.save();
    return before - DATA.index.recycle.length;
  };

  function depthBelow(folderId) {    let max = 0;
    DATA.descendants(folderId).forEach(function (id) {
      const d = DATA.depthOf(id) - DATA.depthOf(folderId);
      if (d > max) max = d;
    });
    return max;
  }

  function emptyIndex() {
    return {
      schemaVersion: SCHEMA,
      contentVersion: 1,
      appliedContentVersion: 1,
      meta: { createdAt: UI.nowIso(), updatedAt: UI.nowIso() },
      folders: [],
      articles: [],
      tags: [],
      templates: [],
      filters: { groups: [] },
      leaderSets: [],
      activeSet: '',
      maxSets: 3,
      recycle: []
    };
  }

  const MAX_TEMPLATES = 5;

  function newTemplateId() {
    return 'tpl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  DATA.templates = function () {
    return DATA.index.templates || [];
  };

  DATA.template = function (id) {
    const list = DATA.index.templates || [];
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].id === id) return list[i];
    }
    return null;
  };

  DATA.addTemplate = async function (name, body) {
    DATA.index.templates = DATA.index.templates || [];
    if (DATA.index.templates.length >= MAX_TEMPLATES) {
      return { ok: false, error: '最多只能存 ' + MAX_TEMPLATES + ' 个模板，先删一个' };
    }
    const tpl = {
      id: newTemplateId(),
      name: (name || '').trim() || '模板 ' + (DATA.index.templates.length + 1),
      body: body || '',
      createdAt: UI.nowIso()
    };
    DATA.index.templates.push(tpl);
    await DATA.save();
    return { ok: true, template: tpl };
  };

  DATA.renameTemplate = async function (id, name) {
    const tpl = DATA.template(id);
    const nm = (name || '').trim();
    if (!tpl || !nm) return false;
    tpl.name = nm;
    await DATA.save();
    return true;
  };

  DATA.deleteTemplate = async function (id) {
    const before = (DATA.index.templates || []).length;
    DATA.index.templates = (DATA.index.templates || []).filter(function (t) {
      return t.id !== id;
    });
    if (DATA.index.templates.length !== before) await DATA.save();
    return true;
  };

  DATA.MAX_TEMPLATES = MAX_TEMPLATES;

  const IMG_REF = /images\/articles\/[A-Za-z0-9._-]+/g;

  function collectImageRefs(html, into) {
    const text = String(html || '');
    let m;
    IMG_REF.lastIndex = 0;
    while ((m = IMG_REF.exec(text)) !== null) into[m[0]] = true;
  }

  DATA.scanJunk = async function () {
    if (!STORE.isBridge) return null;

    const used = {};
    for (const a of DATA.index.articles) {
      collectImageRefs(await DATA.readBody(a.id), used);
    }
    (DATA.index.recycle || []).forEach(function (r) {
      (r.articles || []).forEach(function (x) { collectImageRefs(x.body, used); });
    });
    DATA.templates().forEach(function (t) { collectImageRefs(t.body, used); });

    const imgFiles = await STORE.list('images/articles');
    const junkImages = (imgFiles || []).filter(function (f) {
      return f && !f.dir && !used['images/articles/' + f.name];
    });

    const ids = {};
    DATA.index.articles.forEach(function (a) { ids[a.id] = true; });
    const bodyFiles = await STORE.list('articles');
    const junkBodies = (bodyFiles || []).filter(function (f) {
      if (!f || f.dir) return false;
      return !ids[f.name.replace(/\.html$/, '')];
    });

    let bytes = 0;
    junkImages.concat(junkBodies).forEach(function (f) { bytes += Number(f.size || 0); });
    return { images: junkImages, bodies: junkBodies, bytes: bytes };
  };

  DATA.cleanJunk = async function (junk) {
    let n = 0;
    if (!junk) return 0;
    for (const f of junk.images) {
      try { await STORE.remove('images/articles/' + f.name); n += 1; } catch (e) {  }
    }
    for (const f of junk.bodies) {
      try { await STORE.remove('articles/' + f.name); n += 1; } catch (e) {  }
    }
    return n;
  };

  window.DATA = DATA;
  DATA.tagWidth = tagWidth;
  DATA.checkTagName = checkTagName;
  DATA.TAG_NAME_MAX = TAG_NAME_MAX;
  DATA.TAGS_PER_ARTICLE = TAGS_PER_ARTICLE;
})();
