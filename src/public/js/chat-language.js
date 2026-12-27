// Turns the two language links next to "Chat on WhatsApp" into a toggle: picking one changes the main button's address and
// opens nothing until the button is pressed. Without this file each link opens WhatsApp in its language.
// One listener serves every chat box on the page.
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
