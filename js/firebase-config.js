/* ==========================================================================
   DITELO CON I FIORI — Inizializzazione Firebase SDK (v10 Modular CDN)
   ========================================================================== */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyA6GudsnnCr4-zKNVBFkHX_ramMrfGgriI",
  authDomain: "ditelo-con-i-fiori.firebaseapp.com",
  projectId: "ditelo-con-i-fiori",
  storageBucket: "ditelo-con-i-fiori.firebasestorage.app",
  messagingSenderId: "621700213109",
  appId: "1:621700213109:web:4913f826b09a5efc6dcb3c"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);