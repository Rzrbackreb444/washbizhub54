import { initializeApp } from 'firebase/app';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  logEvent,
  type Analytics,
} from 'firebase/analytics';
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
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ADMIN_EMAILS,
  isAdminUser,
  isVerifiedAdminUser,
} from './admin-access';

export { ADMIN_EMAILS, isAdminUser, isVerifiedAdminUser };

export const WORKSPACE_SCOPE = 'broker_admin' as const;

// Pair the provisioned aqueous-botany-443204-v4 config with the GA4-linked Web App ID & measurementId
const ANALYTICS_WEB_APP_ID = '1:999965319470:web:3f5fd8b6a8ceda8f291abf';
const ANALYTICS_MEASUREMENT_ID = 'G-WEND32V6EW';

const resolvedFirebaseConfig = {
  ...firebaseConfig,
  appId: firebaseConfig.measurementId ? firebaseConfig.appId : ANALYTICS_WEB_APP_ID,
  measurementId: firebaseConfig.measurementId || ANALYTICS_MEASUREMENT_ID,
};

const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-washbizhub1-363f386e-732c-4d59-af95-0f33bebcb141';

export const app = initializeApp(resolvedFirebaseConfig);
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const analyticsPromise: Promise<Analytics | null> =
  typeof window !== 'undefined' && Boolean(resolvedFirebaseConfig.measurementId)
    ? isAnalyticsSupported()
        .then((supported) => (supported ? getAnalytics(app) : null))
        .catch(() => null)
    : Promise.resolve(null);

export function trackPageView(pagePath: string, pageTitle?: string): void {
  void analyticsPromise.then((analytics) => {
    if (!analytics) return;
    logEvent(analytics, 'page_view', {
      page_path: pagePath,
      page_location: typeof window !== 'undefined' ? window.location.href : pagePath,
      page_title:
        pageTitle ?? (typeof document !== 'undefined' ? document.title : 'WashBizHub'),
    });
  });
}

export function trackAnalyticsEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  void analyticsPromise.then((analytics) => {
    if (!analytics) return;
    logEvent(analytics, eventName, params);
  });
}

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
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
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
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isAuthorizedAdminUser(
  user: User | null,
  firestoreRole?: string | null
): boolean {
  if (!user) return false;
  return isVerifiedAdminUser({
    email: user.email,
    emailVerified: user.emailVerified,
    role: firestoreRole,
  });
}

export async function fetchFirestoreUserRole(uid: string): Promise<string | null> {
  if (!uid) return null;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', uid));
    if (adminSnap.exists()) return 'admin';
  } catch {
    // Expected when non-admin reads restricted doc
  }
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      const role = userSnap.data()?.role;
      return typeof role === 'string' ? role : null;
    }
  } catch {
    // Expected if profile doc does not exist yet
  }
  return null;
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutAdmin(): Promise<void> {
  await signOut(auth);
}

export function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Firestore client is offline.');
    }
    // Permission errors on /test/connection are expected due to default-deny security rules.
  }
}

void testConnection();
