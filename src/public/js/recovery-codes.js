// "Copy all" and "Download as .txt" for new recovery codes. Both work from the codes already on the page:
// nothing is asked of the server, which keeps only hashes. Without JavaScript the buttons stay hidden.
(() => {
  const box = document.querySelector('[data-recovery]');
  if (!box) return;
  const codes = [...box.querySelectorAll('code')].map((code) => code.textContent);
  const status = box.querySelector('[data-recovery-status]');
  const { email, date } = box.dataset;

  box.querySelector('[data-recovery-actions]').hidden = false;

  box.querySelector('[data-copy]').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      status.textContent = 'All codes are copied.';
    } catch {
      status.textContent = 'Copying did not work here. Select the codes and copy them, or download the file.';
    }
  });

  box.querySelector('[data-download]').addEventListener('click', () => {
    const text = [
      'FindIt recovery codes', `Account: ${email}`, `Created: ${date}`, '',
      'Each code works once, in place of the code from your authenticator app.', '', ...codes, '',
    ].join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    link.download = 'findit-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(link.href);
    status.textContent = 'The file is downloaded. Keep it somewhere safe.';
  });
})();
