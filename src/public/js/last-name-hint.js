// Only a hint, so a different last name is never filled in or refused. The tests load this file too.
function suggestLastName(email) {
  const local = String(email || '').trim().split('@')[0];
  const parts = local.split('.');
  // without a dot there's no telling first name from last
  if (parts.length < 2) return '';

  // trailing digits only make the address unique
  const last = parts[parts.length - 1].replace(/\d+$/, '');
  // a single letter is an initial, not a name
  if (!/^[a-z]+(?:[-'][a-z]+)*$/i.test(last) || last.replace(/[-']/g, '').length < 2) return '';

  return last.toLowerCase().replace(/(^|[-'])([a-z])/g, (match, mark, letter) => mark + letter.toUpperCase());
}

if (typeof module !== 'undefined') module.exports = { suggestLastName };

if (typeof document !== 'undefined') {
  const email = document.getElementById('email');
  const lastName = document.getElementById('last_name');
  const hint = document.getElementById('last-name-hint');

  if (email && lastName && hint) {
    const update = () => {
      const suggestion = suggestLastName(email.value);
      hint.textContent = '';
      if (!suggestion || lastName.value === suggestion) return;

      hint.append('From your email: ');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'link-button';
      button.textContent = `Use ${suggestion}`;
      button.addEventListener('click', () => {
        lastName.value = suggestion;
        hint.textContent = '';
        lastName.focus();
      });
      hint.append(button);
    };
    email.addEventListener('input', update);
    lastName.addEventListener('input', update);
    update();
  }
}
