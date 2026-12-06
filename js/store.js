(function () {
  'use strict';

  const hasBridge = !!(window.Native && typeof window.Native.ping === 'function');
  const NATIVE_BASE = 'https://appassets.androidplatform.net/userdata/';
  const ASSET_BASE = 'https://appassets.androidplatform.net/assets/';
  const WEB_BASE = 'seed/';

  const pending = new Map();
  let seq = 1;

  window.__nativeResult = function (id, json) {
    const cb = pending.get(id);
    if (!cb) return;
    pending.delete(id);
    try {
      cb(JSON.parse(json));
    } catch (e) {
      cb({ ok: false, error: '回调解析失败' });
    }
  };

  function callNative(method, args) {
    return new Promise(function (resolve) {
      const id = seq++;
      pending.set(id, resolve);
      try {
        window.Native[method](id, JSON.stringify(args || {}));
      } catch (e) {
        pending.delete(id);
        resolve({ ok: false, error: String(e) });
      }
    });
  }

  const mem = new Map();
  const blobs = new Map();

  function webUrl(path) {
    if (blobs.has(path)) return blobs.get(path);
    return WEB_BASE + path;
  }

  const store = {
    isBridge: hasBridge,

    async init() {
      if (hasBridge) {
        window.Native.ensureSeeded();
        return true;
      }
      return true;
    },

    async readText(path) {
      if (hasBridge) return window.Native.readText(path) || '';
      if (mem.has(path)) return mem.get(path);
      try {
        const res = await fetch(WEB_BASE + path);
        return res.ok ? await res.text() : '';
      } catch (e) {
        return '';
      }
    },

    async writeText(path, text) {
      if (hasBridge) return window.Native.writeText(path, text);
      mem.set(path, text);
      return true;
    },

    async writeBase64(path, base64) {
      if (hasBridge) return window.Native.writeBase64(path, base64);
      const raw = atob(base64.indexOf('base64,') >= 0 ? base64.split('base64,')[1] : base64);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      blobs.set(path, URL.createObjectURL(new Blob([bytes])));
      mem.set(path, blobs.get(path));
      return true;
    },

    async exists(path) {
      if (hasBridge) return window.Native.exists(path);
      return mem.has(path);
    },

    async remove(path) {
      if (hasBridge) return window.Native.delete(path);
      mem.delete(path);
      for (const k of Array.from(blobs.keys())) {
        if (k === path || k.startsWith(path + '/')) {
          URL.revokeObjectURL(blobs.get(k));
          blobs.delete(k);
        }
      }
      for (const k of Array.from(mem.keys())) {
        if (k.startsWith(path + '/')) mem.delete(k);
      }
      return true;
    },

    async list(path) {
      if (hasBridge) {
        try {
          return JSON.parse(window.Native.list(path));
        } catch (e) {
          return [];
        }
      }
      return [];
    },

    async mkdir(path) {
      if (hasBridge) return window.Native.mkdir(path);
      return true;
    },

    url(path) {
      if (!path) return '';
      if (hasBridge) return NATIVE_BASE + path;
      return webUrl(path);
    },

    packUrl(path) {
      if (!path) return '';
      if (hasBridge) return ASSET_BASE + path;
      return path;
    },

    async readPackText(path) {
      try {
        const res = await fetch(this.packUrl(path), { cache: 'no-cache' });
        return res.ok ? await res.text() : '';
      } catch (e) {
        return '';
      }
    },

    async packBase64(path) {
      try {
        const res = await fetch(this.packUrl(path), { cache: 'force-cache' });
        if (!res.ok) return '';
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let s = '';
        const step = 32768;
        for (let i = 0; i < bytes.length; i += step) {
          s += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
        }
        return btoa(s);
      } catch (e) {
        return '';
      }
    },

    readBase64(path) {
      if (!path || !hasBridge) return '';
      try {
        return window.Native.readBase64(path) || '';
      } catch (e) {
        return '';
      }
    },

    copyTree(from, to) {
      if (!hasBridge) return false;
      try {
        return !!window.Native.copyTree(from, to);
      } catch (e) {
        return false;
      }
    },

    pickImage(dir) {
      if (hasBridge) return callNative('pickImage', { dir: dir });
      return Promise.resolve({ ok: false, error: '浏览器环境不支持选图' });
    },

    exportZip(fileName, picker) {
      if (hasBridge) return callNative('exportZip', { fileName: fileName, picker: picker !== false });
      return Promise.resolve({ ok: false, error: '浏览器环境不支持导出' });
    },

    exportFile(src, fileName, mime, picker) {
      if (hasBridge) return callNative('exportFile', { src: src, fileName: fileName, mime: mime, picker: picker !== false });
      return Promise.resolve({ ok: false, error: '浏览器环境不支持导出' });
    },

    saveFile(src, fileName, mime) {
      if (hasBridge && window.Native.saveFile) {
        return callNative('saveFile', { src: src, fileName: fileName, mime: mime });
      }
      return Promise.resolve({ ok: false, error: '当前环境不支持选择保存位置' });
    },

    importZip() {
      if (hasBridge) return callNative('importZip', {});
      return Promise.resolve({ ok: false, error: '浏览器环境不支持导入' });
    },

    toast(msg) {
      if (hasBridge && window.Native.toast) window.Native.toast(msg);
      else console.log(msg);
    }
  };

  window.STORE = store;
})();
