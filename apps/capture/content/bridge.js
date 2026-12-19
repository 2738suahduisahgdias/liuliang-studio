(() => {
  'use strict';

  if (window.__czBridgeReady) return;
  window.__czBridgeReady = true;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message) return false;

    if (message.type === 'CZ_START_COLLECT') {
      window.postMessage({
        __cz: 'collect',
        requestId: message.requestId,
        platform: message.platform,
        options: message.options || {}
      }, '*');
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'CZ_SNAPSHOT') {
      window.postMessage({
        __cz: 'snapshot',
        requestId: message.requestId,
        platform: message.platform,
        kind: message.kind
      }, '*');
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || typeof data.__cz !== 'string' || data.__cz === 'collect' || data.__cz === 'snapshot') return;
    if (data.__cz !== 'progress' && data.__cz !== 'result' && data.__cz !== 'error' && data.__cz !== 'snapshot_result') return;
    chrome.runtime.sendMessage({ type: 'CZ_PAGE_EVENT', payload: data }, () => {
      void chrome.runtime.lastError;
    });
  });
})();
