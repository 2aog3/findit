// Formats the number as it is typed, with the same library as the server (loaded first from /vendor).
// The server parses it again anyway, so the form works without this file.
(() => {
  const input = document.getElementById('phone');
  const select = document.getElementById('phone_country');
  if (!input || !select || !window.libphonenumber) return;
  const { AsYouType } = window.libphonenumber;

  // digits only, and "+" at the very start
  const clean = (text) => text.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');

  // digits (and "+") before position `end`, to put the cursor back after spaces change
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
    // a pasted "+44..." names its country: follow it if the list has it
    const detected = typer.getCountry();
    if (clean(input.value).startsWith('+') && detected && select.querySelector(`option[value="${detected}"]`)) {
      select.value = detected;
    }
    return formatted;
  }

  input.addEventListener('input', (event) => {
    // formatting while deleting would put the deleted space back
    if (event.inputType && event.inputType.startsWith('delete')) return;
    const count = significantBefore(input.value, input.selectionStart);
    input.value = format();
    const position = positionAfter(input.value, count);
    input.setSelectionRange(position, position);
  });

  // a new country keeps the digits and lays them out again
  select.addEventListener('change', () => {
    input.value = format();
  });

  input.value = format();
})();
