const ApiClient = {
  async call(action, payload = {}, method = 'POST') {
    const url = window.APP_CONFIG.apiUrl;
    if (!url || url.includes('https://script.google.com/macros/s/AKfycbwtIo3oop4rH1VPw_UEZCt9gmKoRQf7922UMAGsWTi2rWZpBt_X1zfZfOGCB8oPVZerwg/exec')) {
      throw new Error('URL Google Apps Script belum diatur di config/app-config.js');
    }

    if (method === 'GET') {
      const qs = new URLSearchParams(Object.assign({ action }, payload)).toString();
      const res = await fetch(`${url}?${qs}`);
      return await res.json();
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action }, payload))
    });
    return await res.json();
  }
};
