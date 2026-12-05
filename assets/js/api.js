const ApiClient = {
  async call(action, payload = {}, method = 'POST') {
    const cfg = window.APP_CONFIG || {};
    const url = String(cfg.apiUrl || '').trim();

    if (!url || url.includes('PASTE_WEB_APP_URL_HERE') || url.includes('YOUR_DEPLOYMENT_ID')) {
      throw new Error('URL Google Apps Script belum diatur di config/app-config.js.');
    }

    if (method === 'GET') {
      const qs = new URLSearchParams(Object.assign({ action }, payload || {})).toString();
      const res = await fetch(`${url}?${qs}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} saat mengambil data dari server.`);
      }
      return await res.json();
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action }, payload || {}))
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} saat mengirim data ke server.`);
    }
    return await res.json();
  }
};
