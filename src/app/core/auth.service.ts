import { Injectable, computed, signal } from '@angular/core';
import {
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { Role, UserProfile } from './models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<User | null>(null);
  readonly profile = signal<UserProfile | null>(null);
  /** False until the first onAuthStateChanged fires, so guards don't race the SDK. */
  readonly ready = signal(false);

  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly role = computed<Role>(() => this.profile()?.role ?? 'reader');
  readonly isAdmin = computed(() => this.role() === 'admin');
  readonly isWriter = computed(() => this.role() === 'writer' || this.isAdmin());
  readonly writerId = computed(() => {
    const p = this.profile();
    return (p && (p.role === 'writer' || p.role === 'admin')) ? p.uid : null;
  });

  private resolveReady!: () => void;
  private readonly readyPromise = new Promise<void>((r) => (this.resolveReady = r));

  constructor() {
    onAuthStateChanged(auth, async (user) => {
      this.user.set(user);
      this.profile.set(user ? await this.loadOrCreateProfile(user) : null);
      this.ready.set(true);
      this.resolveReady();
    });
  }

  /**
   * Resolves once the persisted session is restored *and* the role profile is
   * loaded — guards must not read `isAdmin()` before the profile lands.
   */
  whenReady(): Promise<void> {
    return this.readyPromise;
  }

  async signInWithGoogle(): Promise<void> {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error: any) {
      if (
        error?.code === 'auth/popup-blocked' ||
        error?.code === 'auth/popup-closed-by-user' ||
        error?.code === 'auth/cancelled-popup-request'
      ) {
        // Fallback to redirect if popup is blocked or closed/cancelled
        await signInWithRedirect(auth, new GoogleAuthProvider());
      } else {
        throw error;
      }
    }
  }

  async signOut(): Promise<void> {
    await signOut(auth);
  }

  private async loadOrCreateProfile(user: User): Promise<UserProfile> {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);

    if (snap.exists()) {
      return { uid: user.uid, ...snap.data() } as UserProfile;
    }

    // First sign-in: everyone starts as a reader. An admin promotes from there.
    const profile: UserProfile = {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      photoURL: user.photoURL,
      role: 'reader',
    };
    await setDoc(ref, { ...profile, createdAt: serverTimestamp() });
    return profile;
  }
}
