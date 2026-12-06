(function () {
  'use strict';

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function h(tag, props, children) {
    const node = document.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === 'html') node.innerHTML = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'dataset') Object.assign(node.dataset, v);
        else node.setAttribute(k, v);
      }
    }
    append(node, children);
    return node;
  }

  function append(node, children) {
    if (children === null || children === undefined) return;
    if (Array.isArray(children)) {
      children.forEach(function (c) {
        append(node, c);
      });
    } else if (children instanceof Node) {
      node.appendChild(children);
    } else {
      node.appendChild(document.createTextNode(String(children)));
    }
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }

  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const days = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
    const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (days === 0) return '今天 ' + hm;
    if (days === 1) return '昨天 ' + hm;
    if (days < 7 && days > 1) return days + ' 天前';
    if (d.getFullYear() === now.getFullYear()) return (d.getMonth() + 1) + '月' + d.getDate() + '日';
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  function nowIso() {
    const d = new Date();
    const off = -d.getTimezoneOffset();
    const sign = off >= 0 ? '+' : '-';
    const abs = Math.abs(off);
    return (
      d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) +
      sign + pad(Math.floor(abs / 60)) + ':' + pad(abs % 60)
    );
  }

  let modalStack = [];

  function modal(opts) {
    const root = $('#modal-root');
    const overlay = h('div', { class: 'overlay' });
    const box = h('div', { class: 'sheet' + (opts.wide ? ' wide' : '') });
    let closed = false;

    if (opts.title) {
      box.appendChild(h('div', { class: 'sheet-title' }, opts.title));
    }
    if (opts.body) {
      if (opts.body instanceof Node) box.appendChild(opts.body);
      else box.appendChild(h('div', { class: 'sheet-body', html: opts.body }));
    }
    if (opts.buttons && opts.buttons.length) {
      const row = h('div', { class: 'sheet-actions' });
      opts.buttons.forEach(function (b) {
        row.appendChild(
          h('button', {
            class: 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''),
            onclick: function () {
              if (b.onClick) b.onClick(close, box);
              if (b.close !== false) close();
            }
          }, b.label)
        );
      });
      box.appendChild(row);
    }

    overlay.appendChild(box);
    root.appendChild(overlay);
    requestAnimationFrame(function () {
      overlay.classList.add('show');
    });

    function onBackdrop(e) {
      if (e.target === overlay) close();
    }
    overlay.addEventListener('click', onBackdrop);

    function close() {
      if (closed) return;
      closed = true;
      overlay.classList.remove('show');
      overlay.removeEventListener('click', onBackdrop);
      modalStack = modalStack.filter(function (c) {
        return c !== close;
      });
      setTimeout(function () {
        overlay.remove();
      }, 180);
      if (opts.onClose) {
        try { opts.onClose(); } catch (e) {  }
      }
    }

    modalStack.push(close);
    return { el: box, close: close };
  }

  function closeTopModal() {
    const top = modalStack[modalStack.length - 1];
    if (top) {
      top();
      return true;
    }
    return false;
  }

  function confirm(title, message, okLabel, danger) {
    return new Promise(function (resolve) {
      const m = modal({
        title: title,
        body: h('p', { class: 'muted', text: message || '' }),
        buttons: [
          { label: '取消', onClick: function () { resolve(false); } },
          { label: okLabel || '确定', primary: !danger, danger: danger, onClick: function () { resolve(true); } }
        ]
      });
      m.el.addEventListener('click', function (e) {
        if (e.target.classList.contains('overlay')) resolve(false);
      });
    });
  }

  function prompt(title, value, placeholder) {
    return new Promise(function (resolve) {
      const input = h('input', {
        class: 'input',
        value: value || '',
        placeholder: placeholder || ''
      });
      modal({
        title: title,
        body: input,
        buttons: [
          { label: '取消', onClick: function () { resolve(null); } },
          {
            label: '确定', primary: true, onClick: function () {
              resolve(input.value.trim());
            }
          }
        ]
      });
      setTimeout(function () {
        input.focus();
        input.select();
      }, 60);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          resolve(input.value.trim());
          closeTopModal();
        }
      });
    });
  }

  function menu(title, items) {
    return new Promise(function (resolve) {
      const body = h('div', { class: 'menu' });
      items.forEach(function (it) {
        if (!it) return;
        body.appendChild(
          h('button', {
            class: 'menu-item' + (it.danger ? ' danger' : ''),
            onclick: function () {
              closeTopModal();
              resolve(it.key);
            }
          }, [
            h('span', { class: 'menu-label', text: it.label }),
            it.hint ? h('span', { class: 'menu-hint', text: it.hint }) : null
          ])
        );
      });
      modal({ title: title, body: body });
      body.parentElement.parentElement.addEventListener('click', function (e) {
        if (e.target.classList.contains('overlay')) resolve(null);
      });
    });
  }

  function toast(msg) {
    const node = h('div', { class: 'toast', text: msg });
    document.body.appendChild(node);
    requestAnimationFrame(function () {
      node.classList.add('show');
    });
    setTimeout(function () {
      node.classList.remove('show');
      setTimeout(function () {
        node.remove();
      }, 220);
    }, 2000);
  }

  const ICONS = {
    back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    add: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
    morev: '<circle cx="12" cy="5" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="19" r="1.7" fill="currentColor"/>',
    folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    doc: '<path d="M6 3h8l4 4v14H6z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M14 3v4h4" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    search: '<circle cx="11" cy="11" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    user: '<circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    gear: '<circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M18.8 5.2l-2.1 2.1M7.3 16.7l-2.1 2.1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    edit: '<path d="M4 20h4l10-10-4-4L4 16v4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    share: '<path d="M12 3v12M7 8l5-5 5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 14v6h14v-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="10" r="1.6" fill="currentColor"/><path d="M4 18l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    close: '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    sort: '<path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    download: '<path d="M12 3v12M7 11l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 17v3h16v-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    swap: '<path d="M4 8h13l-3-3M20 16H7l3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    home: '<path d="M4 11.5L12 4l8 7.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.5 10.5V20h11v-9.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'
  };

  function icon(name, size) {
    return '<svg class="ico" viewBox="0 0 24 24" width="' + (size || 20) + '" height="' + (size || 20) + '">' +
      (ICONS[name] || '') + '</svg>';
  }

  const COLOR_PRESETS = [
    '#c8102e', '#e06c2a', '#d9a441', '#4caf7d',
    '#4e9bd4', '#7a6bd6', '#c05fb0', '#8a8f98',
    '#b3453b', '#2f7d8a', '#6a8f3c', '#a8702e'
  ];

  function pickColor(current) {
    return new Promise(function (resolve) {
      let value = String(current || '').trim().toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(value)) value = COLOR_PRESETS[7];
      let done = false;

      const swatches = h('div', { class: 'swatches' });
      const input = h('input', {
        class: 'input color-hex', type: 'text', maxlength: 7,
        value: value, placeholder: '#c8102e', spellcheck: 'false', autocomplete: 'off'
      });
      const native = h('input', { class: 'color-native', type: 'color', value: value });

      const mark = function () {
        Array.prototype.forEach.call(swatches.children, function (b) {
          b.classList.toggle('on', b.dataset.color === value);
        });
        if (/^#[0-9a-f]{6}$/.test(value) && native.value !== value) native.value = value;
      };

      COLOR_PRESETS.forEach(function (c) {
        swatches.appendChild(h('button', {
          class: 'swatch',
          type: 'button',
          'data-color': c,
          style: { background: c },
          onclick: function () {
            value = c;
            input.value = c;
            mark();
          }
        }));
      });

      native.addEventListener('input', function () {
        value = String(native.value || '').toLowerCase();
        input.value = value;
        mark();
      });

      input.addEventListener('input', function () {
        let v = String(input.value || '').trim().toLowerCase();
        if (v && v.charAt(0) !== '#') v = '#' + v;
        value = v;
        mark();
      });
      mark();

      modal({
        title: '标签颜色',
        body: h('div', {}, [
          swatches,
          h('div', { class: 'color-label', text: '自定义颜色' }),
          h('div', { class: 'color-row' }, [native, input])
        ]),
        onClose: function () {
          if (!done) resolve(null);
        },
        buttons: [
          { label: '取消' },
          {
            label: '确定',
            primary: true,
            close: false,
            onClick: function (close) {
              const v = String(input.value || '').trim().toLowerCase();
              if (!/^#[0-9a-f]{6}$/.test(v)) {
                toast('颜色要写成 #RRGGBB，比如 #c8102e');
                return;
              }
              done = true;
              resolve(v);
              close();
            }
          }
        ]
      });
    });
  }

  window.UI = {
    $: $,
    $$: $$,
    h: h,
    esc: esc,
    fmtDate: fmtDate,
    nowIso: nowIso,
    modal: modal,
    closeTopModal: closeTopModal,
    confirm: confirm,
    prompt: prompt,
    menu: menu,
    toast: toast,
    icon: icon,
    pickColor: pickColor,
    COLOR_PRESETS: COLOR_PRESETS
  };
})();
