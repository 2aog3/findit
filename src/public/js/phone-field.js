// Formats the phone number as it is typed, for the chosen country, using the same library
// as the server (loaded first, from /vendor). The server parses and checks the number
// again whatever is sent, so the form still works without this file.
(() => {
  const input = document.getElementById('phone');
  const select = document.getElementById('phone_country');
  if (!input || !select || !window.libphonenumber) return;
  const { AsYouType } = window.libphonenumber;

  // Only digits, and a "+" at the very start.
  const clean = (text) => text.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');

  // How many digits (and "+") come before position `end`, so the cursor can be put back
  // in the same place after the spaces have changed.
  const significantBefore = (text, end) => clean(text.slice(0, end)).length;

  function positionAfter(text, count) {
    if (count === 0) return 0;
    let seen = 0;
    for (let index = 0; index < text.length; index += 1) {
      if (/[\d+]/.test(text[index])) seen += 1;
      if (seen === count) return index + 1;
    }
    return text.length;
  }

  function format() {
    const typer = new AsYouType(select.value);
    const formatted = typer.input(clean(input.value));
    // A pasted "+44..." says which country it is for: follow it, if the list has it.
    const detected = typer.getCountry();
    if (clean(input.value).startsWith('+') && detected && select.querySelector(`option[value="${detected}"]`)) {
      select.value = detected;
    }
    return formatted;
  }

  input.addEventListener('input', (event) => {
    // Formatting while deleting would put back the space just deleted.
    if (event.inputType && event.inputType.startsWith('delete')) return;
    const count = significantBefore(input.value, input.selectionStart);
    input.value = format();
    const position = positionAfter(input.value, count);
    input.setSelectionRange(position, position);
  });

  // Changing the country keeps the digits and lays them out for the new country.
  select.addEventListener('change', () => {
    input.value = format();
  });

  input.value = format();
})();
