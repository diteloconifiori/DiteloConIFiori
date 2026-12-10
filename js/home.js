/* ==========================================================================
   DITELO CON I FIORI — Logica Homepage
   - Carica fino a 4 proposte in evidenza da Firestore
   - Gestisce l'invio del form "Mazzo su Misura" (compressione foto -> Drive -> Firestore)
   ========================================================================== */

import {
  collection,
  query,
  where,
  limit,
  getDocs,
  addDoc,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

import { db } from './firebase-config.js';
import { SITE_CONFIG } from './config.js';
import {
  normalizeDriveUrl,
  attachImageFallback,
  attachAllImageFallbacks,
  compressImage,
  formatPrice,
  escapeHtml,
  showToast
} from './utils.js';

let selectedCompressedImage = null;

/**
 * Carica i prodotti in evidenza per la vetrina homepage.
 */
async function loadFeaturedProducts() {
  const grid = document.getElementById('featured-grid');
  if (!grid) return;

  try {
    // Prima prova a prendere i prodotti contrassegnati con inEvidenza == true
    let q = query(
      collection(db, 'creazioni'),
      where('inEvidenza', '==', true),
      limit(4)
    );
    let snap = await getDocs(q);

    // Fallback: se non ce ne sono, prende i primi 4 disponibili dal catalogo
    if (snap.empty) {
      q = query(collection(db, 'creazioni'), limit(4));
      snap = await getDocs(q);
    }

    if (snap.empty) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <p>Il catalogo è in aggiornamento. Nel frattempo puoi scriverci su WhatsApp o richiederci un mazzo su misura qui sotto!</p>
        </div>
      `;
      return;
    }

    const cardsHtml = snap.docs
      .map((docSnap) => {
        const item = docSnap.data();
        const catLabel = SITE_CONFIG.categories[item.categoria] || 'Composizione';
        const imgUrl = normalizeDriveUrl(item.copertina, 'w800');
        const badgeText = item.etichetta || (item.disponibile === false ? 'Su Ordinazione' : 'Fiori Freschi');

        return `
          <article class="product-card">
            <a href="./dettaglio.html?id=${encodeURIComponent(docSnap.id)}" class="product-card__media">
              <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.titolo)}" loading="lazy" />
              <span class="badge badge-surface product-card__badge">${escapeHtml(badgeText)}</span>
            </a>
            <div class="product-card__body">
              <span class="product-card__category">${escapeHtml(catLabel)}</span>
              <h3 class="product-card__title">
                <a href="./dettaglio.html?id=${encodeURIComponent(docSnap.id)}">${escapeHtml(item.titolo)}</a>
              </h3>
              <p class="product-card__desc">${escapeHtml(item.descrizione || '')}</p>
              <div class="product-card__footer">
                <span class="product-card__price"><small>da </small>${formatPrice(item.prezzoBase)}</span>
                <a href="./dettaglio.html?id=${encodeURIComponent(docSnap.id)}" class="btn btn-outline btn-sm">Dettagli</a>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    grid.innerHTML = cardsHtml;
    attachAllImageFallbacks(grid);
  } catch (err) {
    console.error('Errore caricamento vetrina:', err);
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p>Impossibile caricare le proposte al momento. Riprova tra qualche istante.</p>
      </div>
    `;
  }
}

/**
 * Configura l'input immagine con anteprima immediata e compressione client-side.
 */
function setupPhotoUploadPreview() {
  const fileInput = document.getElementById('req-foto');
  const previewBox = document.getElementById('upload-preview-box');
  const previewImg = document.getElementById('upload-preview-img');
  const removeBtn = document.getElementById('upload-remove-btn');
  const labelText = document.getElementById('upload-label-text');

  if (!fileInput) return;

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      labelText.textContent = 'Ottimizzazione immagine in corso...';
      selectedCompressedImage = await compressImage(file, 1200, 0.8);
      previewImg.src = selectedCompressedImage.previewUrl;
      previewBox.classList.remove('hidden');
      labelText.textContent = 'Foto selezionata: ' + selectedCompressedImage.fileName;
    } catch (err) {
      selectedCompressedImage = null;
      fileInput.value = '';
      labelText.textContent = 'Tocca qui per scegliere un’immagine dalla galleria';
      showToast(err.message || 'Errore nella selezione della foto.', 'error');
    }
  });

  removeBtn?.addEventListener('click', () => {
    selectedCompressedImage = null;
    fileInput.value = '';
    previewImg.src = '';
    previewBox.classList.add('hidden');
    labelText.textContent = 'Tocca qui per scegliere un’immagine dalla galleria';
  });
}

/**
 * Gestisce l'invio della richiesta personalizzata ("Mazzo su Misura").
 */
function setupCustomBouquetForm() {
  const form = document.getElementById('custom-bouquet-form');
  if (!form) return;

  const submitBtn = document.getElementById('req-submit-btn');
  const feedbackBox = document.getElementById('custom-form-feedback');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    feedbackBox.classList.add('hidden');

    // Protezione honeypot anti-spam
    if (form.website && form.website.value.trim() !== '') {
      return;
    }

    const nomeCliente = form.nomeCliente.value.trim();
    const telefono = form.telefono.value.trim();
    const descrizione = form.descrizione.value.trim();

    if (nomeCliente.length < 2) {
      showFormFeedback(feedbackBox, 'Inserisci il tuo nome.', 'error');
      return;
    }
    if (telefono.replace(/\D/g, '').length < 6) {
      showFormFeedback(feedbackBox, 'Inserisci un numero WhatsApp valido per poterti ricontattare.', 'error');
      return;
    }
    if (descrizione.length < 5) {
      showFormFeedback(feedbackBox, 'Descrivi brevemente che tipo di mazzo o composizione vorresti.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Invio richiesta in corso...';

    try {
      let uploadedImageUrl = '';

      // Se l'endpoint Apps Script è configurato, invia foto (se presente) + notifica email al fioraio
      const hasValidEndpoint =
        SITE_CONFIG.appsScriptUrl && !SITE_CONFIG.appsScriptUrl.includes('INSERISCI_QUI');

      if (hasValidEndpoint) {
        const response = await fetch(SITE_CONFIG.appsScriptUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'publicUploadRequest',
            nomeCliente,
            telefono,
            descrizione,
            base64: selectedCompressedImage?.base64 || '',
            mimeType: selectedCompressedImage?.mimeType || 'image/jpeg',
            fileName: selectedCompressedImage?.fileName || ''
          })
        });

        const result = await response.json();
        if (!result.ok) {
          throw new Error(result.error || 'Errore durante il caricamento della foto.');
        }
        uploadedImageUrl = result.url || '';
      } else if (selectedCompressedImage) {
        throw new Error('Configura l’URL di Google Apps Script in js/config.js per caricare le immagini.');
      }

      // Salva la richiesta su Firestore (stato iniziale: 'in_attesa')
      await addDoc(collection(db, 'richieste_personalizzate'), {
        nomeCliente,
        telefono,
        descrizione,
        immagineUrl: uploadedImageUrl,
        stato: 'in_attesa',
        noteAdmin: '',
        createdAt: serverTimestamp()
      });

      // Reset form e anteprima
      form.reset();
      selectedCompressedImage = null;
      document.getElementById('upload-preview-box')?.classList.add('hidden');
      document.getElementById('upload-label-text').textContent =
        'Tocca qui per scegliere un’immagine dalla galleria';

      showFormFeedback(
        feedbackBox,
        'Richiesta inviata! Il fioraio la valuterà al più presto e ti risponderà direttamente su WhatsApp.',
        'success'
      );
      showToast('Richiesta inviata con successo!');
    } catch (err) {
      console.error('Errore invio richiesta personalizzata:', err);
      showFormFeedback(
        feedbackBox,
        err.message || 'Si è verificato un errore durante l’invio. Riprova o scrivici su WhatsApp.',
        'error'
      );
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Invia Richiesta al Fioraio';
    }
  });
}

function showFormFeedback(el, message, type) {
  if (!el) return;
  el.textContent = message;
  el.className = `form-feedback ${type}`;
}

document.addEventListener('DOMContentLoaded', () => {
  attachImageFallback(document.getElementById('hero-main-img'));
  loadFeaturedProducts();
  setupPhotoUploadPreview();
  setupCustomBouquetForm();
});