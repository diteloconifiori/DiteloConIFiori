/* ==========================================================================
   DITELO CON I FIORI — Logica Pannello Gestionale (admin.html)
   - Autenticazione Firebase Email/Password
   - Triage Richieste Su Misura (Accetta, Discuti su WA, Rifiuta)
   - CRUD Catalogo Prodotti + Multi-upload compresso su Google Drive
   - Gestione Impostazioni Sito (Barra avvisi, orari, WhatsApp)
   - Newsletter GmailApp + Esportazione CSV e Backup JSON
   ========================================================================== */

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  orderBy,
  query,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

import { auth, db } from './firebase-config.js';
import { SITE_CONFIG } from './config.js';
import {
  normalizeDriveUrl,
  attachAllImageFallbacks,
  compressImage,
  formatPrice,
  buildWhatsAppUrl,
  escapeHtml,
  showToast
} from './utils.js';

let currentUser = null;
let requestsCache = [];
let productsCache = [];
let subscribersCache = [];
let analyticsCache = null;

let activeRequestFilter = 'in_attesa';
let editingGalleryUrls = [];
let pendingDeleteAction = null;

/* ==========================================================================
   1. AUTENTICAZIONE & NAVIGAZIONE TAB
   ========================================================================== */

function initAuthGuard() {
  const loginView = document.getElementById('login-view');
  const dashboardView = document.getElementById('dashboard-view');

  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (user) {
      localStorage.setItem(SITE_CONFIG.storageKeys.adminFlag, 'true');
      document.getElementById('admin-user-email').textContent = user.email || 'Admin';
      loginView.classList.add('hidden');
      dashboardView.classList.remove('hidden');
      await loadAllDashboardData();
    } else {
      dashboardView.classList.add('hidden');
      loginView.classList.remove('hidden');
    }
  });

  // Form Login
  const loginForm = document.getElementById('admin-login-form');
  const errorBox = document.getElementById('login-error-box');
  const submitBtn = document.getElementById('login-submit-btn');

  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Accesso in corso...';

    try {
      await signInWithEmailAndPassword(
        auth,
        loginForm.email.value.trim(),
        loginForm.password.value
      );
      loginForm.reset();
    } catch (err) {
      console.error('Errore login:', err);
      errorBox.textContent = 'Email o password non corretti. Riprova.';
      errorBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Accedi al Pannello';
    }
  });

  // Toggle mostra/nascondi password
  const togglePwd = document.getElementById('toggle-password-btn');
  const pwdInput = document.getElementById('login-password');
  togglePwd?.addEventListener('click', () => {
    const isPwd = pwdInput.type === 'password';
    pwdInput.type = isPwd ? 'text' : 'password';
    togglePwd.textContent = isPwd ? 'Nascondi' : 'Mostra';
  });

  // Logout
  document.getElementById('admin-logout-btn')?.addEventListener('click', async () => {
    await signOut(auth);
  });
}

function setupSidebarNavigation() {
  const navItems = document.querySelectorAll('.admin-nav__item');
  const panels = document.querySelectorAll('.admin-panel');
  const sidebar = document.getElementById('admin-sidebar');
  const backdrop = document.getElementById('admin-sidebar-backdrop');

  const closeMobileSidebar = () => {
    sidebar?.classList.remove('open');
    backdrop?.classList.remove('open');
  };

  navItems.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      navItems.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      panels.forEach((panel) => {
        panel.classList.toggle('hidden', panel.id !== `tab-${targetTab}`);
      });

      closeMobileSidebar();
    });
  });

  document.getElementById('admin-sidebar-open')?.addEventListener('click', () => {
    sidebar?.classList.add('open');
    backdrop?.classList.add('open');
  });

  backdrop?.addEventListener('click', closeMobileSidebar);

  document.getElementById('admin-refresh-btn')?.addEventListener('click', async () => {
    await loadAllDashboardData();
    showToast('Dati aggiornati.');
  });
}

/* ==========================================================================
   2. CARICAMENTO DATI DASHBOARD & KPI
   ========================================================================== */

async function loadAllDashboardData() {
  await Promise.all([
    loadRequests(),
    loadProducts(),
    loadSettings(),
    loadSubscribers(),
    loadAnalytics()
  ]);
  updateKPIs();
}

function updateKPIs() {
  const pendingCount = requestsCache.filter((r) => r.stato === 'in_attesa').length;
  const monthKey = new Date().toISOString().slice(0, 7);
  const monthVisits = analyticsCache?.mesi?.[monthKey] || 0;

  document.getElementById('kpi-pending').textContent = pendingCount;
  document.getElementById('sidebar-pending-badge').textContent = pendingCount;
  document.getElementById('kpi-products').textContent = productsCache.length;
  document.getElementById('kpi-visits-month').textContent = monthVisits;
  document.getElementById('kpi-subscribers').textContent = subscribersCache.length;
  document.getElementById('newsletter-recipients-count').textContent = subscribersCache.length;
  renderRequestStats();
}

function getRequestDate(req) {
  return req.createdAt?.toDate?.() || null;
}

function renderRequestStats() {
  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };

  const monthKey = new Date().toISOString().slice(0, 7);
  const accepted = requestsCache.filter((r) => r.stato === 'accettata').length;
  const inDiscussione = requestsCache.filter((r) => r.stato === 'in_discussione').length;
  const refused = requestsCache.filter((r) => r.stato === 'rifiutata').length;
  const thisMonth = requestsCache.filter((r) => {
    const d = getRequestDate(r);
    return d && d.toISOString().slice(0, 7) === monthKey;
  }).length;
  const worked = accepted + refused;
  const rate = worked > 0 ? Math.round((accepted / worked) * 100) + '%' : '—';

  setText('stat-req-total', requestsCache.length);
  setText('stat-req-month', thisMonth);
  setText('stat-req-accepted', accepted);
  setText('stat-req-discussione', inDiscussione);
  setText('stat-req-refused', refused);
  setText('stat-req-accept-rate', rate);

  // Andamento ultimi 6 mesi (richieste ricevute e accettate per mese).
  const monthsList = document.getElementById('stat-req-months-list');
  if (!monthsList) return;
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i--) {
    months.push(new Date(now.getFullYear(), now.getMonth() - i, 1).toISOString().slice(0, 7));
  }
  monthsList.innerHTML = months
    .map((key) => {
      const inMonth = requestsCache.filter((r) => {
        const d = getRequestDate(r);
        return d && d.toISOString().slice(0, 7) === key;
      });
      const acc = inMonth.filter((r) => r.stato === 'accettata').length;
      const label = new Date(key + '-01T00:00:00').toLocaleString('it-IT', {
        month: 'long',
        year: 'numeric'
      });
      const capLabel = label.charAt(0).toUpperCase() + label.slice(1);
      return `<li><span>${escapeHtml(capLabel)}</span><strong>${inMonth.length} richieste · ${acc} accettate</strong></li>`;
    })
    .join('');
}

function exportRequestsCsv() {
  const rows = [
    ['Codice', 'Data', 'Nome', 'Telefono', 'Email', 'Stato', 'Descrizione', 'Nota per il cliente', 'Archiviata']
  ];
  const sorted = [...requestsCache].sort((a, b) => {
    const da = getRequestDate(a)?.getTime() || 0;
    const db = getRequestDate(b)?.getTime() || 0;
    return db - da;
  });
  sorted.forEach((r) => {
    const d = getRequestDate(r);
    rows.push([
      r.codiceRichiesta || '',
      d ? d.toLocaleString('it-IT') : '',
      r.nomeCliente || '',
      r.telefono || '',
      r.emailCliente || '',
      r.stato || '',
      r.descrizione || '',
      r.notaCliente || r.noteAdmin || '',
      r.archiviata ? 'Sì' : 'No'
    ]);
  });

  const csvContent = rows
    .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `richieste_ditelo_con_i_fiori_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Richieste esportate in CSV!');
}

/* ==========================================================================
   3. RICHIESTE PERSONALIZZATE ("MAZZO SU MISURA") + AZIONI WHATSAPP
   ========================================================================== */

async function loadRequests() {
  const container = document.getElementById('requests-list');
  try {
    let snap;
    try {
      snap = await getDocs(
        query(collection(db, 'richieste_personalizzate'), orderBy('createdAt', 'desc'))
      );
    } catch {
      snap = await getDocs(collection(db, 'richieste_personalizzate'));
    }

    requestsCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderRequests();
  } catch (err) {
    console.error('Errore caricamento richieste:', err);
    // Lo skeleton viene sostituito anche in caso di errore: mai lasciato bloccato.
    if (container) {
      container.innerHTML = `
        <div class="empty-state">
          <p>Impossibile caricare le richieste. Verifica che l’email amministratore sia autorizzata nelle regole di Firestore.</p>
        </div>
      `;
    }
  }
}

/**
 * Sincronizza lo specchio pubblico stati_richieste/{codiceRichiesta}
 * (letto dal cliente in home) con stato e nota correnti.
 * Senza codice la richiesta è precedente a questa funzione: niente da sincronizzare.
 */
/**
 * Invia al cliente l'email di aggiornamento sullo stato della richiesta
 * tramite Apps Script (azione 'notifyStatusChange'). Best-effort: se
 * l'invio fallisce, lo stato resta comunque salvato e viene mostrato un avviso.
 * Le richieste vecchie senza emailCliente vengono saltate in silenzio.
 */
async function notifyCustomerByEmail(req, stato, notaCliente) {
  if (!req.emailCliente || !req.codiceRichiesta) return;
  try {
    if (!currentUser) return;
    const idToken = await currentUser.getIdToken();
    const res = await fetch(SITE_CONFIG.appsScriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'notifyStatusChange',
        idToken,
        emailCliente: req.emailCliente,
        codiceRichiesta: req.codiceRichiesta,
        nomeCliente: req.nomeCliente,
        stato,
        notaCliente: notaCliente || req.notaCliente || ''
      })
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Errore invio email aggiornamento.');
  } catch (err) {
    console.error('Errore notifica email cliente:', err);
    showToast('Stato salvato, ma l’email di aggiornamento al cliente non è partita.', 'error');
  }
}

async function syncRequestStatusMirror(req, stato, notaCliente) {
  const codice = req.codiceRichiesta;
  if (!codice) return;
  try {
    await setDoc(
      doc(db, 'stati_richieste', codice),
      {
        codice,
        stato,
        notaCliente: notaCliente ?? req.notaCliente ?? '',
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (err) {
    console.error('Errore sincronizzazione stati_richieste:', err);
    showToast('Stato salvato, ma lo specchio pubblico non si è aggiornato.', 'error');
  }
}

function renderRequests() {
  const container = document.getElementById('requests-list');
  if (!container) return;

  // Ricerca per nome, telefono o codice: quando c'è un testo di ricerca,
  // cerca in tutte le richieste (qualsiasi stato, anche archiviate) e
  // ignora il filtro per stato. Il telefono si confronta per sole cifre,
  // così "331 3513535" o "+39 331..." trovano il numero salvato.
  const searchTerm = (document.getElementById('admin-request-search')?.value || '')
    .toLowerCase()
    .trim();
  const searchDigits = searchTerm.replace(/\D/g, '');

  // Vista "Archiviate": solo il registro storico. Tutte le altre viste
  // (per stato e "Tutte") nascondono di default le richieste archiviate.
  const filtered = requestsCache.filter((r) => {
    if (searchTerm) {
      const nome = (r.nomeCliente || '').toLowerCase();
      const codice = (r.codiceRichiesta || '').toLowerCase();
      const email = (r.emailCliente || '').toLowerCase();
      const telDigits = (r.telefono || '').replace(/\D/g, '');
      return (
        nome.includes(searchTerm) ||
        codice.includes(searchTerm) ||
        email.includes(searchTerm) ||
        (searchDigits.length >= 3 && telDigits.includes(searchDigits))
      );
    }
    if (activeRequestFilter === 'archiviate') return r.archiviata === true;
    if (r.archiviata) return false;
    return activeRequestFilter === 'all' ? true : r.stato === activeRequestFilter;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <p>${
          searchTerm
            ? `Nessuna richiesta trovata per “${escapeHtml(searchTerm)}”.`
            : activeRequestFilter === 'archiviate'
              ? 'Nessuna richiesta archiviata.'
              : 'Nessuna richiesta in questa sezione.'
        }</p>
      </div>
    `;
    return;
  }

  const statusLabels = {
    in_attesa: { text: 'In attesa', cls: 'badge-terracotta' },
    in_discussione: { text: 'In discussione su WA', cls: 'badge-green' },
    accettata: { text: 'Accettata', cls: 'badge-green' },
    rifiutata: { text: 'Rifiutata', cls: 'badge-surface' }
  };

  container.innerHTML = filtered
    .map((req) => {
      const hasPhoto = Boolean(req.immagineUrl);
      const photoUrl = hasPhoto ? normalizeDriveUrl(req.immagineUrl, 'w800') : '';
      const fullPhotoUrl = hasPhoto ? normalizeDriveUrl(req.immagineUrl, 'w1600') : '';
      const st = statusLabels[req.stato] || statusLabels.in_attesa;
      const dateStr = req.createdAt?.toDate
        ? req.createdAt.toDate().toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })
        : 'Recente';
      const isArchived = req.archiviata === true;
      // "Archivia" compare solo sulle richieste già lavorate
      // (accettata / in discussione / rifiutata), non su quelle in attesa.
      const canArchive = !isArchived && req.stato !== 'in_attesa';
      const archivedDateStr = req.archivedAt?.toDate
        ? req.archivedAt.toDate().toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })
        : '';

      return `
        <article class="request-card ${hasPhoto ? '' : 'no-photo'}${isArchived ? ' request-card--archived' : ''}">
          ${
            hasPhoto
              ? `
                <div class="request-card__thumb" data-zoom-url="${escapeHtml(fullPhotoUrl)}" data-zoom-caption="Foto inviata da ${escapeHtml(req.nomeCliente)}">
                  <img src="${escapeHtml(photoUrl)}" alt="Riferimento cliente" />
                </div>
              `
              : ''
          }

          <div>
            <div class="request-card__meta">
              <strong style="font-size: 1.05rem;">${escapeHtml(req.nomeCliente)}</strong>
              <span style="font-size: var(--text-sm); color: var(--text-secondary);">${escapeHtml(req.telefono)}</span>
              ${req.emailCliente ? `<span style="font-size: var(--text-sm); color: var(--text-secondary);">${escapeHtml(req.emailCliente)}</span>` : ''}
              ${req.codiceRichiesta ? `<span class="request-code">Codice: ${escapeHtml(req.codiceRichiesta)}</span>` : ''}
              <span class="badge ${st.cls}">${st.text}</span>
              ${isArchived ? `<span class="badge badge-surface">Archiviata</span>` : ''}
              <span style="font-size: var(--text-xs); color: var(--text-muted);">${dateStr}</span>
              ${isArchived && archivedDateStr ? `<span class="request-card__archived-date">Archiviata il ${archivedDateStr}</span>` : ''}
            </div>
            <p class="request-card__desc">${escapeHtml(req.descrizione)}</p>
            <div class="request-card__note">
              <label class="form-label" for="req-note-${req.id}">Nota per il cliente (visibile nel controllo stato)</label>
              <div class="request-card__note-row">
                <input
                  type="text"
                  id="req-note-${req.id}"
                  class="form-control"
                  data-req-note="${req.id}"
                  placeholder="Es. Possiamo farlo per sabato, prezzo 35€"
                  value="${escapeHtml(req.notaCliente || req.noteAdmin || '')}"
                  maxlength="300"
                />
                <button type="button" class="btn btn-outline btn-sm" data-req-action="salva-nota" data-req-id="${req.id}">
                  Salva nota
                </button>
              </div>
            </div>
          </div>

          <div class="request-card__actions">
            ${
              isArchived
                ? `
                  <button type="button" class="btn btn-outline btn-sm" data-req-action="ripristina" data-req-id="${req.id}">
                    Ripristina richiesta
                  </button>
                `
                : `
                  <button type="button" class="btn btn-whatsapp btn-sm" data-req-action="accetta" data-req-id="${req.id}">
                    Accetta &amp; Apri WhatsApp
                  </button>
                  <button type="button" class="btn btn-warning-outline btn-sm" data-req-action="discuti" data-req-id="${req.id}">
                    Discuti Fattibilità su WA
                  </button>
                  <button type="button" class="btn btn-danger-ghost btn-sm" data-req-action="rifiuta" data-req-id="${req.id}">
                    Rifiuta richiesta
                  </button>
                  ${canArchive ? `
                    <button type="button" class="btn btn-outline btn-sm" data-req-action="archivia" data-req-id="${req.id}">
                      Archivia
                    </button>
                  ` : ''}
                `
            }
          </div>
        </article>
      `;
    })
    .join('');

  attachAllImageFallbacks(container);

  // Lightbox ingrandimento foto
  container.querySelectorAll('[data-zoom-url]').forEach((el) => {
    el.addEventListener('click', () => {
      document.getElementById('lightbox-img').src = el.dataset.zoomUrl;
      document.getElementById('lightbox-caption').textContent = el.dataset.zoomCaption;
      document.getElementById('lightbox-backdrop').classList.add('open');
    });
  });

  // Azioni Triage
  container.querySelectorAll('[data-req-action]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handleRequestAction(btn.dataset.reqId, btn.dataset.reqAction)
    );
  });
}

async function handleRequestAction(reqId, actionType) {
  const req = requestsCache.find((r) => r.id === reqId);
  if (!req) return;

  // Salvataggio nota per il cliente (senza cambio di stato): aggiorna
  // richieste_personalizzate e sincronizza lo specchio stati_richieste.
  if (actionType === 'salva-nota') {
    const noteInput = document.querySelector(`[data-req-note="${reqId}"]`);
    const notaCliente = noteInput ? noteInput.value.trim() : '';
    try {
      await updateDoc(doc(db, 'richieste_personalizzate', reqId), {
        notaCliente,
        noteAdmin: notaCliente,
        updatedAt: serverTimestamp()
      });
      req.notaCliente = notaCliente;
      req.noteAdmin = notaCliente;
      await syncRequestStatusMirror(req, req.stato, notaCliente);
      await notifyCustomerByEmail(req, req.stato, notaCliente);
      showToast('Nota per il cliente salvata.');
    } catch (err) {
      console.error('Errore salvataggio nota:', err);
      showToast('Errore durante il salvataggio della nota.', 'error');
    }
    return;
  }

  // Archiviazione nel registro storico: il documento resta su Firestore,
  // non viene eliminato e lo stato (e lo specchio stati_richieste) non cambia.
  if (actionType === 'archivia') {
    try {
      await updateDoc(doc(db, 'richieste_personalizzate', reqId), {
        archiviata: true,
        archivedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      req.archiviata = true;
      renderRequests();
      updateKPIs();
      showToast('Richiesta archiviata. La trovi nel registro Archiviate.');
    } catch (err) {
      console.error('Errore archiviazione richiesta:', err);
      showToast('Errore durante l’archiviazione.', 'error');
    }
    return;
  }

  // Ripristino dal registro: torna tra le richieste attive con lo stesso stato.
  if (actionType === 'ripristina') {
    try {
      await updateDoc(doc(db, 'richieste_personalizzate', reqId), {
        archiviata: false,
        archivedAt: deleteField(),
        updatedAt: serverTimestamp()
      });
      req.archiviata = false;
      delete req.archivedAt;
      renderRequests();
      updateKPIs();
      showToast('Richiesta ripristinata tra le richieste attive.');
    } catch (err) {
      console.error('Errore ripristino richiesta:', err);
      showToast('Errore durante il ripristino.', 'error');
    }
    return;
  }

  let newStatus = req.stato;
  let waMessage = '';

  if (actionType === 'accetta') {
    newStatus = 'accettata';
    waMessage =
      `Ciao ${req.nomeCliente}, sono ${SITE_CONFIG.shopName}! ` +
      `Ho visto la tua richiesta sul sito e ti confermo che possiamo realizzare la composizione esattamente come richiesto. ` +
      `Quando vorresti passare a ritirarla o riceverla?`;
  } else if (actionType === 'discuti') {
    newStatus = 'in_discussione';
    waMessage =
      `Ciao ${req.nomeCliente}, ho ricevuto la tua richiesta sul sito "${SITE_CONFIG.shopName}" per la composizione personalizzata. ` +
      `Vorrei confrontarmi un attimo con te sulla disponibilità dei fiori e sui dettagli per realizzarla al meglio: `;
  } else if (actionType === 'rifiuta') {
    newStatus = 'rifiutata';
  }

  try {
    await updateDoc(doc(db, 'richieste_personalizzate', reqId), {
      stato: newStatus,
      updatedAt: serverTimestamp()
    });

    req.stato = newStatus;
    await syncRequestStatusMirror(req, newStatus);
    await notifyCustomerByEmail(req, newStatus, req.notaCliente || '');
    renderRequests();
    updateKPIs();

    if (waMessage) {
      const waUrl = buildWhatsAppUrl(req.telefono, waMessage);
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } else {
      showToast('Richiesta contrassegnata come rifiutata.');
    }
  } catch (err) {
    console.error('Errore aggiornamento richiesta:', err);
    showToast('Errore durante l’aggiornamento dello stato.', 'error');
  }
}

function setupRequestsFilters() {
  document.getElementById('admin-request-search')?.addEventListener('input', renderRequests);

  document.querySelectorAll('#requests-filter-pills .filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeRequestFilter = btn.dataset.reqStatus;
      document
        .querySelectorAll('#requests-filter-pills .filter-pill')
        .forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderRequests();
    });
  });

  document.getElementById('lightbox-close')?.addEventListener('click', () => {
    document.getElementById('lightbox-backdrop').classList.remove('open');
  });
}

/* ==========================================================================
   4. CRUD CATALOGO PRODOTTI + UPLOAD DIRETTO SU GOOGLE DRIVE
   ========================================================================== */

/**
 * Genera un codice prodotto univoco leggibile (es. DCF-P4829),
 * verificando che non sia già usato da un altro prodotto in catalogo.
 */
function generateUniqueProductCode() {
  const used = new Set(productsCache.map((p) => p.codiceProdotto).filter(Boolean));
  let code;
  do {
    code = `DCF-P${Math.floor(1000 + Math.random() * 9000)}`;
  } while (used.has(code));
  return code;
}

async function loadProducts() {
  try {
    const snap = await getDocs(collection(db, 'creazioni'));
    productsCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Prodotti creati prima del codice univoco: assegnaglielo ora
    for (const prod of productsCache) {
      if (!prod.codiceProdotto) {
        prod.codiceProdotto = generateUniqueProductCode();
        try {
          await updateDoc(doc(db, 'creazioni', prod.id), {
            codiceProdotto: prod.codiceProdotto
          });
        } catch (err) {
          console.warn('Assegnazione codice prodotto non riuscita:', prod.id, err);
        }
      }
    }

    renderAdminProducts();
  } catch (err) {
    console.error('Errore caricamento prodotti admin:', err);
  }
}

function renderAdminProducts() {
  const container = document.getElementById('admin-products-list');
  if (!container) return;

  const term = (document.getElementById('admin-product-search')?.value || '').toLowerCase().trim();
  const filtered = productsCache.filter((p) => {
    if (!term) return true;
    return (
      (p.titolo || '').toLowerCase().includes(term) ||
      (p.codiceProdotto || '').toLowerCase().includes(term) ||
      (SITE_CONFIG.categories[p.categoria] || '').toLowerCase().includes(term)
    );
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;"><p>Nessun prodotto trovato.</p></div>`;
    return;
  }

  container.innerHTML = filtered
    .map((p) => {
      const img = normalizeDriveUrl(p.copertina, 'w400');
      const cat = SITE_CONFIG.categories[p.categoria] || p.categoria;
      return `
        <article class="admin-product-card">
          <div class="admin-product-card__top">
            <img class="admin-product-card__img" src="${escapeHtml(img)}" alt="" />
            <div style="min-width: 0;">
              <span style="font-size: 0.7rem; font-weight: 700; color: var(--color-accent); text-transform: uppercase;">${escapeHtml(cat)}</span>
              <h3 style="font-size: 1rem; margin-top: 0.15rem;">${escapeHtml(p.titolo)}</h3>
              ${p.codiceProdotto ? `<div style="font-size: var(--text-xs); color: var(--text-secondary);">Codice: ${escapeHtml(p.codiceProdotto)}</div>` : ''}
              <strong style="font-size: var(--text-sm);">${formatPrice(p.prezzoBase)}</strong>
              ${p.inEvidenza ? '<span class="badge badge-green" style="margin-left: 0.4rem;">Home</span>' : ''}
            </div>
          </div>
          <div class="admin-product-card__actions">
            <button type="button" class="btn btn-outline btn-sm" data-edit-prod="${p.id}">Modifica</button>
            <button type="button" class="btn btn-danger-ghost btn-sm" data-del-prod="${p.id}">Elimina</button>
          </div>
        </article>
      `;
    })
    .join('');

  attachAllImageFallbacks(container);

  container.querySelectorAll('[data-edit-prod]').forEach((btn) => {
    btn.addEventListener('click', () => openProductModal(btn.dataset.editProd));
  });

  container.querySelectorAll('[data-del-prod]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prod = productsCache.find((p) => p.id === btn.dataset.delProd);
      if (!prod) return;
      openDeleteConfirmModal(prod.titolo, async () => {
        await deleteDoc(doc(db, 'creazioni', prod.id));
        productsCache = productsCache.filter((p) => p.id !== prod.id);
        renderAdminProducts();
        updateKPIs();
        showToast('Prodotto eliminato dal catalogo.');
      });
    });
  });
}

async function uploadFileToDriveAsAdmin(file, folderName) {
  const compressed = await compressImage(file, 1600, 0.85);
  const idToken = await currentUser.getIdToken();

  const res = await fetch(SITE_CONFIG.appsScriptUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'adminUploadImage',
      idToken,
      folderName,
      fileName: compressed.fileName,
      mimeType: compressed.mimeType,
      base64: compressed.base64
    })
  });

  const data = await res.json();
  if (!data.ok || !data.url) {
    throw new Error(data.error || 'Errore upload immagine su Google Drive.');
  }
  return data.url;
}

function addVariantEditorRow(nome = '', prezzo = '') {
  const list = document.getElementById('variants-editor-list');
  const row = document.createElement('div');
  row.style.cssText = 'display: grid; grid-template-columns: 1fr 110px auto; gap: 0.5rem;';
  row.innerHTML = `
    <input type="text" class="form-control var-name" placeholder="Es. Grande" value="${escapeHtml(nome)}" />
    <input type="number" class="form-control var-price" placeholder="€" step="0.5" value="${escapeHtml(prezzo)}" />
    <button type="button" class="btn btn-ghost btn-sm" aria-label="Rimuovi variante">✕</button>
  `;
  row.querySelector('button').addEventListener('click', () => row.remove());
  list.appendChild(row);
}

function renderGalleryEditorThumbs() {
  const box = document.getElementById('prod-gallery-thumbs');
  const status = document.getElementById('prod-gallery-status');
  status.textContent = `${editingGalleryUrls.length} foto extra`;

  box.innerHTML = editingGalleryUrls
    .map(
      (url, idx) => `
        <div style="position: relative; width: 64px; height: 64px;">
          <img src="${escapeHtml(normalizeDriveUrl(url, 'w400'))}" alt="" style="width: 100%; height: 100%; object-fit: cover; border-radius: var(--radius-sm); border: 1px solid var(--border-color);" />
          <button type="button" data-rm-gal="${idx}" style="position: absolute; top: -6px; right: -6px; background: var(--color-danger); color: #fff; width: 20px; height: 20px; border-radius: 50%; font-size: 11px;">✕</button>
        </div>
      `
    )
    .join('');

  box.querySelectorAll('[data-rm-gal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      editingGalleryUrls.splice(Number(btn.dataset.rmGal), 1);
      renderGalleryEditorThumbs();
    });
  });
}

function openProductModal(productId = null) {
  const backdrop = document.getElementById('product-modal-backdrop');
  const form = document.getElementById('product-crud-form');
  form.reset();

  document.getElementById('prod-id').value = '';
  document.getElementById('prod-copertina-url').value = '';
  document.getElementById('prod-cover-preview').classList.add('hidden');
  document.getElementById('prod-cover-status').textContent = 'Nessun file selezionato';
  document.getElementById('variants-editor-list').innerHTML = '';
  editingGalleryUrls = [];
  renderGalleryEditorThumbs();

  if (productId) {
    const prod = productsCache.find((p) => p.id === productId);
    if (!prod) return;

    document.getElementById('product-modal-title').textContent = 'Modifica Prodotto';
    document.getElementById('prod-id').value = prod.id;
    document.getElementById('prod-titolo').value = prod.titolo || '';
    document.getElementById('prod-categoria').value = prod.categoria || 'omaggi-cimiteriali';
    document.getElementById('prod-prezzo').value = prod.prezzoBase ?? '';
    document.getElementById('prod-etichetta').value = prod.etichetta || '';
    document.getElementById('prod-descrizione').value = prod.descrizione || '';
    document.getElementById('prod-evidenza').checked = Boolean(prod.inEvidenza);
    document.getElementById('prod-disponibile').checked = prod.disponibile !== false;

    if (prod.copertina) {
      document.getElementById('prod-copertina-url').value = prod.copertina;
      const prev = document.getElementById('prod-cover-preview');
      prev.src = normalizeDriveUrl(prod.copertina, 'w400');
      prev.classList.remove('hidden');
      document.getElementById('prod-cover-status').textContent = 'Immagine attuale salvata';
    }

    if (Array.isArray(prod.varianti)) {
      prod.varianti.forEach((v) => addVariantEditorRow(v.nome, v.prezzo));
    }

    if (Array.isArray(prod.galleria)) {
      editingGalleryUrls = [...prod.galleria];
      renderGalleryEditorThumbs();
    }
  } else {
    document.getElementById('product-modal-title').textContent = 'Nuovo Prodotto';
  }

  backdrop.classList.add('open');
}

function setupProductCrudModal() {
  const backdrop = document.getElementById('product-modal-backdrop');
  const closeModal = () => backdrop.classList.remove('open');

  document.getElementById('new-product-btn')?.addEventListener('click', () => openProductModal());
  document.getElementById('product-modal-close')?.addEventListener('click', closeModal);
  document.getElementById('product-modal-cancel')?.addEventListener('click', closeModal);
  document.getElementById('add-variant-btn')?.addEventListener('click', () => addVariantEditorRow());
  document.getElementById('admin-product-search')?.addEventListener('input', renderAdminProducts);

  // Upload immediato copertina su Drive
  document.getElementById('prod-cover-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const status = document.getElementById('prod-cover-status');
    status.textContent = 'Compressione e caricamento su Drive...';

    try {
      const cat = document.getElementById('prod-categoria').value || 'Catalogo';
      const url = await uploadFileToDriveAsAdmin(file, cat);
      document.getElementById('prod-copertina-url').value = url;

      const prev = document.getElementById('prod-cover-preview');
      prev.src = normalizeDriveUrl(url, 'w400');
      prev.classList.remove('hidden');
      status.textContent = 'Caricata su Drive ✓';
    } catch (err) {
      status.textContent = 'Errore upload';
      showToast(err.message, 'error');
    }
  });

  // Upload multiplo galleria su Drive
  document.getElementById('prod-gallery-files')?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const status = document.getElementById('prod-gallery-status');
    const cat = document.getElementById('prod-categoria').value || 'Catalogo';

    try {
      for (let i = 0; i < files.length; i++) {
        status.textContent = `Caricamento foto ${i + 1} di ${files.length}...`;
        const url = await uploadFileToDriveAsAdmin(files[i], cat);
        editingGalleryUrls.push(url);
      }
      renderGalleryEditorThumbs();
      showToast('Foto galleria caricate su Drive!');
    } catch (err) {
      showToast(err.message, 'error');
      renderGalleryEditorThumbs();
    } finally {
      e.target.value = '';
    }
  });

  // Salvataggio documento Firestore
  document.getElementById('product-crud-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('prod-save-btn');
    const copertina = document.getElementById('prod-copertina-url').value.trim();

    if (!copertina) {
      showToast('Carica prima una foto di copertina.', 'error');
      return;
    }

    const varianti = [];
    document.querySelectorAll('#variants-editor-list > div').forEach((row) => {
      const nome = row.querySelector('.var-name').value.trim();
      const prezzo = parseFloat(row.querySelector('.var-price').value);
      if (nome && !Number.isNaN(prezzo)) {
        varianti.push({ nome, prezzo });
      }
    });

    const payload = {
      titolo: document.getElementById('prod-titolo').value.trim(),
      categoria: document.getElementById('prod-categoria').value,
      prezzoBase: parseFloat(document.getElementById('prod-prezzo').value),
      etichetta: document.getElementById('prod-etichetta').value.trim(),
      descrizione: document.getElementById('prod-descrizione').value.trim(),
      copertina,
      galleria: editingGalleryUrls,
      varianti,
      inEvidenza: document.getElementById('prod-evidenza').checked,
      disponibile: document.getElementById('prod-disponibile').checked,
      updatedAt: serverTimestamp()
    };

    saveBtn.disabled = true;
    saveBtn.textContent = 'Salvataggio...';

    try {
      const existingId = document.getElementById('prod-id').value;
      if (existingId) {
        const existing = productsCache.find((p) => p.id === existingId);
        payload.codiceProdotto = existing?.codiceProdotto || generateUniqueProductCode();
        await updateDoc(doc(db, 'creazioni', existingId), payload);
        showToast('Prodotto aggiornato!');
      } else {
        payload.codiceProdotto = generateUniqueProductCode();
        payload.createdAt = serverTimestamp();
        await addDoc(collection(db, 'creazioni'), payload);
        showToast(`Nuovo prodotto aggiunto al catalogo! Codice: ${payload.codiceProdotto}`);
      }

      closeModal();
      await loadProducts();
      updateKPIs();
    } catch (err) {
      console.error('Errore salvataggio prodotto:', err);
      showToast('Errore durante il salvataggio.', 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Salva Prodotto';
    }
  });
}

/* ==========================================================================
   5. IMPOSTAZIONI SITO (BARRA AVVISI, ORARI, WHATSAPP)
   ========================================================================== */

async function loadSettings() {
  try {
    const snap = await getDoc(doc(db, 'settings', 'site'));
    const data = snap.exists() ? snap.data() : {};

    document.getElementById('set-banner-attivo').checked = data.bannerAttivo !== false;
    document.getElementById('set-banner-testo').value =
      data.bannerTesto || 'Aperti tutti i giorni 07:30 – 19:30 • Consegna in zona, in chiesa e al cimitero';
    document.getElementById('set-banner-link').value = data.bannerLink || '';
    document.getElementById('set-wa-numero').value = data.whatsappNumero || SITE_CONFIG.defaultWhatsApp;
    document.getElementById('set-tel-display').value = data.telefonoDisplay || SITE_CONFIG.defaultPhoneDisplay;
    document.getElementById('set-indirizzo').value = data.indirizzo || SITE_CONFIG.defaultAddress;
    document.getElementById('set-orari').value = data.orari || SITE_CONFIG.defaultHours;
    document.getElementById('set-zone').value = Array.isArray(data.comuniConsegna)
      ? data.comuniConsegna.join('\n')
      : 'Comune principale e frazioni\nChiese, parrocchie e camere ardenti\nPosa diretta su loculi e cappelle';
  } catch (err) {
    console.error('Errore caricamento impostazioni:', err);
  }
}

function setupSettingsForm() {
  document.getElementById('site-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('save-settings-btn');
    btn.disabled = true;
    btn.textContent = 'Salvataggio...';

    try {
      const zones = document
        .getElementById('set-zone')
        .value.split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      await setDoc(
        doc(db, 'settings', 'site'),
        {
          bannerAttivo: document.getElementById('set-banner-attivo').checked,
          bannerTesto: document.getElementById('set-banner-testo').value.trim(),
          bannerLink: document.getElementById('set-banner-link').value.trim(),
          whatsappNumero: document.getElementById('set-wa-numero').value.replace(/\D/g, ''),
          telefonoDisplay: document.getElementById('set-tel-display').value.trim(),
          indirizzo: document.getElementById('set-indirizzo').value.trim(),
          orari: document.getElementById('set-orari').value.trim(),
          comuniConsegna: zones,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );

      showToast('Impostazioni del sito aggiornate!');
    } catch (err) {
      console.error('Errore salvataggio impostazioni:', err);
      showToast('Errore durante il salvataggio delle impostazioni.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Salva Impostazioni Sito';
    }
  });
}

/* ==========================================================================
   6. NEWSLETTER (ISCRITTI, EXPORT CSV, INVIO GMAIL)
   ========================================================================== */

async function loadSubscribers() {
  try {
    const snap = await getDocs(collection(db, 'iscritti'));
    subscribersCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderSubscribers();
  } catch (err) {
    console.error('Errore caricamento iscritti:', err);
  }
}

function renderSubscribers() {
  const list = document.getElementById('subscribers-list');
  if (!list) return;

  if (subscribersCache.length === 0) {
    list.innerHTML = `<p style="font-size: var(--text-sm); color: var(--text-secondary);">Nessun iscritto presente.</p>`;
    return;
  }

  list.innerHTML = subscribersCache
    .map(
      (sub) => `
        <div class="subscriber-row">
          <div>
            <strong>${escapeHtml(sub.nome || 'Cliente')}</strong>
            <div style="font-size: var(--text-xs); color: var(--text-secondary);">${escapeHtml(sub.email)}</div>
          </div>
          <button type="button" class="btn btn-danger-ghost btn-sm" data-del-sub="${sub.id}">Rimuovi</button>
        </div>
      `
    )
    .join('');

  list.querySelectorAll('[data-del-sub]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.delSub;
      const sub = subscribersCache.find((s) => s.id === id);
      if (!confirm(`Rimuovere l'iscritto ${sub?.email || ''} dalla newsletter?`)) return;
      try {
        await deleteDoc(doc(db, 'iscritti', id));
        subscribersCache = subscribersCache.filter((s) => s.id !== id);
        renderSubscribers();
        updateKPIs();
        showToast('Iscritto rimosso.');
      } catch (err) {
        console.error('Errore rimozione iscritto:', err);
        showToast('Errore durante la rimozione. Riprova.', 'error');
      }
    });
  });
}

function setupNewsletterAdmin() {
  // Aggiunta manuale
  document.getElementById('add-subscriber-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nome = document.getElementById('sub-add-nome').value.trim();
    const email = document.getElementById('sub-add-email').value.trim().toLowerCase();
    if (!nome || !email) return;

    try {
      await addDoc(collection(db, 'iscritti'), {
        nome,
        email,
        consenso: true,
        attivo: true,
        createdAt: serverTimestamp()
      });

      e.target.reset();
      await loadSubscribers();
      updateKPIs();
      showToast('Contatto aggiunto.');
    } catch (err) {
      console.error('Errore aggiunta iscritto:', err);
      showToast('Errore durante il salvataggio. Riprova.', 'error');
    }
  });

  // Export CSV
  document.getElementById('export-subscribers-csv-btn')?.addEventListener('click', () => {
    const rows = [['Nome', 'Email']];
    subscribersCache.forEach((s) => rows.push([s.nome || '', s.email || '']));
    const csvContent = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iscritti_ditelo_con_i_fiori_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Invio email via Apps Script
  document.getElementById('send-newsletter-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (subscribersCache.length === 0) {
      showToast('Nessun iscritto a cui inviare l’email.', 'error');
      return;
    }

    const btn = document.getElementById('nl-send-btn');
    btn.disabled = true;
    btn.textContent = 'Invio in corso...';

    try {
      const idToken = await currentUser.getIdToken();
      const recipients = subscribersCache.map((s) => s.email).filter(Boolean);

      const res = await fetch(SITE_CONFIG.appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'sendNewsletter',
          idToken,
          recipients,
          subject: document.getElementById('nl-subject').value.trim(),
          message: document.getElementById('nl-message').value.trim()
        })
      });

      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'Errore invio newsletter.');

      e.target.reset();
      showToast(`Email inviata con successo a ${data.sentCount} iscritti!`);
    } catch (err) {
      console.error('Errore newsletter:', err);
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Invia Email agli Iscritti';
    }
  });
}

/* ==========================================================================
   7. ANALYTICS & EXPORT BACKUP COMPLETO (.JSON)
   ========================================================================== */

async function loadAnalytics() {
  try {
    const snap = await getDoc(doc(db, 'analytics', 'summary'));
    analyticsCache = snap.exists() ? snap.data() : {};

    const todayKey = new Date().toISOString().slice(0, 10);
    document.getElementById('stat-total-visits').textContent = analyticsCache.totaleVisite || 0;
    document.getElementById('stat-today-visits').textContent = analyticsCache.giorni?.[todayKey] || 0;

    const pagesList = document.getElementById('stat-pages-list');
    const pagine = analyticsCache.pagine || {};
    const entries = Object.entries(pagine).sort((a, b) => b[1] - a[1]);

    pagesList.innerHTML =
      entries.length > 0
        ? entries
            .map(
              ([page, count]) =>
                `<li><span>${escapeHtml(page.replace('_', '.'))}</span><strong>${count} visite</strong></li>`
            )
            .join('')
        : '<li><span>Nessun dato pagina ancora registrato.</span></li>';
  } catch (err) {
    console.error('Errore analytics:', err);
  }
}

function setupBackupExport() {
  document.getElementById('export-requests-csv-btn')?.addEventListener('click', exportRequestsCsv);

  document.getElementById('export-backup-json-btn')?.addEventListener('click', () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      shop: SITE_CONFIG.shopName,
      creazioni: productsCache,
      richieste_personalizzate: requestsCache,
      iscritti: subscribersCache,
      analytics: analyticsCache
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_ditelo_con_i_fiori_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON scaricato!');
  });
}

/* ==========================================================================
   8. MODALE ELIMINAZIONE PROTETTA (Parola chiave ELIMINA)
   ========================================================================== */

function openDeleteConfirmModal(targetLabel, onConfirm) {
  const backdrop = document.getElementById('delete-modal-backdrop');
  const input = document.getElementById('delete-confirm-input');
  const confirmBtn = document.getElementById('delete-confirm-btn');

  document.getElementById('delete-target-name').textContent = targetLabel;
  input.value = '';
  confirmBtn.disabled = true;
  pendingDeleteAction = onConfirm;

  backdrop.classList.add('open');
}

function setupDeleteConfirmModal() {
  const backdrop = document.getElementById('delete-modal-backdrop');
  const input = document.getElementById('delete-confirm-input');
  const confirmBtn = document.getElementById('delete-confirm-btn');

  const closeModal = () => {
    backdrop.classList.remove('open');
    pendingDeleteAction = null;
  };

  input?.addEventListener('input', () => {
    confirmBtn.disabled = input.value.trim() !== 'ELIMINA';
  });

  confirmBtn?.addEventListener('click', async () => {
    if (input.value.trim() !== 'ELIMINA' || !pendingDeleteAction) return;
    confirmBtn.disabled = true;
    try {
      await pendingDeleteAction();
      closeModal();
    } catch (err) {
      console.error('Errore eliminazione:', err);
      showToast('Errore durante l’eliminazione.', 'error');
    }
  });

  document.getElementById('delete-modal-close')?.addEventListener('click', closeModal);
  document.getElementById('delete-modal-cancel')?.addEventListener('click', closeModal);
}

/* ==========================================================================
   AVVIO MODULO ADMIN
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  initAuthGuard();
  setupSidebarNavigation();
  setupRequestsFilters();
  setupProductCrudModal();
  setupSettingsForm();
  setupNewsletterAdmin();
  setupBackupExport();
  setupDeleteConfirmModal();
});