/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  signInWithPopup,
  GoogleAuthProvider
} from 'firebase/auth';
import { auth } from '../lib/firebase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // Holds redirects to /admin until signup finishes creating the restaurant doc
  // (prevents Dashboard auto-provisioning from overwriting the chosen name).
  const isProvisioningRef = useRef(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, u => {
      if (isProvisioningRef.current && u) return;
      setUser(u);
      setLoading(false);
    });
    return unsub;
  }, []);

  const login = async (email, password) => {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    setUser(cred.user);
    return cred;
  };
  const signup = async (email, password, onCreated) => {
    isProvisioningRef.current = Boolean(onCreated);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (onCreated) {
        await onCreated(cred.user);
      }
      isProvisioningRef.current = false;
      setUser(cred.user);
      return cred;
    } catch (err) {
      isProvisioningRef.current = false;
      throw err;
    }
  };
  const logout = () => signOut(auth);
  const resetPassword = (email) => sendPasswordResetEmail(auth, email);
  const signInWithGoogle = async () => {
    const cred = await signInWithPopup(auth, new GoogleAuthProvider());
    setUser(cred.user);
    return cred;
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout, resetPassword, signInWithGoogle }}>
      {!loading && children}
    </AuthContext.Provider>
  );
}

// Hook colocated with its provider (HMR fast-refresh tradeoff is intentional)
export function useAuth() {
  return useContext(AuthContext);
}
