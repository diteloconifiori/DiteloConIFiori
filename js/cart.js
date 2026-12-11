/* ==========================================================================
   DITELO CON I FIORI — Carrello
   - Prodotti salvati in localStorage: restano anche ricaricando la pagina
   - Icona con numeretto nell'header e pannello laterale (markup in layout.js)
   - Ordine finale via WhatsApp con elenco prodotti e totale
   ========================================================================== */

import { SITE_CONFIG } from './config.js';
import {
  attachAllImageFallbacks,
  buildWhatsAppUrl,
  escapeHtml,
  formatPrice,
  normalizeDriveUrl,
  showToast
} from './utils.js';

const STORAGE_KEY = 'dcf_carrello_v1';

// Numero WhatsApp del negozio: layout.js passa quello aggiornato da
// Firestore (settings/site); il default di config è il ripiego.
let getWhatsAppNumber = () => SITE_CONFIG.defaultWhatsApp;

function readCart() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const items = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(items)) return [];
    return items.filter((i) => i && i.id && Number(i.quantita) > 0);
  } catch {
    return [];
  }
}

function writeCart(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // localStorage non disponibile: il carrello resta solo per questa pagina
  }
}

export function getCartItems() {
  return readCart();
}

export function getCartCount() {
  return readCart().reduce((sum, i) => sum + Number(i.quantita || 0), 0);
}

export function getCartTotal() {
  return readCart().reduce((sum, i) => sum + Number(i.prezzo || 0) * Number(i.quantita || 0), 0);
}

/**
 * Aggiunge un prodotto al carrello. Stesso prodotto + stessa variante
 * aumenta la quantità invece di creare una riga doppia.
 */
export function addToCart({ id, codiceProdotto = '', titolo, variante = '', prezzo, copertina = '' }) {
  const items = readCart();
  const chiave = `${id}|${variante}`;
  const existing = items.find((i) => i.chiave === chiave);
  if (existing) {
    existing.quantita = Number(existing.quantita) + 1;
    if (!existing.codiceProdotto && codiceProdotto) existing.codiceProdotto = codiceProdotto;
  } else {
    items.push({
      chiave,
      id,
      codiceProdotto,
      titolo: titolo || 'Composizione',
      variante,
      prezzo: Number(prezzo) || 0,
      quantita: 1,
      copertina: copertina || ''
    });
  }
  writeCart(items);
  renderCart();
  showToast(`Aggiunto al carrello: ${titolo}`);
}

function changeQuantity(chiave, delta) {
  const items = readCart()
    .map((i) => (i.chiave === chiave ? { ...i, quantita: Number(i.quantita) + delta } : i))
    .filter((i) => i.quantita > 0);
  writeCart(items);
  renderCart();
}

function removeFromCart(chiave) {
  writeCart(readCart().filter((i) => i.chiave !== chiave));
  renderCart();
}

function clearCart() {
  writeCart([]);
  renderCart();
}

function updateBadge() {
  const count = getCartCount();
  document.querySelectorAll('[data-cart-count]').forEach((badge) => {
    badge.textContent = count;
    badge.classList.toggle('hidden', count === 0);
  });
  const btn = document.getElementById('cart-open-btn');
  if (btn) {
    btn.setAttribute(
      'aria-label',
      count > 0 ? `Apri carrello, ${count} prodott${count === 1 ? 'o' : 'i'}` : 'Apri carrello'
    );
  }
}

function buildCheckoutUrl() {
  const lines = readCart().map((i) => {
    const codePart = i.codiceProdotto ? ` [${i.codiceProdotto}]` : '';
    const variantPart = i.variante ? ` (formato ${i.variante})` : '';
    return `• ${i.quantita} × ${i.titolo}${codePart}${variantPart} — ${formatPrice(i.prezzo * i.quantita)}`;
  });
  const message =
    `Ciao ${SITE_CONFIG.shopName}! Vorrei ordinare:\n` +
    `${lines.join('\n')}\n` +
    `Totale: ${formatPrice(getCartTotal())}\n` +
    `È disponibile per il ritiro o la consegna?`;
  return buildWhatsAppUrl(getWhatsAppNumber(), message);
}

function renderCart() {
  updateBadge();

  const body = document.getElementById('cart-drawer-body');
  const footer = document.getElementById('cart-drawer-footer');
  if (!body || !footer) return;

  const items = readCart();

  if (items.length === 0) {
    body.innerHTML = `
      <div class="cart-empty">
        <p>Il carrello è vuoto.</p>
        <a href="./catalogo.html" class="btn btn-outline btn-sm">Vai al catalogo</a>
      </div>
    `;
    footer.innerHTML = '';
    return;
  }

  body.innerHTML = items
    .map(
      (i) => `
        <div class="cart-item">
          <img class="cart-item__img" src="${escapeHtml(normalizeDriveUrl(i.copertina, 'w200'))}" alt="" />
          <div class="cart-item__info">
            <strong>${escapeHtml(i.titolo)}</strong>
            ${i.codiceProdotto ? `<span class="cart-item__variant">${escapeHtml(i.codiceProdotto)}</span>` : ''}
            ${i.variante ? `<span class="cart-item__variant">Formato ${escapeHtml(i.variante)}</span>` : ''}
            <span class="cart-item__price">${formatPrice(i.prezzo * i.quantita)}</span>
            <div class="cart-item__qty">
              <button type="button" data-cart-dec="${escapeHtml(i.chiave)}" aria-label="Riduci quantità">−</button>
              <span>${i.quantita}</span>
              <button type="button" data-cart-inc="${escapeHtml(i.chiave)}" aria-label="Aumenta quantità">+</button>
              <button type="button" class="cart-item__remove" data-cart-remove="${escapeHtml(i.chiave)}">Rimuovi</button>
            </div>
          </div>
        </div>
      `
    )
    .join('');
  attachAllImageFallbacks(body);

  footer.innerHTML = `
    <div class="cart-total"><span>Totale</span><strong>${formatPrice(getCartTotal())}</strong></div>
    <a href="${buildCheckoutUrl()}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-block">Ordina su WhatsApp</a>
    <button type="button" class="cart-clear-btn" id="cart-clear-btn">Svuota carrello</button>
  `;
}

export function openCart() {
  renderCart();
  document.getElementById('cart-drawer')?.classList.add('is-open');
  document.getElementById('cart-backdrop')?.classList.add('is-open');
  document.getElementById('cart-drawer')?.setAttribute('aria-hidden', 'false');
  document.body.classList.add('drawer-locked');
}

export function closeCart() {
  document.getElementById('cart-drawer')?.classList.remove('is-open');
  document.getElementById('cart-backdrop')?.classList.remove('is-open');
  document.getElementById('cart-drawer')?.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('drawer-locked');
}

/**
 * Collega icona header e pannello carrello. layout.js la richiama a ogni
 * renderHeader (l'header viene rigenerato dopo il caricamento impostazioni):
 * i listener vanno sugli elementi nuovi, quelli vecchi spariscono con l'HTML.
 */
export function initCart(options = {}) {
  if (options.getWhatsAppNumber) getWhatsAppNumber = options.getWhatsAppNumber;

  const openBtn = document.getElementById('cart-open-btn');
  const closeBtn = document.getElementById('cart-close-btn');
  const backdrop = document.getElementById('cart-backdrop');
  const drawer = document.getElementById('cart-drawer');
  if (!openBtn || !drawer) return;

  openBtn.addEventListener('click', openCart);
  closeBtn?.addEventListener('click', closeCart);
  backdrop?.addEventListener('click', closeCart);

  drawer.addEventListener('click', (e) => {
    const inc = e.target.closest('[data-cart-inc]');
    const dec = e.target.closest('[data-cart-dec]');
    const rem = e.target.closest('[data-cart-remove]');
    if (inc) changeQuantity(inc.dataset.cartInc, 1);
    else if (dec) changeQuantity(dec.dataset.cartDec, -1);
    else if (rem) removeFromCart(rem.dataset.cartRemove);
    else if (e.target.closest('#cart-clear-btn')) clearCart();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('is-open')) closeCart();
  });

  renderCart();
}
