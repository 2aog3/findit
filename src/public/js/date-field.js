// Date picker for inputs marked data-date-field (flatpickr, served from /vendor).
// The person sees and types dd/mm/yyyy. The real input, the one that is sent, is hidden by
// flatpickr and holds YYYY-MM-DD, which is what the server stores.
(function () {
  if (typeof flatpickr === 'undefined') return; // The text field still works without it.

  // The server may have put in what was typed. Read it as dd/mm/yyyy (or as ISO) first.
  function toIso(text) {
    var iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (iso) return text;
    var match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
    if (!match) return '';
    return match[3] + '-' + ('0' + match[2]).slice(-2) + '-' + ('0' + match[1]).slice(-2);
  }

  // flatpickr reads 31/02/2026 as 03/03/2026 without a word, so the person would save a date
  // they never typed. This reader refuses a day that does not exist instead.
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
      dateFormat: 'Y-m-d', // what is sent
      altInput: true,
      altFormat: 'd/m/Y', // what is shown and typed
      allowInput: true,
      disableMobile: true, // the phone's own picker would show the phone's date order
      minDate: input.dataset.min || null,
      maxDate: input.dataset.max || null,
      defaultDate: iso || null,
      parseDate: readStrictly,
      errorHandler: function () {}, // a refused date is explained below, not logged
    });

    // The label points at the visible box, not the hidden one.
    var id = input.id;
    input.id = id + '-iso';
    picker.altInput.id = id;
    picker.altInput.setAttribute('inputmode', 'numeric');
    picker.altInput.setAttribute('autocomplete', 'off');

    // A refused date is shown again as typed, next to the error message.
    if (!iso && typed) picker.altInput.value = typed;

    // A typed date that is not a real day: keep what was typed and say so, instead of clearing
    // the box. The browser then refuses to send the form until it is fixed.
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
