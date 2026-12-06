(function () {
  'use strict';

  const h = UI.h;
  const icon = UI.icon;

  function metaLine(a) {
    const bits = [];
    if (a.authorName) bits.push(a.authorName);
    else if (a.builtin) bits.push('CC');
    if (!(a.builtin && a.updatedAt === a.createdAt)) {
      const when = UI.fmtDate(a.updatedAt || a.createdAt);
      if (when) bits.push(when);
    }
    return bits.join(' · ');
  }

  function tagChips(a, onRemove) {
    const tags = DATA.tagsOf(a);
    if (!tags.length && !onRemove) return null;
    const box = h('div', { class: 'tags' });
    tags.forEach(function (t) {
      box.appendChild(h('span', {
        class: 'tag dot' + (onRemove ? ' ' : ''),
        style: { color: t.color || '#7a6bd6' },
        text: t.name
      }));
      if (onRemove) {
        const btn = h('button', {
          class: 'tag',
          text: '×',
          style: { background: 'transparent', border: '0', color: 'var(--fg-mute)', padding: '0 2px' },
          onclick: function () { onRemove(t); }
        });
        box.appendChild(btn);
      }
    });
    return box;
  }

  function resolveImages(root) {
    UI.$$('img[data-img]', root).forEach(function (img) {
      const p = img.getAttribute('data-img');
      if (!p) return;
      img.setAttribute('src', STORE.url(p));
      img.removeAttribute('data-img');
      img.onerror = function () {
        img.replaceWith(h('span', { class: 'img-missing', text: '［图片缺失］' }));
      };
    });
  }

  function stripImages(root) {
    UI.$$('img', root).forEach(function (img) {
      const src = img.getAttribute('src') || '';
      if (src.indexOf('userdata/') >= 0) {
        img.setAttribute('data-img', src.split('userdata/')[1]);
      } else if (src.indexOf('seed/') >= 0) {
        img.setAttribute('data-img', src.split('seed/')[1]);
      }
      img.removeAttribute('src');
      img.removeAttribute('onerror');
    });
  }

  async function renderView(a, bodyHtml) {
    App.setTitle(a.title, DATA.pathLabel(a.folderId) || '');
    App.setActions([
      { icon: 'edit', label: '编辑', onClick: function () { App.go('#/article/' + a.id + '/edit'); } },
      {
        icon: 'more', label: '更多',
        onClick: function () { moreMenu(a); }
      }
    ]);

    App.showBack(true, function () {
      const folder = DATA.folder(a.folderId);
      App.go(folder ? '#/guide/' + folder.id : '#/guide', true);
    });

    const box = h('div');
    const chips = tagChips(a, null);
    const head = h('div', { class: 'article-head' }, [
      h('div', { class: 'article-meta' }, [metaLine(a)]),
      chips ? h('div', { style: { marginTop: '8px' } }, [chips]) : null
    ]);
    box.appendChild(head);

    if (a.summary) {
      box.appendChild(h('div', { class: 'article-summary', text: a.summary }));
    }

    const prose = h('div', { class: 'prose', html: bodyHtml || '' });
    resolveImages(prose);
    box.appendChild(prose);

    if (!bodyHtml || !bodyHtml.trim()) {
      box.appendChild(h('div', { class: 'empty muted', text: '这篇还没有正文，点右上角编辑。' }));
    }

    return box;
  }

  async function moreMenu(a) {
    const pick = await UI.menu('文章', [
      { key: 'tag', label: '管理标签' },
      { key: 'move', label: '移动到…' },
      { key: 'share', label: '分享成网页' },
      { key: 'delete', label: '删除', danger: true }
    ]);
    if (!pick) return;
    if (pick === 'tag') editTags(a);
    else if (pick === 'move') {
      const target = await chooseFolder('移动到');
      if (target === undefined) return;
      await DATA.moveArticle(a.id, target);
      UI.toast('已移动');
      App.go('#/article/' + a.id);
    } else if (pick === 'share') {
      if (window.TRANSFER) window.TRANSFER.exportArticle(a.id);
      else UI.toast('导出还没接上');
    } else if (pick === 'delete') {
      const ok = await UI.confirm('删除文章', '「' + a.title + '」会移到回收站。', '删除', true);
      if (!ok) return;
      await DATA.deleteArticle(a.id);
      const home = DATA.folder(a.folderId);
      App.go(home ? '#/guide/' + home.id : '#/guide', true);
      UI.toast('已移入回收站');
    }
  }

  function chooseFolder(title) {
    return new Promise(function (resolve) {
      const list = h('div', { class: 'menu' });
      list.appendChild(h('button', {
        class: 'menu-item', onclick: function () { UI.closeTopModal(); resolve(null); }
      }, '根目录'));
      const walk = function (parentId, depth) {
        DATA.childrenOf(parentId).forEach(function (f) {
          list.appendChild(h('button', {
            class: 'menu-item',
            onclick: function () { UI.closeTopModal(); resolve(f.id); }
          }, '· '.repeat(depth) + f.name));
          walk(f.id, depth + 1);
        });
      };
      walk(null, 0);
      UI.modal({
        title: title, body: list,
        buttons: [{ label: '取消', onClick: function () { resolve(undefined); } }]
      });
    });
  }

  function editTags(a) {
    return new Promise(function (resolve) {
      const chosen = (a.tagIds || []).slice();
      const box = h('div');
      const chips = h('div', { class: 'tags', style: { marginBottom: '6px' } });
      const counter = h('div', { class: 'muted', style: { marginBottom: '10px' } });
      const input = h('input', {
        class: 'input',
        placeholder: '搜索或新建标签（名字最多 10 宽：中文2、英文1）'
      });
      const list = h('div', { class: 'list', style: { marginTop: '8px', maxHeight: '46dvh', overflowY: 'auto' } });

      const full = function () { return chosen.length >= DATA.TAGS_PER_ARTICLE; };

      const paint = function () {
        chips.innerHTML = '';
        chosen.forEach(function (id) {
          const t = DATA.tag(id);
          if (!t) return;
          chips.appendChild(h('button', {
            class: 'tag dot',
            text: t.name + ' ×',
            style: { color: t.color, border: 0 },
            onclick: function () {
              chosen.splice(chosen.indexOf(id), 1);
              paint();
              paintList();
            }
          }));
        });
        counter.textContent = '已选 ' + chosen.length + ' / ' + DATA.TAGS_PER_ARTICLE + ' 个标签';
      };

      const paintList = function () {
        const kw = input.value.trim().toLowerCase();
        list.innerHTML = '';
        DATA.index.tags
          .filter(function (t) { return !kw || t.name.toLowerCase().indexOf(kw) >= 0; })
          .sort(function (x, y) { return DATA.tagUsage(y.id) - DATA.tagUsage(x.id); })
          .forEach(function (t) {
            const on = chosen.indexOf(t.id) >= 0;
            const blocked = !on && full();
            list.appendChild(h('button', {
              class: 'menu-item' + (on ? ' active' : '') + (blocked ? ' disabled' : ''),
              onclick: function () {
                if (on) {
                  chosen.splice(chosen.indexOf(t.id), 1);
                } else if (full()) {
                  UI.toast('一篇文章最多 ' + DATA.TAGS_PER_ARTICLE + ' 个标签');
                  return;
                } else {
                  chosen.push(t.id);
                }
                paint();
                paintList();
              }
            }, [
              h('span', { class: 'tag dot', text: t.name, style: { color: t.color } }),
              h('span', { class: 'menu-hint', text: on ? '已选' : DATA.tagUsage(t.id) + ' 篇' })
            ]));
          });
        const typed = input.value.trim();
        if (typed && !DATA.index.tags.some(function (t) { return t.name === typed; })) {
          const tooLong = DATA.tagWidth(typed) > DATA.TAG_NAME_MAX;
          list.appendChild(h('button', {
            class: 'menu-item' + (tooLong || full() ? ' disabled' : ''),
            onclick: async function () {
              if (full()) return UI.toast('一篇文章最多 ' + DATA.TAGS_PER_ARTICLE + ' 个标签');
              try {
                const t = await DATA.addTag(typed, null);
                if (chosen.indexOf(t.id) < 0) chosen.push(t.id);
                input.value = '';
                paint();
                paintList();
                if (t && DATA.tagUsage(t.id) === 0) {
                  const color = await UI.pickColor(t.color);
                  if (color) await DATA.updateTagColor(t.id, color);
                  paint();
                  paintList();
                }
              } catch (e) {
                UI.toast(e.message);
              }
            }
          }, tooLong ? '「' + typed + '」太长（最多 10 宽）' : '新建标签「' + typed + '」'));
        }
      };

      input.addEventListener('input', paintList);
      paint();
      paintList();

      UI.modal({
        title: '标签',
        body: h('div', {}, [chips, counter, input, list]),
        buttons: [
          { label: '取消', onClick: function () { resolve(false); } },
          {
            label: '保存', primary: true, onClick: async function () {
              await DATA.updateArticle(a.id, { tagIds: chosen });
              resolve(true);
            }
          }
        ]
      });
    });
  }

  async function renderEditor(a, bodyHtml) {
    App.setTitle('编辑', a.title);
    App.showBack(true, async function () {
      const ok = await UI.confirm('放弃修改？', '这一页的改动还没保存。', '放弃', true);

      if (ok) App.go('#/article/' + a.id, true);
    });

    const titleInput = h('input', { class: 'input', value: a.title, placeholder: '标题' });
    const summaryInput = h('input', {
      class: 'input', value: a.summary || '', placeholder: '覆盖范围（可空）',
      style: { marginTop: '8px' }
    });

    const editor = h('div', {
      class: 'prose editor-body',
      contenteditable: 'true',
      'data-placeholder': '开始写…',
      html: bodyHtml || ''
    });
    resolveImages(editor);

    const tagRow = h('div', { style: { marginTop: '8px' } });
    const paintTags = function () {
      tagRow.innerHTML = '';
      tagRow.appendChild(tagChips(a, async function (t) {
        await DATA.updateArticle(a.id, {
          tagIds: (a.tagIds || []).filter(function (x) { return x !== t.id; })
        });
        paintTags();
      }) || h('span'));
      tagRow.appendChild(h('button', {
        class: 'tag', text: '+ 标签',
        style: { border: '1px dashed var(--line)', background: 'transparent' },
        onclick: async function () {
          await editTags(a);
          paintTags();
        }
      }));
    };
    paintTags();

    const save = async function () {
      const title = titleInput.value.trim() || '未命名';
      const clone = editor.cloneNode(true);
      stripImages(clone);
      await DATA.updateArticle(a.id, { title: title, summary: summaryInput.value.trim() });
      await DATA.writeBody(a.id, clone.innerHTML);
      UI.toast('已保存');
      App.go('#/article/' + a.id, true);
    };

    App.setActions([
      { icon: 'check', label: '保存', onClick: save }
    ]);

    const bar = h('div', { class: 'editor-bar' });
    const tool = function (label, fn, style) {
      return h('button', { class: 'tool', text: label, style: style, onclick: fn });
    };
    const cmd = function (c, v) {
      editor.focus();
      document.execCommand(c, false, v || null);
    };

    bar.appendChild(tool('H1', function () { cmd('formatBlock', '<h2>'); }));
    bar.appendChild(tool('H2', function () { cmd('formatBlock', '<h3>'); }));
    bar.appendChild(tool('H3', function () { cmd('formatBlock', '<h4>'); }));
    bar.appendChild(tool('正文', function () { cmd('formatBlock', '<p>'); }));
    bar.appendChild(tool('B', function () { cmd('bold'); }, { fontWeight: '700' }));
    bar.appendChild(tool('I', function () { cmd('italic'); }, { fontStyle: 'italic' }));
    bar.appendChild(tool('• 列表', function () { cmd('insertUnorderedList'); }));
    bar.appendChild(tool('1. 列表', function () { cmd('insertOrderedList'); }));
    bar.appendChild(tool('引用', function () { cmd('formatBlock', '<blockquote>'); }));
    bar.appendChild(tool('分割线', function () { cmd('insertHorizontalRule'); }));
    bar.appendChild(tool('链接', function () {
      const url = window.prompt('链接地址', 'https://');
      if (url) cmd('createLink', url);
    }));
    bar.appendChild(tool('图片', async function () {
      const res = await STORE.pickImage('images/articles');
      if (!res || !res.ok) {
        if (res && res.error) UI.toast(res.error);
        return;
      }
      const img = h('img', { 'data-img': res.path });
      img.setAttribute('src', STORE.url(res.path));
      editor.focus();
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const r = sel.getRangeAt(0);
        r.deleteContents();
        r.insertNode(img);
        r.setStartAfter(img);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      } else {
        editor.appendChild(img);
      }
    }));
    bar.appendChild(tool('清除格式', function () { cmd('removeFormat'); }));

    const editorHtml = function () {
      const clone = editor.cloneNode(true);
      stripImages(clone);
      return clone.innerHTML;
    };

    const applyTemplate = async function (tpl) {
      const how = await UI.menu('应用模板「' + tpl.name + '」', [
        { key: 'cover', label: '覆盖原内容', hint: '先清空，再写入模板' },
        { key: 'append', label: '追加到末尾', hint: '原文保留，模板接在后面' }
      ]);
      if (!how) return;
      const box = h('div', { html: tpl.body || '' });
      resolveImages(box);
      if (how === 'cover') editor.innerHTML = '';
      while (box.firstChild) editor.appendChild(box.firstChild);
      editor.focus();
      UI.toast(how === 'cover' ? '已用模板覆盖正文' : '已把模板追加到末尾');
    };

    const saveAsTemplate = async function () {
      const list = DATA.templates();
      if (list.length >= DATA.MAX_TEMPLATES) {
        UI.toast('最多 5 个模板，先删一个');
        return;
      }
      const body = editorHtml();
      if (!body.replace(/<[^>]*>/g, '').trim() && body.indexOf('<img') < 0) {
        UI.toast('正文是空的，先把要复用的内容写出来');
        return;
      }
      const name = await UI.prompt('存为模板', '模板 ' + (list.length + 1), '模板名字');
      if (name === null) return;
      const res = await DATA.addTemplate(name, body);
      if (!res.ok) {
        UI.toast(res.error);
        return;
      }
      UI.toast('已存为模板「' + res.template.name + '」');
      paintTemplates();
    };

    const tplScroller = h('div', { class: 'tpl-scroll' });

    const paintTemplates = function () {
      tplScroller.innerHTML = '';
      tplScroller.appendChild(h('button', {
        class: 'tpl-chip add', text: '＋ 存为模板', onclick: saveAsTemplate
      }));
      const list = DATA.templates();
      if (!list.length) {
        tplScroller.appendChild(h('span', { class: 'tpl-empty', text: '还没有模板' }));
      }
      list.forEach(function (tpl) {
        const chip = h('button', { class: 'tpl-chip', text: tpl.name });
        chip.addEventListener('click', function () {
          if (chip._lpAt && Date.now() - chip._lpAt < 800) return;
          applyTemplate(tpl);
        });
        chip.addEventListener('pointerdown', function () {
          chip._t = setTimeout(async function () {
            chip._lpAt = Date.now();
            const pick = await UI.menu('模板「' + tpl.name + '」', [
              { key: 'apply', label: '应用' },
              { key: 'rename', label: '改名' },
              { key: 'del', label: '删除', danger: true }
            ]);
            if (!pick) return;
            if (pick === 'apply') {
              applyTemplate(tpl);
              return;
            }
            if (pick === 'rename') {
              const nm = await UI.prompt('模板改名', tpl.name, '模板名字');
              if (nm === null) return;
              await DATA.renameTemplate(tpl.id, nm);
              paintTemplates();
              return;
            }
            const ok = await UI.confirm('删除模板「' + tpl.name + '」', '删了就找不回来。', '删除', true);
            if (!ok) return;
            await DATA.deleteTemplate(tpl.id);
            paintTemplates();
          }, 480);
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
          chip.addEventListener(ev, function () {
            if (chip._t) window.clearTimeout(chip._t);
          });
        });
        tplScroller.appendChild(chip);
      });
    };
    paintTemplates();

    const tplBar = h('div', { class: 'tpl-bar' }, [
      h('span', { class: 'tpl-label', text: '模板' }),
      tplScroller
    ]);

    return h('div', {}, [
      titleInput,
      summaryInput,
      tagRow,
      tplBar,
      bar,
      editor
    ]);
  }

  async function render(parts) {
    const id = parts && parts[0];
    const editing = parts && parts[1] === 'edit';
    const a = id ? DATA.article(id) : null;

    if (!a) {
      App.setTitle('文章');
      App.showBack(true);
      return h('div', { class: 'empty' }, [
        h('div', { text: '文章不存在或已删除' }),
        h('button', {
          class: 'btn', style: { marginTop: '14px' }, text: '回到攻略',
          onclick: function () { App.go('#/guide'); }
        })
      ]);
    }

    const body = await DATA.readBody(id);
    return editing ? renderEditor(a, body) : renderView(a, body);
  }

  window.PAGE_ARTICLE = { render: render };
})();
