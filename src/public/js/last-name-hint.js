// Suggests a last name from a GJU email, as a hint only: never filled in by itself, never compared by the server.
// "a.abuzaid4@gju.edu.jo" gives "Abuzaid". The register page and the tests load this same file.
function suggestLastName(email) {
  const local = String(email || '').trim().split('@')[0];
  const parts = local.split('.');
  // no dot ("ahmad20051962"): nothing tells first from last name
  if (parts.length < 2) return '';

  // digits make an address unique ("abuzaid4")
  const last = parts[parts.length - 1].replace(/\d+$/, '');
  // letters only, hyphens or apostrophes inside ("al-saleh"); one letter is an initial, not a name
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
      // nothing to suggest, or already typed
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
