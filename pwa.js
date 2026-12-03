'use strict';

(() => {
  const standalone = matchMedia('(display-mode: standalone)');
  const canRegister = window.isSecureContext && 'serviceWorker' in navigator;
  let promptEvent = null;
  let installedThisVisit = false;
  const registration = canRegister
    ? navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).catch(() => null)
    : Promise.resolve(null);

  function paintInstall() {
    const control = document.querySelector('#pwa-install');
    const message = document.querySelector('#pwa-instructions');
    if (!control || !message) return;
    const installed = standalone.matches || navigator.standalone === true || installedThisVisit;
    control.hidden = installed || !promptEvent;
    message.textContent = installed ? 'Nestivity sudah terpasang.' : promptEvent
      ? 'Pasang Nestivity untuk membukanya langsung dari layar utama.'
      : 'Jika tombol pasang tidak muncul, buka menu browser dan pilih Instal aplikasi atau Tambahkan ke layar utama. Di Safari iPhone, gunakan menu Bagikan.';
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = event;
    paintInstall();
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = null;
    installedThisVisit = true;
    paintInstall();
  });
  standalone.addEventListener('change', paintInstall);
  document.addEventListener('click', async event => {
    if (!event.target.closest('#pwa-install') || !promptEvent) return;
    const prompt = promptEvent;
    promptEvent = null;
    paintInstall();
    try {
      const result = await prompt.prompt();
      installedThisVisit = result.outcome === 'accepted';
    } catch {
      // Browser installation can still be opened via its menu.
    }
    paintInstall();
  });

  window.NestPWA = {
    registration, paintInstall,
    installView: () => '<div class="stack"><p id="pwa-instructions" class="muted"></p>' +
      '<button type="button" id="pwa-install" class="button primary" hidden>Pasang Nestivity</button></div>'
  };
})();
