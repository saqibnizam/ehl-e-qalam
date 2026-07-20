import { Timestamp } from 'firebase/firestore';

export type Role = 'reader' | 'writer' | 'admin';

/** One document per signed-in user. Role drives every guard in the app. */
export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  role: Role;
  createdAt?: Timestamp;
  // Writer-specific fields on the user document
  name?: string;
  bio?: string;
  tagline?: string | null;
  facebook?: string | null;
  twitter?: string | null;
  website?: string | null;
  likeCount?: number;
  columnCount?: number;
}

export interface Writer {
  id: string;
  name: string;
  photoURL: string | null;
  bio: string;
  /** Auth uid allowed to manage this writer's columns. Null until claimed. */
  uid: string | null;
  /** Denormalised sum of likes across the writer's columns. */
  likeCount: number;
  columnCount: number;
  createdAt?: Timestamp;
  tagline?: string | null;
  facebook?: string | null;
  twitter?: string | null;
  website?: string | null;
}

export interface Column {
  id: string;
  writerId: string;
  writerName: string;
  title: string;
  body: string;
  likeCount: number;
  commentCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Comment {
  id: string;
  columnId: string;
  uid: string;
  displayName: string | null;
  photoURL: string | null;
  text: string;
  createdAt?: Timestamp;
}
