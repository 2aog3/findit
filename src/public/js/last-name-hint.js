// Suggests a last name from a GJU email, as a hint only: it is never filled in by itself and
// the server never compares it with what was typed. "a.abuzaid4@gju.edu.jo" gives "Abuzaid",
// "Sara.Haddad@gju.edu.jo" gives "Haddad". The same file is loaded by the register page
// and by the tests, so there is one version of the rule.
function suggestLastName(email) {
  const local = String(email || '').trim().split('@')[0];
  const parts = local.split('.');
  // "ahmad20051962" has no dot, so there is nothing to tell a first name from a last name.
  if (parts.length < 2) return '';

  // Numbers are added to make an address unique: "abuzaid4".
  const last = parts[parts.length - 1].replace(/\d+$/, '');
  // Only letters, with hyphens or apostrophes inside ("al-saleh", "o'brien"). A single
  // letter ("a.b@...") is an initial, not a name.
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
      // Nothing to suggest, or the student already typed the same.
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
