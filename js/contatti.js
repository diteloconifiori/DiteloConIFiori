/* ==========================================================================
   DITELO CON I FIORI — Logica Pagina Contatti
   Sincronizza indirizzo, orari, telefono e zone di consegna da settings/site
   ========================================================================== */

import { SITE_CONFIG } from './config.js';
import { currentSiteSettings } from './layout.js';
import { buildWhatsAppUrl, escapeHtml } from './utils.js';

function applyContactSettings(settings) {
  const addressEl = document.getElementById('contact-address');
  const hoursEl = document.getElementById('contact-hours');
  const phoneLink = document.getElementById('contact-phone-link');
  const waBtn = document.getElementById('contact-wa-btn');
  const mapsBtn = document.getElementById('contact-maps-btn');
  const zonesList = document.getElementById('delivery-zones-list');

  if (addressEl && settings.indirizzo) {
    addressEl.textContent = settings.indirizzo;
  }

  if (hoursEl && settings.orari) {
    hoursEl.textContent = settings.orari;
  }

  if (phoneLink) {
    const display = settings.telefonoDisplay || SITE_CONFIG.defaultPhoneDisplay;
    const cleanDigits = String(settings.whatsappNumero || SITE_CONFIG.defaultWhatsApp).replace(/\D/g, '');
    phoneLink.textContent = display;
    phoneLink.href = `tel:+${cleanDigits}`;
  }

  if (waBtn) {
    waBtn.href = buildWhatsAppUrl(
      settings.whatsappNumero,
      `Ciao ${SITE_CONFIG.shopName}, vorrei avere informazioni su disponibilità o consegna.`
    );
  }

  if (mapsBtn && settings.googleMapsUrl) {
    mapsBtn.href = settings.googleMapsUrl;
  }

  if (zonesList && Array.isArray(settings.comuniConsegna) && settings.comuniConsegna.length > 0) {
    zonesList.innerHTML = settings.comuniConsegna
      .map((zona) => `<li>${escapeHtml(zona)}</li>`)
      .join('');
  }
}

document.addEventListener('siteSettingsReady', (e) => {
  applyContactSettings(e.detail);
});

document.addEventListener('DOMContentLoaded', () => {
  applyContactSettings(currentSiteSettings);
});