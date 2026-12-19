/**
 * Browser-side, short-lived RomM API client.
 * The password is exchanged for a scoped OAuth token and is never persisted.
 */
window.KM = window.KM || {};

KM.RomM = (function () {
  'use strict';

  var BASE_KEY = 'km_romm_base_url';
  var SESSION_KEY = 'km_romm_session';
  var state = {
    baseUrl: '',
    accessToken: '',
    refreshToken: '',
    accessExpiresAt: 0,
    refreshPromise: null
  };

  function safeSessionStorage() {
    try { return window.sessionStorage; } catch (e) { return null; }
  }

  function normalizeBaseUrl(value) {
    var raw = String(value || '').trim().replace(/\/+$/, '');
    if (!raw) throw new Error('Nhập địa chỉ máy chủ RomM.');

    var parsed;
    try {
      parsed = new URL(raw, window.location.href);
    } catch (e) {
      throw new Error('Địa chỉ RomM không hợp lệ.');
    }

    var localHost = parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && localHost)) {
      throw new Error('RomM cần HTTPS khi truy cập từ Internet.');
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  }

  function setBaseUrl(value) {
    state.baseUrl = normalizeBaseUrl(value);
    try { localStorage.setItem(BASE_KEY, state.baseUrl); } catch (e) { /* private mode */ }
    return state.baseUrl;
  }

  function getBaseUrl() {
    if (state.baseUrl) return state.baseUrl;
    try {
      var savedUrl = localStorage.getItem(BASE_KEY) || '';
      state.baseUrl = savedUrl ? normalizeBaseUrl(savedUrl) : '';
    } catch (e) {
      state.baseUrl = '';
    }
    return state.baseUrl;
  }

  function saveSession() {
    var storage = safeSessionStorage();
    if (!storage) return;
    try {
      storage.setItem(SESSION_KEY, JSON.stringify({
        baseUrl: state.baseUrl,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        accessExpiresAt: state.accessExpiresAt
      }));
    } catch (e) { /* session storage may be disabled */ }
  }

  function restoreSessionState() {
    var storage = safeSessionStorage();
    if (!storage) return;
    try {
      var saved = JSON.parse(storage.getItem(SESSION_KEY) || 'null');
      if (!saved) return;
      state.baseUrl = saved.baseUrl ? normalizeBaseUrl(saved.baseUrl) : getBaseUrl();
      state.accessToken = saved.accessToken || '';
      state.refreshToken = saved.refreshToken || '';
      state.accessExpiresAt = Number(saved.accessExpiresAt) || 0;
    } catch (e) {
      state.accessToken = '';
      state.refreshToken = '';
      state.accessExpiresAt = 0;
    }
  }

  function clearSession(keepBaseUrl) {
    var base = keepBaseUrl ? getBaseUrl() : '';
    state.accessToken = '';
    state.refreshToken = '';
    state.accessExpiresAt = 0;
    state.refreshPromise = null;
    state.baseUrl = base;
    var storage = safeSessionStorage();
    if (storage) {
      try { storage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    }
    if (!keepBaseUrl) {
      try { localStorage.removeItem(BASE_KEY); } catch (e) { /* ignore */ }
    }
  }

  function formBody(fields) {
    return Object.keys(fields).map(function (key) {
      return encodeURIComponent(key) + '=' + encodeURIComponent(fields[key]);
    }).join('&');
  }

  function parseError(response) {
    return response.text().then(function (text) {
      var message = text;
      try {
        var parsed = JSON.parse(text);
        message = parsed.detail || parsed.message || parsed.error || text;
      } catch (e) { /* response was not JSON */ }
      throw new Error('RomM HTTP ' + response.status + (message ? ': ' + message : ''));
    });
  }

  function saveTokens(payload) {
    if (!payload || !payload.access_token) {
      throw new Error('RomM không trả về access token.');
    }
    state.accessToken = payload.access_token;
    state.refreshToken = payload.refresh_token || state.refreshToken;
    var lifetime = Number(payload.expires) || 1800;
    state.accessExpiresAt = Date.now() + Math.max(30, lifetime - 30) * 1000;
    saveSession();
  }

  function tokenRequest(fields) {
    return fetch(getBaseUrl() + '/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody(fields),
      cache: 'no-store',
      credentials: 'omit'
    }).then(function (response) {
      if (!response.ok) return parseError(response);
      return response.json();
    }).then(function (payload) {
      saveTokens(payload);
      return payload;
    });
  }

  function login(baseUrl, username, password) {
    clearSession(true);
    setBaseUrl(baseUrl);
    if (!String(username || '').trim() || !String(password || '')) {
      return Promise.reject(new Error('Nhập tên đăng nhập và mật khẩu RomM.'));
    }
    return tokenRequest({
      grant_type: 'password',
      username: String(username).trim(),
      password: String(password),
      scope: 'roms.read platforms.read firmware.read'
    });
  }

  function refreshToken() {
    if (state.refreshPromise) return state.refreshPromise;
    if (!state.refreshToken) return Promise.reject(new Error('Phiên RomM đã hết hạn. Đăng nhập lại.'));
    state.refreshPromise = tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: state.refreshToken
    }).then(function (value) {
      state.refreshPromise = null;
      return value;
    }).catch(function (error) {
      state.refreshPromise = null;
      clearSession(true);
      throw error;
    });
    return state.refreshPromise;
  }

  function request(path, options, retried) {
    var base = getBaseUrl();
    if (!base) return Promise.reject(new Error('Chưa kết nối RomM.'));
    if (!state.accessToken) return Promise.reject(new Error('Đăng nhập RomM để tiếp tục.'));

    var opts = options || {};
    var headers = {};
    Object.keys(opts.headers || {}).forEach(function (key) { headers[key] = opts.headers[key]; });
    headers.Authorization = 'Bearer ' + state.accessToken;
    if (!headers.Accept) headers.Accept = 'application/json';

    var requestOptions = {};
    Object.keys(opts).forEach(function (key) { requestOptions[key] = opts[key]; });
    requestOptions.headers = headers;
    requestOptions.cache = 'no-store';
    requestOptions.credentials = 'omit';

    if (!retried && state.refreshToken && state.accessExpiresAt &&
        Date.now() >= state.accessExpiresAt) {
      return refreshToken().then(function () { return request(path, options, true); });
    }

    return fetch(base + path, requestOptions).then(function (response) {
      if (response.status === 401 && !retried && state.refreshToken) {
        return refreshToken().then(function () { return request(path, options, true); });
      }
      if (!response.ok) return parseError(response);
      return response;
    });
  }

  function requestJson(path) {
    return request(path).then(function (response) { return response.json(); });
  }

  function requestBlob(path) {
    return request(path, { headers: { Accept: '*/*' } }).then(function (response) {
      return response.blob();
    });
  }

  function restore() {
    restoreSessionState();
    if (!state.baseUrl || !state.accessToken) return Promise.resolve(false);
    return request('/api/platforms').then(function () {
      return true;
    }).catch(function () {
      return false;
    });
  }

  function getLibrary() {
    var limit = 500;
    var offset = 0;
    var all = [];
    function nextPage() {
      var path = '/api/roms?limit=' + limit + '&offset=' + offset +
        '&with_files=true&with_provider_metadata=false';
      return requestJson(path).then(function (page) {
        var items = Array.isArray(page) ? page : (page.items || []);
        all = all.concat(items);
        if (items.length < limit || (typeof page.total === 'number' && all.length >= page.total)) {
          return all;
        }
        offset += items.length;
        return nextPage();
      });
    }
    return nextPage();
  }

  function getPlatforms() {
    return requestJson('/api/platforms');
  }

  function romFileName(rom) {
    if (rom && rom.fs_name) return rom.fs_name;
    if (rom && rom.fs_name_no_ext) {
      return rom.fs_name_no_ext + (rom.fs_extension || '');
    }
    return '';
  }

  function downloadRom(rom) {
    if (!rom || !rom.id) return Promise.reject(new Error('Không xác định được game trong RomM.'));
    if (rom.has_multiple_files || rom.has_nested_single_file) {
      return Promise.reject(new Error('Game nhiều file chưa hỗ trợ trong player Kid Math. Hãy dùng RomM để tải game.'));
    }
    var fileName = romFileName(rom);
    if (!fileName) return Promise.reject(new Error('RomM chưa trả về tên file ROM.'));
    var path = '/api/roms/' + encodeURIComponent(rom.id) +
      '/content/' + encodeURIComponent(fileName);
    return requestBlob(path).then(function (blob) {
      return new File([blob], fileName, { type: blob.type || 'application/octet-stream' });
    });
  }

  function getFirmware(platformId) {
    if (!platformId) return Promise.resolve(null);
    return requestJson('/api/firmware?platform_id=' + encodeURIComponent(platformId))
      .then(function (items) {
        items = Array.isArray(items) ? items.filter(function (item) {
          return item && !item.missing_from_fs;
        }) : [];
        if (!items.length) return null;
        var preferred = ['scph5501.bin', 'scph1001.bin', 'scph7001.bin', 'scph1000.bin', 'scph5500.bin', 'scph5502.bin'];
        items.sort(function (a, b) {
          var aName = String(a.file_name || '').toLowerCase();
          var bName = String(b.file_name || '').toLowerCase();
          var ai = preferred.indexOf(aName);
          var bi = preferred.indexOf(bName);
          if (ai === -1) ai = preferred.length;
          if (bi === -1) bi = preferred.length;
          return ai - bi;
        });
        var firmware = items[0];
        var name = firmware.file_name || firmware.file_name_no_ext;
        var path = '/api/firmware/' + encodeURIComponent(firmware.id) +
          '/content/' + encodeURIComponent(name);
        return requestBlob(path);
      });
  }

  function getCover(path) {
    if (!path) return Promise.resolve(null);
    var base = getBaseUrl();
    try {
      var url = new URL(path, base);
      var baseOrigin = new URL(base).origin;
      if (url.origin !== baseOrigin) return Promise.resolve(null);
      return request(url.pathname + url.search, { headers: { Accept: 'image/*' } })
        .then(function (response) { return response.blob(); });
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  function isConnected() {
    return !!(getBaseUrl() && state.accessToken);
  }

  restoreSessionState();

  return {
    login: login,
    logout: function () { clearSession(true); },
    restore: restore,
    getBaseUrl: getBaseUrl,
    setBaseUrl: setBaseUrl,
    isConnected: isConnected,
    getLibrary: getLibrary,
    getPlatforms: getPlatforms,
    downloadRom: downloadRom,
    getFirmware: getFirmware,
    getCover: getCover
  };
})();
