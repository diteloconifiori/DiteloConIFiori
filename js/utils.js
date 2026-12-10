/* ==========================================================================
   DITELO CON I FIORI — Utility Condivise (Immagini, Drive, WhatsApp, UI)
   ========================================================================== */

import { SITE_CONFIG } from './config.js';

/**
 * Converte qualsiasi link di condivisione Google Drive in un URL diretto
 * compatibile con il tag <img> tramite endpoint thumbnail ad alta risoluzione.
 */
export function normalizeDriveUrl(url, size = 'w1600') {
  if (!url || typeof url !== 'string') return SITE_CONFIG.placeholderImg;
  const trimmed = url.trim();
  if (!trimmed) return SITE_CONFIG.placeholderImg;

  // Se è già un URL thumbnail o un asset locale/data URL, restituiscilo
  if (
    trimmed.startsWith('./') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:') ||
    trimmed.includes('drive.google.com/thumbnail')
  ) {
    return trimmed;
  }

  // Estrae l'ID file da /file/d/<ID>/view o ?id=<ID>
  const filePathMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  const queryIdMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  const fileId = filePathMatch?.[1] || queryIdMatch?.[1];

  if (fileId) {
    return `https://drive.google.com/thumbnail?id=${fileId}&sz=${size}`;
  }

  return trimmed;
}

/**
 * Applica un fallback automatico sicuro alle immagini per evitare icone rotte.
 */
export function attachImageFallback(imgElement, fallbackUrl = SITE_CONFIG.placeholderImg) {
  if (!imgElement) return;
  imgElement.addEventListener(
    'error',
    () => {
      if (imgElement.dataset.fallbackApplied === 'true') return;
      imgElement.dataset.fallbackApplied = 'true';
      imgElement.src = fallbackUrl;
    },
    { once: true }
  );
}

/**
 * Attiva il fallback automatico su tutte le immagini dentro un contenitore.
 */
export function attachAllImageFallbacks(root = document) {
  root.querySelectorAll('img').forEach((img) => attachImageFallback(img));
}

/**
 * Comprime e ridimensiona un'immagine lato client tramite <canvas>
 * prima dell'invio a Google Apps Script (riduce banda e tempi di upload).
 */
export function compressImage(file, maxDimension = 1600, quality = 0.85) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Seleziona un file immagine valido.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Errore nella lettura del file.'));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Impossibile decodificare l’immagine.'));
      img.onload = () => {
        let { width, height } = img;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.split(',')[1];
        const safeName = file.name.replace(/\.[^/.]+$/, '') + '.jpg';

        resolve({
          base64,
          mimeType: 'image/jpeg',
          fileName: safeName,
          previewUrl: dataUrl
        });
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Formatta un numero in Euro (es. 25 -> "€ 25,00")
 */
export function formatPrice(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return 'Su richiesta';
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR'
  }).format(num);
}

/**
 * Costruisce un link wa.me valido normalizzando i numeri italiani.
 */
export function buildWhatsAppUrl(phone, message = '') {
  let clean = String(phone || SITE_CONFIG.defaultWhatsApp).replace(/\D/g, '');
  if (clean.startsWith('00')) {
    clean = clean.slice(2);
  } else if (clean.length === 10 && clean.startsWith('3')) {
    clean = '39' + clean;
  }
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${clean}${encoded ? `?text=${encoded}` : ''}`;
}

/**
 * Escape HTML per prevenire XSS quando si iniettano testi da Firestore.
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Mostra una notifica toast non invasiva in basso a destra.
 */
export function showToast(message, type = 'default', duration = 3500) {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast ${type === 'error' ? 'error' : ''}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 200ms ease';
    setTimeout(() => toast.remove(), 220);
  }, duration);
}