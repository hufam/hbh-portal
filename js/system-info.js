// Portal-only static system information; no account or DB access.
const button = document.querySelector('#system-info-button');
const dialog = document.querySelector('#system-info-dialog');
if (button && dialog) {
  button.addEventListener('click', () => { if (!dialog.open) dialog.showModal(); });
}
