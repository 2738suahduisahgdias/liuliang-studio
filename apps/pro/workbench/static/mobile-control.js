'use strict';
(() => {
  const trigger = document.querySelector('#phone-view');
  const dialog = document.querySelector('#phone-dialog');
  const message = dialog.querySelector('[role=status]');
  const panel = dialog.querySelector('[data-pair]');
  const start = dialog.querySelector('[data-mobile=start]');
  const image = panel.querySelector('img');
  let pending = false;

  async function update(action) {
    if (pending) return;
    pending = true;
    const buttons = dialog.querySelectorAll('[data-mobile]');
    for (const button of buttons) button.disabled = true;
    message.textContent = action === 'stop' ? '正在关闭手机访问…' : '正在读取手机入口…';
    try {
      const state = await api('mobile-' + action, {});
      panel.hidden = !state.enabled;
      start.hidden = state.enabled;
      if (state.enabled) {
        panel.querySelector('output').textContent = state.code || '请换一个配对码';
        panel.querySelector('[data-address]').textContent = state.url;
        if (image.dataset.url !== state.url) {
          image.src = '/mobile-qr.png?' + Date.now();
          image.dataset.url = state.url;
        }
        message.textContent = state.code ? '配对码仅限使用一次，剩余约 ' + Math.ceil(state.remaining / 60) + ' 分钟。' : '配对码已使用或过期，可换一个配对码。';
      } else {
        message.textContent = '手机访问已关闭。';
      }
    } catch (error) {
      message.textContent = error.message || '手机入口暂时无法打开，请重试。';
      if (panel.hidden) start.hidden = false;
    } finally {
      for (const button of buttons) button.disabled = false;
      pending = false;
    }
  }

  function close(restoreFocus = false) {
    dialog.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  }
  trigger.addEventListener('click', () => {
    if (!dialog.hidden) return close();
    dialog.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    dialog.querySelector('[data-close]').focus({preventScroll:true});
    update('start');
  });
  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.hasAttribute('data-close')) close(true);
    else if (button?.dataset.mobile) update(button.dataset.mobile);
  });
  function dismissOutside(event) {
    if (!dialog.hidden && !dialog.contains(event.target) && !trigger.contains(event.target)) close();
  }
  document.addEventListener('click', dismissOutside, true);
  document.addEventListener('focusin', dismissOutside);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !dialog.hidden) {
      event.preventDefault();
      close(true);
    }
  });
})();
