/* ==========================================================================
   DITELO CON I FIORI — Backend Proxy Serverless (Google Apps Script)
   Gestisce:
   1. Upload pubblico protetto per foto "Mazzo su Misura" (+ email alert)
   2. Upload autenticato admin per foto catalogo su Google Drive
   3. Invio Newsletter in CCN via GmailApp (autenticato admin)
   ========================================================================== */

const CONFIG = {
  SHOP_NAME: 'Ditelo con i Fiori',
  // Email per notifiche richieste: proprietario Antonio + Domenico (gestione sito) in copia
  FLORIST_EMAIL: 'antoniopalumb34@gmail.com, domenico.colandrea007@gmail.com',
  ROOT_FOLDER_NAME: 'DiteloConIFiori_Media',
  REQUESTS_SUBFOLDER: 'Richieste_Clienti',
  FIREBASE_WEB_API_KEY: 'INSERISCI_LA_TUA_FIREBASE_WEB_API_KEY',
  ALLOWED_ADMIN_EMAILS: [
    'domenico.colandrea007@gmail.com',
    'antoniopalumb34@gmail.com'
  ],
  MAX_PUBLIC_IMAGE_BYTES: 2 * 1024 * 1024, // 2 MB max per richieste pubbliche
  ALLOWED_MIME_TYPES: ['image/jpeg', 'image/png', 'image/webp']
};

/**
 * Endpoint GET di diagnostica per verificare che la Web App sia attiva.
 */
function doGet() {
  return jsonResponse({
    ok: true,
    service: CONFIG.SHOP_NAME + ' API',
    timestamp: new Date().toISOString()
  });
}

/**
 * Router principale delle richieste POST dal frontend.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'Payload mancante.' });
    }

    const payload = JSON.parse(e.postData.contents);
    const action = payload.action;

    switch (action) {
      case 'publicUploadRequest':
        return handlePublicRequestUpload(payload);

      case 'adminUploadImage':
        verifyAdminToken(payload.idToken);
        return handleAdminImageUpload(payload);

      case 'sendNewsletter':
        verifyAdminToken(payload.idToken);
        return handleSendNewsletter(payload);

      case 'notifyStatusChange':
        verifyAdminToken(payload.idToken);
        return handleNotifyStatusChange(payload);

      default:
        return jsonResponse({ ok: false, error: 'Azione non riconosciuta: ' + action });
    }
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : 'Errore interno del server.'
    });
  }
}

/**
 * Verifica il JWT idToken di Firebase tramite Identity Toolkit API
 * e controlla che l'email appartenga agli amministratori autorizzati.
 */
function verifyAdminToken(idToken) {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Token di autenticazione mancante.');
  }

  const url =
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' +
    encodeURIComponent(CONFIG.FIREBASE_WEB_API_KEY);

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ idToken: idToken }),
    muteHttpExceptions: true
  });

  if (response.getResponseCode() !== 200) {
    throw new Error('Sessione scaduta o token Firebase non valido.');
  }

  const data = JSON.parse(response.getContentText());
  const user = data.users && data.users[0];
  if (!user || !user.email) {
    throw new Error('Utente non verificato.');
  }

  const email = String(user.email).toLowerCase();
  const allowed = CONFIG.ALLOWED_ADMIN_EMAILS.map(function (e) {
    return e.toLowerCase();
  });

  if (allowed.indexOf(email) === -1) {
    throw new Error('Accesso negato: utente non autorizzato come admin.');
  }

  return user;
}

/**
 * 1. Upload pubblico isolato per le richieste "Mazzo su Misura".
 * Salva solo in Richieste_Clienti e invia una notifica email al fioraio.
 */
function handlePublicRequestUpload(payload) {
  let imageUrl = '';
  let fileId = '';

  if (payload.base64) {
    const mimeType = payload.mimeType || 'image/jpeg';
    if (CONFIG.ALLOWED_MIME_TYPES.indexOf(mimeType) === -1) {
      throw new Error('Formato immagine non consentito. Usa JPG, PNG o WebP.');
    }

    const bytes = Utilities.base64Decode(payload.base64);
    if (bytes.length > CONFIG.MAX_PUBLIC_IMAGE_BYTES) {
      throw new Error('Immagine troppo pesante (max 2 MB).');
    }

    const safeFileName =
      'richiesta_' +
      Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyyMMdd_HHmmss') +
      '_' +
      sanitizeName(payload.fileName || 'foto.jpg');

    const folder = getOrCreateSubfolder(CONFIG.REQUESTS_SUBFOLDER);
    const blob = Utilities.newBlob(bytes, mimeType, safeFileName);
    const file = folder.createFile(blob);

    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    fileId = file.getId();
    imageUrl = 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1600';
  }

  // Notifica email istantanea al fioraio (opzionale ma consigliata)
  if (payload.notifyFlorist !== false && CONFIG.FLORIST_EMAIL) {
    const nome = payload.nomeCliente || 'Cliente';
    const tel = payload.telefono || 'Non indicato';
    const emailCliente = payload.emailCliente || 'Non indicata';
    const desc = payload.descrizione || '';
    const codice = payload.codiceRichiesta || 'Non generato';

    const subject = '🌸 Nuova richiesta mazzo su misura [' + codice + '] da ' + nome;
    const body =
      'Hai ricevuto una nuova richiesta personalizzata dal sito ' + CONFIG.SHOP_NAME + ':\n\n' +
      '• Codice richiesta: ' + codice + '\n' +
      '• Cliente: ' + nome + '\n' +
      '• WhatsApp: ' + tel + '\n' +
      '• Email cliente: ' + emailCliente + '\n' +
      '• Descrizione: ' + desc + '\n' +
      (imageUrl ? '• Foto allegata: ' + imageUrl + '\n' : '• Nessuna foto allegata\n') +
      '\nAccedi al pannello admin del sito per accettare, discutere su WhatsApp o rifiutare la richiesta.';

    try {
      GmailApp.sendEmail(CONFIG.FLORIST_EMAIL, subject, body, {
        name: CONFIG.SHOP_NAME + ' — Sito Web'
      });
    } catch (mailErr) {
      // Non bloccare l'upload se la quota email è temporaneamente esaurita
      Logger.log('Errore invio notifica email: ' + mailErr.message);
    }
  }

  // Conferma di ricezione al cliente (con codice richiesta per il controllo stato)
  if (payload.emailCliente) {
    const codice = payload.codiceRichiesta || '';
    const nome = payload.nomeCliente || 'Cliente';
    try {
      GmailApp.sendEmail(
        payload.emailCliente,
        '🌸 Abbiamo ricevuto la tua richiesta [' + codice + '] — ' + CONFIG.SHOP_NAME,
        'Ciao ' + nome + ',\n\n' +
          'grazie! Abbiamo ricevuto la tua richiesta di mazzo su misura.\n\n' +
          '• Codice richiesta: ' + codice + '\n' +
          '• Stato attuale: In attesa di valutazione\n\n' +
          'Ti invieremo un aggiornamento via email ogni volta che lo stato cambia. ' +
          'Puoi controllare lo stato in qualsiasi momento sul sito, con il codice qui sopra.\n\n' +
          CONFIG.SHOP_NAME + ' — Via Torrione, 8, Monte di Procida (NA)',
        { name: CONFIG.SHOP_NAME + ' — Sito Web' }
      );
    } catch (mailErr) {
      Logger.log('Errore invio conferma al cliente: ' + mailErr.message);
    }
  }

  return jsonResponse({
    ok: true,
    fileId: fileId,
    url: imageUrl
  });
}

/**
 * 1b. Notifica al cliente quando l'admin cambia lo stato di una richiesta
 * (o salva una nota per il cliente). Chiamata dal pannello admin con idToken.
 */
function handleNotifyStatusChange(payload) {
  if (!payload.emailCliente || !payload.codiceRichiesta) {
    throw new Error('Email cliente o codice richiesta mancanti.');
  }

  const STATUS_LABELS = {
    in_attesa: 'In attesa di valutazione',
    in_discussione: 'In discussione — ti contatteremo su WhatsApp',
    accettata: 'Accettata',
    rifiutata: 'Rifiutata'
  };
  const statoLabel = STATUS_LABELS[payload.stato] || payload.stato;
  const nome = payload.nomeCliente || 'Cliente';
  const nota = payload.notaCliente ? '\n• Nota del fioraio: ' + payload.notaCliente + '\n' : '';

  GmailApp.sendEmail(
    payload.emailCliente,
    '🌸 Aggiornamento richiesta [' + payload.codiceRichiesta + ']: ' + statoLabel + ' — ' + CONFIG.SHOP_NAME,
    'Ciao ' + nome + ',\n\n' +
      'la tua richiesta di mazzo su misura ha un aggiornamento:\n\n' +
      '• Codice richiesta: ' + payload.codiceRichiesta + '\n' +
      '• Nuovo stato: ' + statoLabel + '\n' +
      nota +
      '\nPuoi controllare lo stato in qualsiasi momento sul sito, con il codice qui sopra.\n\n' +
      CONFIG.SHOP_NAME + ' — Via Torrione, 8, Monte di Procida (NA)',
    { name: CONFIG.SHOP_NAME + ' — Sito Web' }
  );

  return jsonResponse({ ok: true, sent: true });
}

/**
 * 2. Upload autenticato dall'area admin per prodotti e gallerie catalogo.
 */
function handleAdminImageUpload(payload) {
  if (!payload.base64) {
    throw new Error('Nessun dato immagine ricevuto.');
  }

  const mimeType = payload.mimeType || 'image/jpeg';
  if (CONFIG.ALLOWED_MIME_TYPES.indexOf(mimeType) === -1) {
    throw new Error('Formato immagine non supportato.');
  }

  const bytes = Utilities.base64Decode(payload.base64);
  const subfolderName = sanitizeName(payload.folderName || 'Catalogo');
  const safeFileName =
    Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyyMMdd_HHmmss') +
    '_' +
    sanitizeName(payload.fileName || 'prodotto.jpg');

  const folder = getOrCreateSubfolder(subfolderName);
  const blob = Utilities.newBlob(bytes, mimeType, safeFileName);
  const file = folder.createFile(blob);

  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const fileId = file.getId();
  const url = 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1600';

  return jsonResponse({
    ok: true,
    fileId: fileId,
    url: url
  });
}

/**
 * 3. Invio Newsletter in CCN (BCC) agli iscritti attivi tramite GmailApp.
 */
function handleSendNewsletter(payload) {
  const recipients = payload.recipients;
  const subject = String(payload.subject || '').trim();
  const messageText = String(payload.message || '').trim();

  if (!Array.isArray(recipients) || recipients.length === 0) {
    throw new Error('Nessun destinatario valido selezionato.');
  }
  if (!subject || !messageText) {
    throw new Error('Oggetto e testo del messaggio sono obbligatori.');
  }

  // Filtra email valide ed elimina duplicati
  const uniqueEmails = [];
  recipients.forEach(function (email) {
    const clean = String(email || '').trim().toLowerCase();
    if (clean.indexOf('@') > 0 && uniqueEmails.indexOf(clean) === -1) {
      uniqueEmails.push(clean);
    }
  });

  const htmlBody =
    '<div style="font-family: Arial, sans-serif; color: #222522; max-width: 600px; margin: 0 auto; line-height: 1.6;">' +
    '<div style="background-color: #1F3A2E; color: #FFFFFF; padding: 20px 24px; border-radius: 10px 10px 0 0;">' +
    '<h2 style="margin: 0; font-size: 20px;">' + escapeHtmlGas(CONFIG.SHOP_NAME) + '</h2>' +
    '</div>' +
    '<div style="background-color: #FAF8F5; padding: 24px; border: 1px solid #E6E1D8; border-top: none; border-radius: 0 0 10px 10px;">' +
    '<p style="white-space: pre-line; margin-top: 0;">' + escapeHtmlGas(messageText) + '</p>' +
    '<hr style="border: none; border-top: 1px solid #E6E1D8; margin: 20px 0;" />' +
    '<p style="font-size: 12px; color: #5E635E; margin-bottom: 0;">' +
    'Ricevi questa comunicazione perché ti sei iscritto agli avvisi di ' + escapeHtmlGas(CONFIG.SHOP_NAME) + '.' +
    '</p>' +
    '</div>' +
    '</div>';

  // Invio a blocchi di 45 indirizzi in CCN per rispettare i limiti Gmail
  const batchSize = 45;
  let sentCount = 0;

  for (let i = 0; i < uniqueEmails.length; i += batchSize) {
    const chunk = uniqueEmails.slice(i, i + batchSize);
    GmailApp.sendEmail(CONFIG.FLORIST_EMAIL, subject, messageText, {
      bcc: chunk.join(','),
      htmlBody: htmlBody,
      name: CONFIG.SHOP_NAME
    });
    sentCount += chunk.length;
  }

  return jsonResponse({
    ok: true,
    sentCount: sentCount,
    remainingDailyQuota: MailApp.getRemainingDailyQuota()
  });
}

/* --- Helper Interni --- */

function getOrCreateSubfolder(subfolderName) {
  const rootFolders = DriveApp.getFoldersByName(CONFIG.ROOT_FOLDER_NAME);
  const rootFolder = rootFolders.hasNext()
    ? rootFolders.next()
    : DriveApp.createFolder(CONFIG.ROOT_FOLDER_NAME);

  const subFolders = rootFolder.getFoldersByName(subfolderName);
  return subFolders.hasNext()
    ? subFolders.next()
    : rootFolder.createFolder(subfolderName);
}

function sanitizeName(name) {
  return String(name)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
}

function escapeHtmlGas(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}