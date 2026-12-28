// convenience only: the server checks the same rules, so the form works without this
document.querySelectorAll('form[data-campus-fields]').forEach((form) => {
  const { campus, building, spot, room } = form.elements;
  const roomField = room.closest('.field');

  function showGroup(select) {
    const { value } = select;
    select.querySelectorAll('optgroup').forEach((group) => {
      const off = campus.value !== '' && group.dataset.campus !== campus.value;
      group.hidden = off;
      group.disabled = off;
    });

    const selected = select.selectedOptions[0];
    if (!selected?.parentElement.disabled) return;
    // keep the choice if the new campus has it too
    const same = [...select.options]
      .find((option) => option.value === value && !option.parentElement.disabled);
    if (same) same.selected = true;
    else select.value = '';
  }

  const rulesOutRooms = (select) => select.value !== '' && !select.selectedOptions[0].dataset.rooms;

  function update() {
    showGroup(building);
    showGroup(spot);

    const noRooms = rulesOutRooms(campus) || rulesOutRooms(building);
    roomField.hidden = noRooms;
    room.disabled = noRooms;
    if (noRooms) room.value = '';
  }

  campus.addEventListener('change', update);
  building.addEventListener('change', update);
  update();
});
