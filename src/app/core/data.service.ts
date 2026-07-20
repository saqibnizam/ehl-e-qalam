import { Injectable } from '@angular/core';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebase';
import { Column, Comment, Role, UserProfile, Writer } from './models';

@Injectable({ providedIn: 'root' })
export class DataService {
  // ---------- Writers ----------

  async listWriters(): Promise<Writer[]> {
    const snap = await getDocs(query(collection(db, 'users'), where('role', '==', 'writer')));
    const writers = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: data['name'] || data['displayName'] || 'گمنام',
        photoURL: data['photoURL'] || null,
        bio: data['bio'] || '',
        uid: d.id,
        likeCount: data['likeCount'] || 0,
        columnCount: data['columnCount'] || 0,
        createdAt: data['createdAt'],
        tagline: data['tagline'] || '',
        facebook: data['facebook'] || '',
        twitter: data['twitter'] || '',
        website: data['website'] || '',
      } as Writer;
    });
    writers.sort((a, b) => (b.likeCount || 0) - (a.likeCount || 0));
    return writers;
  }

  async getWriter(id: string): Promise<Writer | null> {
    const snap = await getDoc(doc(db, 'users', id));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (data['role'] !== 'writer' && data['role'] !== 'admin') return null;
    return {
      id: snap.id,
      name: data['name'] || data['displayName'] || 'گمنام',
      photoURL: data['photoURL'] || null,
      bio: data['bio'] || '',
      uid: snap.id,
      likeCount: data['likeCount'] || 0,
      columnCount: data['columnCount'] || 0,
      createdAt: data['createdAt'],
      tagline: data['tagline'] || '',
      facebook: data['facebook'] || '',
      twitter: data['twitter'] || '',
      website: data['website'] || '',
    } as Writer;
  }

  async createWriter(data: Pick<Writer, 'name' | 'bio' | 'uid' | 'photoURL'>): Promise<string> {
    // Legacy fallback, write to users collection under data.uid
    if (data.uid) {
      await updateDoc(doc(db, 'users', data.uid), {
        role: 'writer' satisfies Role,
        name: data.name,
        bio: data.bio,
        photoURL: data.photoURL,
      });
      return data.uid;
    }
    const created = await addDoc(collection(db, 'users'), {
      ...data,
      role: 'writer' satisfies Role,
      likeCount: 0,
      columnCount: 0,
      createdAt: serverTimestamp(),
    });
    return created.id;
  }

  async updateWriter(id: string, data: Partial<Writer>): Promise<void> {
    await updateDoc(doc(db, 'users', id), data as any);
  }

  async updateUserWriterProfile(uid: string, data: any): Promise<void> {
    await updateDoc(doc(db, 'users', uid), data);
  }

  /** Removes the writer along with every column, like and comment beneath them. */
  async deleteWriter(id: string): Promise<void> {
    const columns = await this.listColumns(id);
    for (const column of columns) await this.deleteColumn(column.id);
    await updateDoc(doc(db, 'users', id), {
      role: 'reader' satisfies Role,
      bio: null,
      tagline: null,
      facebook: null,
      twitter: null,
      website: null,
      likeCount: 0,
      columnCount: 0,
    });
  }

  // ---------- Columns ----------

  async listColumns(writerId: string): Promise<Column[]> {
    const snap = await getDocs(
      query(collection(db, 'columns'), where('writerId', '==', writerId), orderBy('createdAt', 'desc')),
    );
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Column);
  }

  async listAllColumns(max = 100): Promise<Column[]> {
    const snap = await getDocs(query(collection(db, 'columns'), orderBy('createdAt', 'desc'), limit(max)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Column);
  }

  async getColumn(id: string): Promise<Column | null> {
    const snap = await getDoc(doc(db, 'columns', id));
    return snap.exists() ? ({ id: snap.id, ...snap.data() } as Column) : null;
  }

  async createColumn(data: Pick<Column, 'writerId' | 'writerName' | 'title' | 'body'>): Promise<string> {
    const created = await addDoc(collection(db, 'columns'), {
      ...data,
      likeCount: 0,
      commentCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', data.writerId), { columnCount: increment(1) });
    return created.id;
  }

  async updateColumn(id: string, data: Pick<Column, 'title' | 'body'>): Promise<void> {
    await updateDoc(doc(db, 'columns', id), { ...data, updatedAt: serverTimestamp() });
  }

  /** Deletes a column and its likes/comments, then repairs the writer's counters. */
  async deleteColumn(id: string): Promise<void> {
    const column = await this.getColumn(id);
    if (!column) return;

    const [likes, comments] = await Promise.all([
      getDocs(collection(db, 'columns', id, 'likes')),
      getDocs(query(collection(db, 'comments'), where('columnId', '==', id))),
    ]);

    const batch = writeBatch(db);
    likes.docs.forEach((d) => batch.delete(d.ref));
    comments.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'columns', id));
    batch.update(doc(db, 'users', column.writerId), {
      columnCount: increment(-1),
      likeCount: increment(-column.likeCount),
    });
    await batch.commit();
  }

  // ---------- Likes ----------

  async hasLiked(columnId: string, uid: string): Promise<boolean> {
    const snap = await getDoc(doc(db, 'columns', columnId, 'likes', uid));
    return snap.exists();
  }

  /**
   * Toggles a like. Runs in a transaction so the like doc and both denormalised
   * counters (column + writer) can never drift apart.
   * @returns the like state after the toggle.
   */
  async toggleLike(columnId: string, writerId: string, uid: string): Promise<boolean> {
    return runTransaction(db, async (tx) => {
      const likeRef = doc(db, 'columns', columnId, 'likes', uid);
      const liked = (await tx.get(likeRef)).exists();
      const delta = liked ? -1 : 1;

      if (liked) tx.delete(likeRef);
      else tx.set(likeRef, { uid, createdAt: serverTimestamp() });

      tx.update(doc(db, 'columns', columnId), { likeCount: increment(delta) });
      tx.update(doc(db, 'users', writerId), { likeCount: increment(delta) });
      return !liked;
    });
  }

  // ---------- Comments ----------

  async listComments(columnId: string): Promise<Comment[]> {
    const snap = await getDocs(
      query(collection(db, 'comments'), where('columnId', '==', columnId), orderBy('createdAt', 'desc')),
    );
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Comment);
  }

  async addComment(data: Pick<Comment, 'columnId' | 'uid' | 'displayName' | 'photoURL' | 'text'>): Promise<void> {
    const batch = writeBatch(db);
    batch.set(doc(collection(db, 'comments')), { ...data, createdAt: serverTimestamp() });
    batch.update(doc(db, 'columns', data.columnId), { commentCount: increment(1) });
    await batch.commit();
  }

  async deleteComment(id: string, columnId: string): Promise<void> {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'comments', id));
    batch.update(doc(db, 'columns', columnId), { commentCount: increment(-1) });
    await batch.commit();
  }

  // ---------- Users (admin) ----------

  async listUsers(): Promise<UserProfile[]> {
    const snap = await getDocs(collection(db, 'users'));
    return snap.docs.map((d) => ({ uid: d.id, ...d.data() }) as UserProfile);
  }

  async setRole(uid: string, role: Role): Promise<void> {
    await updateDoc(doc(db, 'users', uid), { role });
  }

  // ---------- Storage ----------

  async uploadWriterPhoto(writerId: string, file: File): Promise<string> {
    const path = `writers/${writerId}/${Date.now()}-${file.name}`;
    const fileRef = ref(storage, path);
    await uploadBytes(fileRef, file);
    return getDownloadURL(fileRef);
  }

  async deletePhoto(url: string): Promise<void> {
    try {
      await deleteObject(ref(storage, url));
    } catch {
      // Already gone, or an external URL we don't own — nothing to clean up.
    }
  }
}
