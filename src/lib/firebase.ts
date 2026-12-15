import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { generateReferralCode, isFounderEmail } from '../shared/catalog';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      databaseId,
    );
  } catch {
    return getFirestore(app, databaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionChecked = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionChecked) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      try {
        await new Promise((r) => setTimeout(r, 1200));
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (
          retryError instanceof Error &&
          retryError.message.includes('the client is offline')
        ) {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
  }
}

export const signInWithGoogle = () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
};
export const logOutFirebase = () => signOut(auth);

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export async function ensureFirestoreUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const displayName = (user.displayName || user.email?.split('@')[0] || 'Creator').slice(0, 120);
      const email = (user.email || '').slice(0, 254);
      const isAdmin = user.emailVerified === true && isFounderEmail(email);
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        walletBalancePaise: 0,
        totalSpentPaise: 0,
        vipTier: 'Starter',
        referralCode: generateReferralCode(displayName, user.uid),
        isAdmin,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    // Log structured Firestore error info without blocking Cloud SQL primary auth flow
    try {
      handleFirestoreError(error, OperationType.WRITE, path);
    } catch {
      // Structured error already logged for diagnostics
    }
  }
}

export async function mirrorDepositToFirestore(params: {
  utr: string;
  userUid: string;
  amountPaise: number;
  aiVerified: boolean;
}): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== params.userUid) return;
  const path = `upi_deposits/${params.utr}`;
  try {
    await setDoc(doc(db, 'upi_deposits', params.utr), {
      utr: params.utr,
      userUid: params.userUid,
      amountPaise: Math.round(params.amountPaise),
      aiVerified: Boolean(params.aiVerified),
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, path);
    } catch {
      // Non-blocking mirror (PostgreSQL holds authoritative duplicate-UTR lock)
    }
  }
}

export async function mirrorOrderToFirestore(params: {
  orderCode: string;
  userUid: string;
  serviceId: number;
  serviceName: string;
  platform: string;
  link: string;
  quantity: number;
  chargedPaise: number;
  status: string;
  deliveredCount: number;
  refillProtected: boolean;
}): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== params.userUid) return;
  const safeId = params.orderCode.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `orders/${safeId}`;
  try {
    await setDoc(doc(db, 'orders', safeId), {
      orderCode: safeId,
      userUid: params.userUid,
      serviceId: params.serviceId,
      serviceName: params.serviceName.slice(0, 140),
      platform: params.platform,
      link: params.link.slice(0, 512),
      quantity: params.quantity,
      chargedPaise: params.chargedPaise,
      status: params.status,
      deliveredCount: params.deliveredCount,
      refillProtected: params.refillProtected,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, path);
    } catch {
      // Non-blocking mirror
    }
  }
}
