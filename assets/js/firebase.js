// Firebase (mesmo projeto da Soulmask Fantasfor Wiki e da loja do GDMbot): usado só para ler o mural de apoiadores.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDaUlPpU9DZxLqxIINrvsUeWNdv8J-FmkU',
  authDomain: 'gdmbot-141e7.firebaseapp.com',
  projectId: 'gdmbot-141e7',
  appId: '1:671420542572:web:af2972da507c63631f7249'
};
const FIREBASE_VERSION = '10.14.1';
const SDK = (name) => `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-${name}.js`;

let fbPromise = null;
export function loadFirebase() {
  if (!fbPromise) {
    fbPromise = Promise.all([import(SDK('app')), import(SDK('firestore'))])
      .then(([appMod, store]) => {
        const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
        return { db: store.getFirestore(app), store };
      })
      .catch((e) => { fbPromise = null; throw e; });
  }
  return fbPromise;
}
