// Only the pieces of Firebase the game uses, bundled into one ES module (vendor/firebase/firebase.js).
// Rebuild (npm i firebase@11 esbuild first): npx esbuild tools/firebase-entry.js --bundle --format=esm --minify --outfile=vendor/firebase/firebase.js
export { initializeApp } from 'firebase/app';
export {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithPopup,
  GoogleAuthProvider, sendPasswordResetEmail, signOut, deleteUser, connectAuthEmulator,
} from 'firebase/auth';
export {
  getFirestore, connectFirestoreEmulator, doc, collection, getDoc, getDocs, setDoc, deleteDoc,
  query, where, orderBy, limit, getCount, runTransaction, writeBatch, serverTimestamp, Timestamp,
} from 'firebase/firestore/lite';
