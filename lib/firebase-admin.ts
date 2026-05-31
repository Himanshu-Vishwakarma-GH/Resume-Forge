/**
 * Firebase Admin SDK — SERVER SIDE ONLY
 * Never import this in client components.
 */
import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

let adminApp: App;

function getAdminApp(): App {
  if (adminApp) return adminApp;
  const existing = getApps().find((a) => a.name === 'admin');
  if (existing) {
    adminApp = existing;
    return adminApp;
  }

  adminApp = initializeApp(
    {
      credential: cert({
        projectId:   process.env.FIREBASE_PROJECT_ID!,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
        privateKey:  process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      }),
    },
    'admin'
  );
  return adminApp;
}

export const adminAuth = () => getAuth(getAdminApp());
export const adminDb   = () => getFirestore(getAdminApp());

/**
 * Verify a Firebase ID token and return the decoded payload.
 * Throws if the token is invalid or expired.
 */
export async function verifyIdToken(token: string) {
  return adminAuth().verifyIdToken(token);
}
