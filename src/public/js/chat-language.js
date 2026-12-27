// Turns the two language links next to "Chat on WhatsApp" into a toggle: choosing a language
// changes the address of the main button, and nothing opens until the button is pressed.
// Without this file each language link simply opens WhatsApp in that language.
// One listener on the whole page serves every chat box on it.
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
