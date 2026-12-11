/* ==========================================================================
   DITELO CON I FIORI — Logica Pagina Catalogo
   - Scarica tutti i prodotti da Firestore
   - Filtra istantaneamente per categoria (anche da ?cat=...) e testo di ricerca
   ========================================================================== */

import {
  collection,
  getDocs,
  orderBy,
  query
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

import { db } from './firebase-config.js';
import { SITE_CONFIG } from './config.js';
import { addToCart } from './cart.js';
import {
  normalizeDriveUrl,
  attachAllImageFallbacks,
  formatPrice,
  escapeHtml
} from './utils.js';

let allProducts = [];
let activeCategory = 'all';
let searchTerm = '';

/**
 * Legge eventuale filtro categoria passato nell'URL (?cat=omaggi-cimiteriali).
 */
function readInitialCategoryFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const cat = params.get('cat');
  if (cat && (cat === 'all' || SITE_CONFIG.categories[cat])) {
    activeCategory = cat;
  }
  updateActivePillUI();
}

function updateActivePillUI() {
  document.querySelectorAll('.filter-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.category === activeCategory);
  });
}

/**
 * Scarica il catalogo completo da Firestore.
 */
async function fetchCatalogProducts() {
  const grid = document.getElementById('catalogo-grid');
  try {
    let snap;
    try {
      const q = query(collection(db, 'creazioni'), orderBy('createdAt', 'desc'));
      snap = await getDocs(q);
    } catch {
      // Fallback nel caso manchi l'indice o createdAt su alcuni documenti
      snap = await getDocs(collection(db, 'creazioni'));
    }

    allProducts = snap.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data()
    }));

    renderFilteredProducts();
  } catch (err) {
    console.error('Errore caricamento catalogo:', err);
    if (grid) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <p>Impossibile caricare il catalogo al momento. Riprova tra qualche istante.</p>
        </div>
      `;
    }
  }
}

/**
 * Filtra e renderizza le card nel DOM.
 */
function renderFilteredProducts() {
  const grid = document.getElementById('catalogo-grid');
  const countEl = document.getElementById('catalog-count');
  if (!grid) return;

  const normalizedQuery = searchTerm.toLowerCase().trim();

  const filtered = allProducts.filter((item) => {
    const matchesCategory = activeCategory === 'all' || item.categoria === activeCategory;
    if (!matchesCategory) return false;

    if (!normalizedQuery) return true;

    const haystack = [
      item.titolo,
      item.descrizione,
      SITE_CONFIG.categories[item.categoria] || '',
      item.etichetta || ''
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });

  if (countEl) {
    countEl.textContent =
      filtered.length === 1
        ? '1 composizione trovata'
        : `${filtered.length} composizioni disponibili`;
  }

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p style="margin-bottom: 1rem;">Nessuna composizione corrisponde ai filtri selezionati.</p>
        <button type="button" class="btn btn-outline btn-sm" id="reset-filters-btn">Mostra tutto il catalogo</button>
      </div>
    `;
    document.getElementById('reset-filters-btn')?.addEventListener('click', () => {
      activeCategory = 'all';
      searchTerm = '';
      const searchInput = document.getElementById('catalog-search-input');
      if (searchInput) searchInput.value = '';
      updateActivePillUI();
      renderFilteredProducts();
    });
    return;
  }

  grid.innerHTML = filtered
    .map((item) => {
      const catLabel = SITE_CONFIG.categories[item.categoria] || 'Composizione';
      const imgUrl = normalizeDriveUrl(item.copertina, 'w800');
      const badgeText =
        item.etichetta || (item.disponibile === false ? 'Su Ordinazione' : 'Fiori Freschi');

      return `
        <article class="product-card">
          <a href="./dettaglio.html?id=${encodeURIComponent(item.id)}" class="product-card__media">
            <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.titolo)}" loading="lazy" />
            <span class="badge badge-surface product-card__badge">${escapeHtml(badgeText)}</span>
          </a>
          <div class="product-card__body">
            <span class="product-card__category">${escapeHtml(catLabel)}</span>
            <h2 class="product-card__title">
              <a href="./dettaglio.html?id=${encodeURIComponent(item.id)}">${escapeHtml(item.titolo)}</a>
            </h2>
            <p class="product-card__desc">${escapeHtml(item.descrizione || '')}</p>
            <div class="product-card__footer">
              <span class="product-card__price"><small>da </small>${formatPrice(item.prezzoBase)}</span>
              <div class="product-card__actions">
                <button type="button" class="btn btn-primary btn-sm" data-add-cart="${escapeHtml(item.id)}">Aggiungi</button>
                <a href="./dettaglio.html?id=${encodeURIComponent(item.id)}" class="btn btn-outline btn-sm">Dettagli</a>
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  attachAllImageFallbacks(grid);
}

/**
 * Collega gli event listener ai pulsanti filtro e al campo di ricerca.
 */
function setupCatalogControls() {
  document.querySelectorAll('.filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.category || 'all';
      updateActivePillUI();
      renderFilteredProducts();
    });
  });

  const searchInput = document.getElementById('catalog-search-input');
  searchInput?.addEventListener('input', (e) => {
    searchTerm = e.target.value;
    renderFilteredProducts();
  });

  // Aggiungi al carrello (prezzo base; la variante si sceglie nel dettaglio)
  document.getElementById('catalogo-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add-cart]');
    if (!btn) return;
    const item = allProducts.find((p) => p.id === btn.dataset.addCart);
    if (item) {
      addToCart({
        id: item.id,
        codiceProdotto: item.codiceProdotto || '',
        titolo: item.titolo,
        prezzo: item.prezzoBase,
        copertina: item.copertina
      });
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  readInitialCategoryFromUrl();
  setupCatalogControls();
  fetchCatalogProducts();
});