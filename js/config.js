/* ==========================================================================
   DITELO CON I FIORI — Configurazione Centrale del Sito
   Modifica qui i dati principali: si aggiornano su tutte le pagine.
   ========================================================================== */

export const SITE_CONFIG = {
  // Identità Negozio
  shopName: 'Ditelo con i Fiori',
  tagline: 'Fiori freschi, composizioni durature e omaggi curati con rispetto.',
  shortLocation: 'A 50 metri dall’ingresso del Cimitero Comunale',

  // Contatti & Indirizzo di Default (sovrascrivibili da Admin in settings/site)
  // Contatti del proprietario Antonio
  defaultWhatsApp: '393517515445', // Formato internazionale senza + (+39 351 751 5445)
  defaultPhoneDisplay: '+39 351 751 5445',
  defaultEmail: 'antoniopalumb34@gmail.com',
  defaultAddress: 'Via Torrione, 8, Monte di Procida (NA)',
  defaultHours: 'Lun – Sabato: 08:30-14:00 – 15:00-18:00',
  googleMapsUrl: 'https://maps.app.goo.gl/tB77YvkPKmyfoaxh8',
  facebookUrl: 'https://www.facebook.com/profile.php?id=100067342046365',

  // Endpoint Google Apps Script (/exec) per Upload Drive & Newsletter Gmail
  appsScriptUrl: 'https://script.google.com/macros/s/AKfycbzVH1OltRnNSP2BpfXqWaH3LY8nuLCJHj3oMMIz3NyAzMKqF1dVYLMlRabvpZ0MPyl_LA/exec',

  // Asset Locali
  placeholderImg: './assets/img/placeholder.jpg',
  heroImg: './assets/img/hero-shop.svg?v=20261212',

  // Categorie Catalogo (chiave Firestore -> Etichetta UI)
  categories: {
    'omaggi-cimiteriali': 'Omaggi Cimiteriali',
    'omaggi-funebri': 'Omaggi Funebri',
    'piante': 'Piante & Giardino',
    'bouquet-regali': 'Bouquet & Regali'
  },

  // Chiavi LocalStorage
  storageKeys: {
    adminFlag: 'dcf_is_admin',
    analyticsDate: 'dcf_last_visit_date'
  }
};