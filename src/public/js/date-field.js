// Date picker for inputs marked data-date-field (flatpickr from /vendor). People see and type dd/mm/yyyy;
// the hidden real input sends YYYY-MM-DD.
(function () {
  if (typeof flatpickr === 'undefined') return; // the text field still works without it

  // the server may have put back what was typed: read dd/mm/yyyy or ISO
  function toIso(text) {
    var iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (iso) return text;
    var match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
    if (!match) return '';
    return match[3] + '-' + ('0' + match[2]).slice(-2) + '-' + ('0' + match[1]).slice(-2);
  }

  // flatpickr silently turns 31/02/2026 into 03/03/2026; this reader refuses a day that does not exist
  function realDate(year, month, day) {
    var date = new Date(year, month - 1, day);
    var real = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
    return real ? date : undefined;
  }
  function readStrictly(text, format) {
    if (format === 'Y-m-d') {
      var iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
      return iso ? realDate(+iso[1], +iso[2], +iso[3]) : undefined;
    }
    var typed = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text.trim());
    return typed ? realDate(+typed[3], +typed[2], +typed[1]) : undefined;
  }

  document.querySelectorAll('input[data-date-field]').forEach(function (input) {
    var typed = input.value.trim();
    var iso = toIso(typed);
    input.value = '';

    var picker = flatpickr(input, {
      dateFormat: 'Y-m-d', // sent
      altInput: true,
      altFormat: 'd/m/Y', // shown and typed
      allowInput: true,
      disableMobile: true, // the phone's picker would use its own date order
      minDate: input.dataset.min || null,
      maxDate: input.dataset.max || null,
      defaultDate: iso || null,
      parseDate: readStrictly,
      errorHandler: function () {}, // refused dates are explained in the form, not logged
    });

    // the label points at the visible box
    var id = input.id;
    input.id = id + '-iso';
    picker.altInput.id = id;
    picker.altInput.setAttribute('inputmode', 'numeric');
    picker.altInput.setAttribute('autocomplete', 'off');

    // a refused date comes back as typed, next to the error
    if (!iso && typed) picker.altInput.value = typed;

    // a typed date that is not a real day is kept as typed, so the browser blocks the form until it is fixed
    var lastTyped = '';
    picker.altInput.addEventListener('input', function () {
      lastTyped = picker.altInput.value;
      picker.altInput.setCustomValidity('');
    });
    picker.altInput.addEventListener('blur', function () {
      setTimeout(function () {
        if (lastTyped.trim() === '' || readStrictly(lastTyped, 'd/m/Y')) return;
        if (readStrictly(lastTyped, 'Y-m-d')) return;
        picker.altInput.value = lastTyped;
        picker.altInput.setCustomValidity('Enter a real date, such as 25/12/2026.');
        picker.altInput.reportValidity();
      }, 0);
    });
  });
}());
