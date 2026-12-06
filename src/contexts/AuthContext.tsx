import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { DEFAULT_BRANCH_ID, initializeBranchIfMissing, touchLastActivity } from '../services/erpTransactions';
import { BranchConfig, UserProfile, UserRole } from '../types/erp';

const BOOTSTRAPPED_OWNER_EMAIL = 'diegofrritas.1@gmail.com';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  branch: BranchConfig | null;
  authReady: boolean;
  dbConnected: boolean;
  effectiveRole: UserRole;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [branch, setBranch] = useState<BranchConfig | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dbConnected, setDbConnected] = useState(true);

  useEffect(() => {
    testConnection().then((ok) => setDbConnected(ok));
  }, []);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubBranch: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubBranch) {
        unsubBranch();
        unsubBranch = null;
      }

      setFirebaseUser(user);

      if (!user) {
        setProfile(null);
        setBranch(null);
        setAuthReady(true);
        return;
      }

      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        const isBootOwner =
          user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL;

        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: user.uid,
            name: user.displayName || user.email?.split('@')[0] || 'Usuário',
            email: user.email || '',
            role: isBootOwner ? 'OWNER' : 'PENDING',
            branchId: DEFAULT_BRANCH_ID,
            active: isBootOwner,
            lastActivityAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await touchLastActivity(user.uid);
        }

        if (isBootOwner) {
          await initializeBranchIfMissing({
            uid: user.uid,
            name: user.displayName || 'Proprietário',
            role: 'OWNER',
          });
        }

        unsubProfile = onSnapshot(
          userRef,
          (docSnap) => {
            if (docSnap.exists()) {
              setProfile(docSnap.data() as UserProfile);
            }
            setAuthReady(true);
          },
          (err) => {
            handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
          },
        );

        unsubBranch = onSnapshot(
          doc(db, 'branches', DEFAULT_BRANCH_ID),
          (bSnap) => {
            if (bSnap.exists()) {
              setBranch(bSnap.data() as BranchConfig);
            }
          },
          () => {
            // Pending users don't have staff access to branches yet
          },
        );
      } catch (err) {
        setAuthReady(true);
        console.error('Erro ao sincronizar perfil:', err);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubBranch) unsubBranch();
    };
  }, []);

  const effectiveRole: UserRole = !profile || !profile.active ? 'PENDING' : profile.role;

  const loginWithGoogle = async () => {
    await signInWithPopup(auth, googleAuthProvider);
  };

  const loginWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const sendResetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const logout = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        branch,
        authReady,
        dbConnected,
        effectiveRole,
        loginWithGoogle,
        loginWithEmail,
        sendResetPassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
