/* ==========================================================================
   DITELO CON I FIORI — Layout Condiviso & Servizi Globali
   ========================================================================== */

import {
  doc,
  getDoc,
  setDoc,
  addDoc,
  collection,
  query,
  where,
  limit,
  getDocs,
  increment,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

import { db } from './firebase-config.js';
import { SITE_CONFIG } from './config.js';
import { buildWhatsAppUrl, escapeHtml, showToast } from './utils.js';
import { getCartCount, initCart } from './cart.js';

export let currentSiteSettings = {
  bannerAttivo: true,
  bannerTesto: 'Aperti tutti i giorni 07:30 – 19:30 • Consegna in zona, in chiesa e al cimitero',
  bannerLink: '',
  whatsappNumero: SITE_CONFIG.defaultWhatsApp,
  telefonoDisplay: SITE_CONFIG.defaultPhoneDisplay,
  indirizzo: SITE_CONFIG.defaultAddress,
  googleMapsUrl: SITE_CONFIG.googleMapsUrl,
  orari: SITE_CONFIG.defaultHours,
  comuniConsegna: ['Comune principale', 'Zone limitrofe', 'Chiese e Camere Ardenti']
};

const WHATSAPP_SVG = `
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.82 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.17-4.94-4.36-.14-.19-1.18-1.57-1.18-3s.75-2.13 1.01-2.42c.27-.29.58-.36.78-.36.19 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.82 2.01.89 2.16.07.14.12.31.02.5-.1.19-.15.31-.29.48-.15.17-.31.38-.44.51-.15.14-.3.3-.13.59.17.29.75 1.24 1.61 2.01 1.11.99 2.04 1.3 2.33 1.44.29.15.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.39-.24.65-.14.27.1 1.69.8 1.98.94.29.15.48.22.55.34.07.12.07.7-.17 1.38z"/>
  </svg>
`;

const FLOWER_LOGO_SVG = `
  <svg width="26" height="26" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <!-- Petali posteriori (secondo livello) -->
    <g transform="rotate(36 50 50)">
      <path d="M50 36 C36 22, 38 10, 50 6 C62 10, 64 22, 50 36 Z" fill="var(--bg-surface, #FFFFFF)" />
      <path d="M50 36 C36 22, 38 10, 50 6 C62 10, 64 22, 50 36 Z" fill="var(--bg-surface, #FFFFFF)" transform="rotate(72 50 50)" />
      <path d="M50 36 C36 22, 38 10, 50 6 C62 10, 64 22, 50 36 Z" fill="var(--bg-surface, #FFFFFF)" transform="rotate(144 50 50)" />
      <path d="M50 36 C36 22, 38 10, 50 6 C62 10, 64 22, 50 36 Z" fill="var(--bg-surface, #FFFFFF)" transform="rotate(216 50 50)" />
      <path d="M50 36 C36 22, 38 10, 50 6 C62 10, 64 22, 50 36 Z" fill="var(--bg-surface, #FFFFFF)" transform="rotate(288 50 50)" />
    </g>

    <!-- Petali principali in primo piano + nervature -->
    <g>
      <g>
        <path d="M50 37 C34 22, 36 11, 50 7 C64 11, 66 22, 50 37 Z" fill="var(--bg-surface, #FFFFFF)" />
        <path d="M47 36 L44 21 M53 36 L56 21" stroke-width="2.6" />
      </g>
      <g transform="rotate(72 50 50)">
        <path d="M50 37 C34 22, 36 11, 50 7 C64 11, 66 22, 50 37 Z" fill="var(--bg-surface, #FFFFFF)" />
        <path d="M47 36 L44 21 M53 36 L56 21" stroke-width="2.6" />
      </g>
      <g transform="rotate(144 50 50)">
        <path d="M50 37 C34 22, 36 11, 50 7 C64 11, 66 22, 50 37 Z" fill="var(--bg-surface, #FFFFFF)" />
        <path d="M47 36 L44 21 M53 36 L56 21" stroke-width="2.6" />
      </g>
      <g transform="rotate(216 50 50)">
        <path d="M50 37 C34 22, 36 11, 50 7 C64 11, 66 22, 50 37 Z" fill="var(--bg-surface, #FFFFFF)" />
        <path d="M47 36 L44 21 M53 36 L56 21" stroke-width="2.6" />
      </g>
      <g transform="rotate(288 50 50)">
        <path d="M50 37 C34 22, 36 11, 50 7 C64 11, 66 22, 50 37 Z" fill="var(--bg-surface, #FFFFFF)" />
        <path d="M47 36 L44 21 M53 36 L56 21" stroke-width="2.6" />
      </g>
    </g>

    <!-- Cerchio centrale -->
    <circle cx="50" cy="50" r="12.5" fill="var(--bg-surface, #FFFFFF)" stroke-width="4.4" />
  </svg>
`;

/**
 * Rileva la pagina attiva anche con clean URL (/catalogo, /contatti, /dettaglio).
 */
function getCurrentPageKey() {
  const path = window.location.pathname.toLowerCase();
  if (path.includes('404')) return '404';
  if (path.includes('catalogo') || path.includes('dettaglio')) return 'catalogo';
  if (path.includes('contatti')) return 'contatti';
  return 'home';
}

function renderHeader(settings) {
  const headerContainer = document.getElementById('app-header');
  if (!headerContainer) return;

  const activePage = getCurrentPageKey();
  const waHref = buildWhatsAppUrl(
    settings.whatsappNumero,
    `Ciao ${SITE_CONFIG.shopName}, vorrei un'informazione su fiori e composizioni.`
  );

  const bannerHtml = settings.bannerAttivo && settings.bannerTesto
    ? `
      <div class="top-bar" id="top-announcement-bar">
        <div class="container">
          ${
            settings.bannerLink
              ? `<a href="${escapeHtml(settings.bannerLink)}">${escapeHtml(settings.bannerTesto)}</a>`
              : escapeHtml(settings.bannerTesto)
          }
        </div>
      </div>
    `
    : '';

  headerContainer.innerHTML = `
    ${bannerHtml}
    <header class="site-header">
      <div class="container navbar">
        <a href="./index.html" class="brand" aria-label="${escapeHtml(SITE_CONFIG.shopName)} - Home">
          <span class="brand__icon">${FLOWER_LOGO_SVG}</span>
          <span>${escapeHtml(SITE_CONFIG.shopName)}</span>
        </a>

        <nav class="nav-links" aria-label="Navigazione principale">
          <a href="./index.html" class="nav-link ${activePage === 'home' ? 'active' : ''}">Home</a>
          <a href="./catalogo.html" class="nav-link ${activePage === 'catalogo' ? 'active' : ''}">Catalogo</a>
          <a href="./contatti.html" class="nav-link ${activePage === 'contatti' ? 'active' : ''}">Contatti</a>
        </nav>

        <div class="nav-actions">
          <button type="button" class="cart-btn" id="cart-open-btn" aria-label="Apri carrello">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="9" cy="21" r="1"></circle>
              <circle cx="20" cy="21" r="1"></circle>
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
            </svg>
            <span class="cart-btn__badge ${getCartCount() === 0 ? 'hidden' : ''}" data-cart-count>${getCartCount()}</span>
          </button>
          <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp nav-wa-btn" aria-label="Scrivici su WhatsApp">
            ${WHATSAPP_SVG}
            <span class="nav-wa-btn__label">Scrivici su WhatsApp</span>
          </a>
          <button type="button" class="mobile-toggle" id="mobile-menu-open" aria-label="Apri menu" aria-expanded="false">
            <span class="hamburger-bar"></span>
            <span class="hamburger-bar"></span>
            <span class="hamburger-bar"></span>
          </button>
        </div>
      </div>
    </header>

    <div class="drawer-backdrop" id="drawer-backdrop"></div>
    <aside class="mobile-drawer" id="mobile-drawer" aria-label="Menu mobile" aria-hidden="true">
      <div class="mobile-drawer__head">
        <span class="brand">
          <span class="brand__icon">${FLOWER_LOGO_SVG}</span>
          <span>${escapeHtml(SITE_CONFIG.shopName)}</span>
        </span>
        <button type="button" class="mobile-toggle" id="mobile-menu-close" aria-label="Chiudi menu">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <nav class="mobile-drawer__links">
        <a href="./index.html" class="nav-link ${activePage === 'home' ? 'active' : ''}">Home</a>
        <a href="./catalogo.html" class="nav-link ${activePage === 'catalogo' ? 'active' : ''}">Catalogo</a>
        <a href="./contatti.html" class="nav-link ${activePage === 'contatti' ? 'active' : ''}">Contatti</a>
      </nav>

      <div style="margin-top: auto; display: flex; flex-direction: column; gap: 0.75rem;">
        <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-block">
          ${WHATSAPP_SVG}
          <span>Scrivici su WhatsApp</span>
        </a>
      </div>
    </aside>

    <div class="drawer-backdrop" id="cart-backdrop"></div>
    <aside class="cart-drawer" id="cart-drawer" aria-label="Carrello" aria-hidden="true">
      <div class="cart-drawer__head">
        <strong>Il tuo carrello</strong>
        <button type="button" class="cart-drawer__close" id="cart-close-btn" aria-label="Chiudi carrello">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
      <div class="cart-drawer__body" id="cart-drawer-body"></div>
      <div class="cart-drawer__footer" id="cart-drawer-footer"></div>
    </aside>
  `;

  setupMobileDrawer();
  initCart({ getWhatsAppNumber: () => currentSiteSettings.whatsappNumero });
}

function setupMobileDrawer() {
  const openBtn = document.getElementById('mobile-menu-open');
  const closeBtn = document.getElementById('mobile-menu-close');
  const drawer = document.getElementById('mobile-drawer');
  const backdrop = document.getElementById('drawer-backdrop');

  if (!openBtn || !drawer || !backdrop) return;

  const openDrawer = () => {
    drawer.classList.add('is-open');
    backdrop.classList.add('is-open');
    openBtn.classList.add('is-open');
    document.body.classList.add('drawer-locked');
    drawer.setAttribute('aria-hidden', 'false');
    openBtn.setAttribute('aria-expanded', 'true');
  };

  const closeDrawer = () => {
    drawer.classList.remove('is-open');
    backdrop.classList.remove('is-open');
    openBtn.classList.remove('is-open');
    document.body.classList.remove('drawer-locked');
    drawer.setAttribute('aria-hidden', 'true');
    openBtn.setAttribute('aria-expanded', 'false');
  };

  const toggleDrawer = () => {
    if (drawer.classList.contains('is-open')) {
      closeDrawer();
    } else {
      openDrawer();
    }
  };

  openBtn.addEventListener('click', toggleDrawer);
  closeBtn?.addEventListener('click', closeDrawer);
  backdrop.addEventListener('click', closeDrawer);
  drawer.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeDrawer));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('is-open')) {
      closeDrawer();
    }
  });
}

function renderFooter(settings) {
  const footerContainer = document.getElementById('app-footer');
  if (!footerContainer) return;

  const year = new Date().getFullYear();
  const waHref = buildWhatsAppUrl(
    settings.whatsappNumero,
    `Ciao ${SITE_CONFIG.shopName}, vorrei chiedere informazioni.`
  );

  footerContainer.innerHTML = `
    <footer class="site-footer">
      <div class="container footer-grid">
        <div>
          <h2 class="footer-title">${escapeHtml(SITE_CONFIG.shopName)}</h2>
          <p style="font-size: var(--text-sm); margin-bottom: 0.85rem;">
            ${escapeHtml(SITE_CONFIG.tagline)}
          </p>
          <ul class="footer-list">
            <li><strong>Indirizzo:</strong> ${escapeHtml(settings.indirizzo)}</li>
            <li><strong>Orari:</strong> ${escapeHtml(settings.orari)}</li>
            <li><strong>Telefono / WA:</strong> <a href="${waHref}" target="_blank" rel="noopener noreferrer">${escapeHtml(settings.telefonoDisplay)}</a></li>
          </ul>
        </div>

        <div>
          <h2 class="footer-title">Navigazione</h2>
          <ul class="footer-list">
            <li><a href="./index.html">Home</a></li>
            <li><a href="./catalogo.html">Catalogo Completo</a></li>
            <li><a href="./catalogo.html?cat=omaggi-cimiteriali">Omaggi Cimiteriali</a></li>
            <li><a href="./catalogo.html?cat=omaggi-funebri">Omaggi Funebri</a></li>
            <li><a href="./index.html#mazzo-su-misura">Chiedi un Mazzo su Misura</a></li>
            <li><a href="./contatti.html">Dove Siamo e Consegne</a></li>
          </ul>
        </div>

        <div>
          <h2 class="footer-title">Ricorrenze & Avvisi</h2>
          <p style="font-size: var(--text-sm);">
            Lascia la tua email per ricevere un promemoria prima di Ognissanti, Festa della Mamma o arrivi stagionali. Zero spam.
          </p>
          <form class="footer-newsletter" id="footer-newsletter-form" novalidate>
            <input type="text" name="nome" placeholder="Il tuo nome" required aria-label="Il tuo nome" />
            <div class="footer-newsletter__row">
              <input type="email" name="email" placeholder="La tua email" required aria-label="La tua email" />
              <button type="submit" class="btn btn-whatsapp">Iscriviti</button>
            </div>
            <label style="display: flex; align-items: flex-start; gap: 0.45rem; font-size: 0.75rem; opacity: 0.85; cursor: pointer;">
              <input type="checkbox" name="consenso" required style="margin-top: 2px;" />
              <span>Acconsento a ricevere comunicazioni dal negozio (cancellabile in qualsiasi momento).</span>
            </label>
          </form>
        </div>
      </div>

      <div class="container footer-bottom">
        <span>© ${year} ${escapeHtml(SITE_CONFIG.shopName)} — Tutti i diritti riservati.</span>
        <a href="./admin.html" style="opacity: 0.65;">Area Riservata</a>
      </div>
    </footer>
  `;

  setupNewsletterForm();
}

function setupNewsletterForm() {
  const form = document.getElementById('footer-newsletter-form');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector('button[type="submit"]');
    const nome = form.nome.value.trim();
    const email = form.email.value.trim().toLowerCase();
    const consenso = form.consenso.checked;

    if (!nome || !email || !email.includes('@')) {
      showToast('Inserisci nome e un indirizzo email valido.', 'error');
      return;
    }
    if (!consenso) {
      showToast('Spunta la casella di consenso per iscriverti.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Invio...';

    try {
      // limit(1): le regole Firestore permettono la lettura pubblica
      // della lista iscritti solo con limite <= 1 (controllo duplicati).
      const q = query(collection(db, 'iscritti'), where('email', '==', email), limit(1));
      const existing = await getDocs(q);

      if (!existing.empty) {
        showToast('Questa email è già iscritta agli avvisi!');
        form.reset();
        return;
      }

      await addDoc(collection(db, 'iscritti'), {
        nome,
        email,
        consenso: true,
        attivo: true,
        createdAt: serverTimestamp()
      });

      showToast('Iscrizione completata! Grazie.');
      form.reset();
    } catch (err) {
      console.error('Errore iscrizione newsletter:', err);
      showToast('Errore durante l’iscrizione. Riprova più tardi.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Iscriviti';
    }
  });
}

async function loadDynamicSiteSettings() {
  try {
    const snap = await getDoc(doc(db, 'settings', 'site'));
    if (snap.exists()) {
      currentSiteSettings = { ...currentSiteSettings, ...snap.data() };
    }
  } catch (err) {
    console.warn('Uso impostazioni di fallback:', err.message);
  }
  return currentSiteSettings;
}

async function trackDailyVisit() {
  try {
    if (localStorage.getItem(SITE_CONFIG.storageKeys.adminFlag) === 'true') return;

    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const monthKey = todayKey.slice(0, 7);
    const pageName = window.location.pathname.split('/').pop() || 'index.html';

    const lastTracked = localStorage.getItem(SITE_CONFIG.storageKeys.analyticsDate);
    if (lastTracked === todayKey) return;

    const statsRef = doc(db, 'analytics', 'summary');
    await setDoc(
      statsRef,
      {
        totaleVisite: increment(1),
        [`mesi.${monthKey}`]: increment(1),
        [`giorni.${todayKey}`]: increment(1),
        [`pagine.${pageName.replace('.', '_')}`]: increment(1),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    localStorage.setItem(SITE_CONFIG.storageKeys.analyticsDate, todayKey);
  } catch (err) {
    console.debug('Analytics skip:', err.message);
  }
}

export async function initLayout() {
  renderHeader(currentSiteSettings);
  renderFooter(currentSiteSettings);

  const settings = await loadDynamicSiteSettings();
  renderHeader(settings);
  renderFooter(settings);

  document.dispatchEvent(new CustomEvent('siteSettingsReady', { detail: settings }));
  trackDailyVisit();

  return settings;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('app-header') || document.getElementById('app-footer')) {
      initLayout();
    }
  });
} else if (document.getElementById('app-header') || document.getElementById('app-footer')) {
  initLayout();
}