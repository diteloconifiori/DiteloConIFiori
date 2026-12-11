/* ==========================================================================
   DITELO CON I FIORI — Logica Scheda Singolo Prodotto (dettaglio.html?id=...)
   ========================================================================== */

import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

import { db } from './firebase-config.js';
import { SITE_CONFIG } from './config.js';
import { currentSiteSettings } from './layout.js';
import { addToCart } from './cart.js';
import {
  normalizeDriveUrl,
  attachImageFallback,
  formatPrice,
  buildWhatsAppUrl,
  escapeHtml
} from './utils.js';

let productData = null;
let selectedVariant = null;

/**
 * Aggiorna il link WhatsApp precompilato in base al prodotto e alla variante scelta.
 */
function updateWhatsAppOrderLink() {
  const waBtn = document.getElementById('detail-wa-btn');
  if (!waBtn || !productData) return;

  const variantPart = selectedVariant
    ? ` (formato ${selectedVariant.nome} — ${formatPrice(selectedVariant.prezzo)})`
    : ` (${formatPrice(productData.prezzoBase)})`;

  const codePart = productData.codiceProdotto ? ` [${productData.codiceProdotto}]` : '';
  const message =
    `Ciao ${SITE_CONFIG.shopName}! Vorrei ordinare la composizione ` +
    `"${productData.titolo}"${codePart}${variantPart}. ` +
    `È disponibile per il ritiro o la consegna?`;

  waBtn.href = buildWhatsAppUrl(currentSiteSettings.whatsappNumero, message);
}

/**
 * Popola la galleria immagini (copertina + eventuali foto extra in galleria).
 */
function renderGallery(data) {
  const mainImg = document.getElementById('detail-main-img');
  const thumbsContainer = document.getElementById('detail-thumbs');

  const rawImages = [data.copertina, ...(Array.isArray(data.galleria) ? data.galleria : [])]
    .filter(Boolean)
    .map((url) => normalizeDriveUrl(url, 'w1600'));

  const uniqueImages = [...new Set(rawImages)];
  const primarySrc = uniqueImages[0] || SITE_CONFIG.placeholderImg;

  mainImg.src = primarySrc;
  mainImg.alt = data.titolo || 'Composizione floreale';
  attachImageFallback(mainImg);

  if (uniqueImages.length > 1) {
    thumbsContainer.classList.remove('hidden');
    thumbsContainer.innerHTML = uniqueImages
      .map(
        (src, idx) => `
          <button
            type="button"
            class="detail-thumb ${idx === 0 ? 'active' : ''}"
            data-src="${escapeHtml(src)}"
            aria-label="Mostra foto ${idx + 1}"
          >
            <img src="${escapeHtml(src)}" alt="" />
          </button>
        `
      )
      .join('');

    thumbsContainer.querySelectorAll('.detail-thumb').forEach((btn) => {
      attachImageFallback(btn.querySelector('img'));
      btn.addEventListener('click', () => {
        mainImg.dataset.fallbackApplied = 'false';
        mainImg.src = btn.dataset.src;
        thumbsContainer.querySelectorAll('.detail-thumb').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
  }
}

/**
 * Popola le varianti di dimensione/prezzo se configurate in Firestore.
 */
function renderVariants(data) {
  const variantsBox = document.getElementById('detail-variants-box');
  const variantsList = document.getElementById('detail-variants-list');
  const priceEl = document.getElementById('detail-price');

  const varianti = Array.isArray(data.varianti)
    ? data.varianti.filter((v) => v && v.nome && v.prezzo !== undefined)
    : [];

  if (varianti.length === 0) {
    selectedVariant = null;
    priceEl.textContent = formatPrice(data.prezzoBase);
    variantsBox.classList.add('hidden');
    return;
  }

  selectedVariant = varianti[0];
  priceEl.textContent = formatPrice(selectedVariant.prezzo);
  variantsBox.classList.remove('hidden');

  variantsList.innerHTML = varianti
    .map(
      (v, idx) => `
        <button
          type="button"
          class="variant-pill ${idx === 0 ? 'selected' : ''}"
          data-index="${idx}"
          role="radio"
          aria-checked="${idx === 0 ? 'true' : 'false'}"
        >
          ${escapeHtml(v.nome)} (${formatPrice(v.prezzo)})
        </button>
      `
    )
    .join('');

  variantsList.querySelectorAll('.variant-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.index);
      selectedVariant = varianti[idx];
      priceEl.textContent = formatPrice(selectedVariant.prezzo);

      variantsList.querySelectorAll('.variant-pill').forEach((b) => {
        b.classList.remove('selected');
        b.setAttribute('aria-checked', 'false');
      });
      btn.classList.add('selected');
      btn.setAttribute('aria-checked', 'true');

      updateWhatsAppOrderLink();
    });
  });
}

/**
 * Carica il singolo documento prodotto dal parametro ?id= dell'URL.
 */
async function initProductDetail() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');

  if (!id) {
    window.location.replace('./catalogo.html');
    return;
  }

  try {
    const snap = await getDoc(doc(db, 'creazioni', id));
    if (!snap.exists()) {
      window.location.replace('./catalogo.html');
      return;
    }

    productData = { id: snap.id, ...snap.data() };

    const catLabel = SITE_CONFIG.categories[productData.categoria] || 'Composizione';
    const statusText =
      productData.etichetta || (productData.disponibile === false ? 'Su Ordinazione' : 'Fiori Freschi');

    document.title = `${productData.titolo} | ${SITE_CONFIG.shopName}`;
    document.getElementById('breadcrumb-current').textContent = productData.titolo;
    document.getElementById('detail-category-badge').textContent = catLabel;
    document.getElementById('detail-status-badge').textContent = statusText;
    document.getElementById('detail-title').textContent = productData.titolo;
    document.getElementById('detail-code').textContent = productData.codiceProdotto
      ? `Codice prodotto: ${productData.codiceProdotto}`
      : '';
    document.getElementById('detail-desc').textContent =
      productData.descrizione || 'Composizione artigianale realizzata con fiori freschi selezionati.';

    renderGallery(productData);
    renderVariants(productData);
    updateWhatsAppOrderLink();

    document.getElementById('detail-skeleton').classList.add('hidden');
    document.getElementById('product-detail-view').classList.remove('hidden');
  } catch (err) {
    console.error('Errore caricamento dettaglio prodotto:', err);
    window.location.replace('./catalogo.html');
  }
}

document.addEventListener('siteSettingsReady', updateWhatsAppOrderLink);
document.addEventListener('DOMContentLoaded', () => {
  initProductDetail();

  // Aggiungi al carrello con la variante scelta (o prezzo base)
  document.getElementById('detail-add-cart-btn')?.addEventListener('click', () => {
    if (!productData) return;
    addToCart({
      id: productData.id,
      codiceProdotto: productData.codiceProdotto || '',
      titolo: productData.titolo,
      variante: selectedVariant ? selectedVariant.nome : '',
      prezzo: selectedVariant ? selectedVariant.prezzo : productData.prezzoBase,
      copertina: productData.copertina
    });
  });
});