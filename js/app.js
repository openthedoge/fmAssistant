(function () {
  'use strict';

  const PAGES = {
    guide: function (parts) { return window.PAGE_GUIDE.render(parts); },
    article: function (parts) { return window.PAGE_ARTICLE.render(parts); },
    leader: function (parts) { return window.PAGE_LEADER.render(parts); },
    settings: function (parts) { return window.PAGE_SETTINGS.render(parts); }
  };

  const TABS = [
    { key: 'guide', label: '攻略', icon: 'folder' },
    { key: 'leader', label: '首领', icon: 'user' },
    { key: 'settings', label: '设置', icon: 'gear' }
  ];

  const lastTabHash = { guide: '#/guide', leader: '#/leader', settings: '#/settings' };
  const TAB_KEYS = TABS.map(function (t) { return t.key; });

  const App = {

    setTitle(title, sub) {
      document.getElementById('page-title').textContent = title || '';
      const subEl = document.getElementById('page-sub');
      subEl.textContent = sub || '';
      subEl.onclick = null;
      subEl.classList.remove('sub-click');
    },

    subClick(fn) {
      const subEl = document.getElementById('page-sub');
      subEl.classList.add('sub-click');
      subEl.onclick = fn;
    },
    setActions(actions) {
      const box = document.getElementById('page-actions');
      box.innerHTML = '';
      (actions || []).forEach(function (a) {
        const btn = document.createElement('button');
        btn.className = 'icon-btn';
        btn.type = 'button';
        btn.innerHTML = UI.icon(a.icon, 20);
        if (a.label) btn.setAttribute('aria-label', a.label);
        btn.addEventListener('click', a.onClick);
        box.appendChild(btn);
      });
    },
    showBack(show, onClick) {
      const btn = document.getElementById('btn-back');
      btn.innerHTML = UI.icon('back', 22);
      btn.classList.toggle('hidden', !show);
      btn.onclick = onClick || function () {
        history.back();
      };
    },

    showHome(show, onClick) {
      const btn = document.getElementById('btn-home');
      if (!btn) return;
      btn.innerHTML = UI.icon('home', 21);
      btn.classList.toggle('hidden', !show);
      btn.onclick = onClick || null;
    },
    setActiveTab(key) {
      UI.$$('#tabbar .tab').forEach(function (tab) {
        tab.classList.toggle('active', tab.dataset.tab === key);
      });
    },
    go(hash, replace) {
      if (replace) location.replace(hash);
      else location.hash = hash;
    },
    back() {
      history.back();
    },
    refresh() {
      render();
    },

    async refreshKeep() {
      keepScroll = true;
      await render();
    }
  };

  window.App = App;

  function currentRoute() {
    const raw = (location.hash || '#/guide').replace(/^#\/?/, '');
    const parts = raw.split('/').filter(Boolean);
    return { name: parts[0] || 'guide', parts: parts.slice(1) };
  }

  let rendering = false;
  let keepScroll = false;

  async function render() {
    if (rendering) return;
    rendering = true;
    try {
      const route = currentRoute();

      if (!PAGES[route.name]) { route.name = 'guide'; route.parts = []; }
      const fn = PAGES[route.name];
      const view = document.getElementById('view');
      const keepTop = keepScroll ? view.scrollTop : 0;
      keepScroll = false;

      App.setActiveTab(route.name === 'article' ? 'guide' : route.name);

      const isRoot = ['guide', 'leader', 'settings'].indexOf(route.name) >= 0 &&
        (route.name !== 'guide' || route.parts.length === 0);
      App.showBack(!isRoot);

      App.showHome(route.name === 'guide' && route.parts.length > 0, function () {
        App.go('#/guide', true);
      });
      if (TAB_KEYS.indexOf(route.name) >= 0 && location.hash) {
        lastTabHash[route.name] = location.hash;
      }
      App.setActions([]);
      App.setTitle('', '');

      view.innerHTML = '';
      view.scrollTop = 0;
      const node = await fn(route.parts, view);
      if (node instanceof Node) view.appendChild(node);
      if (keepTop) view.scrollTop = keepTop;
    } catch (e) {
      console.error(e);
      const view = document.getElementById('view');
      view.innerHTML = '';
      view.appendChild(
        UI.h('div', { class: 'empty' }, [
          UI.h('span', { class: 'big', text: '⚠' }),
          UI.h('div', { text: '页面出错了：' + (e && e.message ? e.message : e) })
        ])
      );
    } finally {
      rendering = false;
    }
  }

  function initTabs() {
    const bar = document.getElementById('tabbar');
    bar.innerHTML = '';
    TABS.forEach(function (t) {
      const btn = document.createElement('button');
      btn.className = 'tab';
      btn.type = 'button';
      btn.dataset.tab = t.key;
      btn.innerHTML = '<span class="tab-ico">' + UI.icon(t.icon, 22) + '</span>' +
        '<span class="tab-txt">' + t.label + '</span>';
      btn.addEventListener('click', function () {
        const r = currentRoute();
        const root = '#/' + t.key;

        if (r.name === t.key) {
          if (location.hash !== root) App.go(root, true);
          else document.getElementById('view').scrollTop = 0;
          return;
        }

        App.go(lastTabHash[t.key] || root);
      });
      bar.appendChild(btn);
    });
  }

  async function boot() {
    initTabs();
    applyTheme();
    try {
      await DATA.load();
    } catch (e) {
      document.getElementById('view').innerHTML =
        '<div class="empty"><span class="big">⚠</span>数据加载失败：' + (e.message || e) + '</div>';
      return;
    }
    if (!location.hash) location.replace('#/guide');
    window.addEventListener('hashchange', render);
    try {
      await DATA.sweepRecycle();
    } catch (e) {  }
    await render();
  }

  function applyTheme() {
    document.documentElement.setAttribute(
      'data-theme',
      (window.DATA && DATA.settings && DATA.settings.theme) || 'dark'
    );
  }

  App.applyTheme = applyTheme;

  document.addEventListener('DOMContentLoaded', boot);
})();
