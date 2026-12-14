// Shows only the chosen campus's buildings and spots, and hides Room where there
// are no numbered rooms. The server checks the same rules, so the forms still
// work without this file.
document.querySelectorAll('form[data-campus-fields]').forEach((form) => {
  const { campus, building, spot, room } = form.elements;
  const roomField = room.closest('.field');

  // Leaves only one campus's group usable in a building or spot list.
  function showGroup(select) {
    const { value } = select;
    select.querySelectorAll('optgroup').forEach((group) => {
      const off = campus.value !== '' && group.dataset.campus !== campus.value;
      group.hidden = off;
      group.disabled = off;
    });

    const selected = select.selectedOptions[0];
    if (!selected?.parentElement.disabled) return;
    // Keep "Other", "Classroom" and so on if the new campus has it too.
    const same = [...select.options]
      .find((option) => option.value === value && !option.parentElement.disabled);
    if (same) same.selected = true;
    else select.value = '';
  }

  // True if something is chosen in the list and it has no numbered rooms.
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
