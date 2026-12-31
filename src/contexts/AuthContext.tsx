import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_OWNER_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { canAccessModule, type ModuleId, type UserProfile } from '../lib/types';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  authError: string | null;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  canView: (module: ModuleId) => boolean;
  isOwner: boolean;
  isOwnerOrManager: boolean;
  isFinance: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const loadOrBootstrapProfile = async (user: User): Promise<UserProfile | null> => {
    const userRef = doc(db, 'users', user.uid);
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        return snap.data() as UserProfile;
      }

      const isOwnerEmail =
        user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();

      const newProfile: UserProfile = {
        uid: user.uid,
        email: user.email || '',
        displayName: (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120),
        role: isOwnerEmail ? 'owner' : 'staff',
        status: isOwnerEmail ? 'active' : 'pending',
        department: isOwnerEmail ? 'Management' : 'Operations',
        designation: isOwnerEmail ? 'Business Owner' : 'Team Member',
        photoURL: user.photoURL || '',
      };

      await setDoc(userRef, {
        ...newProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return newProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  };

  useEffect(() => {
    const checkRedirect = async () => {
      try {
        const result = await getRedirectResult(auth);
        if (result?.user) {
          const prof = await loadOrBootstrapProfile(result.user);
          setProfile(prof);
        }
      } catch (err) {
        console.error('Redirect result error:', err);
      }
    };
    void checkRedirect();

    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);
      if (!user) {
        setProfile(null);
        setAuthReady(true);
        return;
      }
      try {
        const prof = await loadOrBootstrapProfile(user);
        setProfile(prof);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load user profile.');
        setProfile(null);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const signInWithGoogle = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      // Use redirect for Capacitor/Electron apps to avoid unauthorized domain popup issues
      const isNativeApp = window.location.protocol === 'capacitor:' || window.location.hostname === 'localhost';

      if (isNativeApp) {
        await signInWithRedirect(auth, googleProvider);
      } else {
        await signInWithPopup(auth, googleProvider);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or failed.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
  };

  const refreshProfile = async () => {
    if (!firebaseUser) return;
    const prof = await loadOrBootstrapProfile(firebaseUser);
    setProfile(prof);
  };

  const role = profile?.role || 'staff';
  const active = profile?.status === 'active';

  const value: AuthContextValue = {
    firebaseUser,
    profile,
    authReady,
    authError,
    signingIn,
    signInWithGoogle,
    logout,
    refreshProfile,
    canView: (mod) => active && canAccessModule(role, mod),
    isOwner: active && role === 'owner',
    isOwnerOrManager: active && (role === 'owner' || role === 'manager'),
    isFinance: active && (role === 'owner' || role === 'manager' || role === 'accountant'),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
