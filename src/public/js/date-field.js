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
    });

    // The label points at the visible box, not the hidden one.
    var id = input.id;
    input.id = id + '-iso';
    picker.altInput.id = id;
    picker.altInput.setAttribute('inputmode', 'numeric');
    picker.altInput.setAttribute('autocomplete', 'off');

    // A refused date is shown again as typed, next to the error message.
    if (!iso && typed) picker.altInput.value = typed;
  });
}());
