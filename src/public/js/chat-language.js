// Without this file each language link opens WhatsApp directly. One listener serves every chat box.
document.addEventListener('click', (event) => {
  const choice = event.target.closest('[data-chat-lang]');
  const box = choice && choice.closest('[data-chat]');
  const button = box && box.querySelector('[data-chat-link]');
  if (!button) return;

  event.preventDefault();
  button.href = choice.href;
  box.querySelectorAll('[data-chat-lang]').forEach((link) => {
    if (link === choice) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
});
