import { Component, computed, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../../core/firebase';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { Role, UserProfile, Writer } from '../../core/models';
import { UrduDatePipe } from '../../shared/urdu-date.pipe';

@Component({
  selector: 'app-admin',
  imports: [FormsModule, UrduDatePipe],
  templateUrl: './admin.page.html',
  styleUrl: './admin.page.scss',
})
export class AdminPage {
  protected readonly auth = inject(AuthService);
  protected readonly data = inject(DataService);

  // Active navigation tab: 'writers' | 'users' | 'comments'
  protected readonly activeTab = signal<'writers' | 'users' | 'comments'>('writers');

  // ---------- WRITERS TAB ----------
  protected readonly writers = resource({
    loader: () => this.data.listWriters(),
  });

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  // ---------- MODAL FOR COMPLETE WRITER PROFILE ----------
  protected readonly showWriterProfileModal = signal(false);
  protected readonly selectedUserForModal = signal<UserProfile | null>(null);
  protected readonly modalName = signal('');
  protected readonly modalBio = signal('');
  protected readonly modalTagline = signal('');
  protected readonly modalFacebook = signal('');
  protected readonly modalTwitter = signal('');
  protected readonly modalWebsite = signal('');
  protected readonly modalPhotoURL = signal<string | null>(null);
  protected readonly modalPreviousRole = signal<Role>('reader');
  private modalFileSelected: File | null = null;

  protected openWriterModal(user: UserProfile): void {
    this.selectedUserForModal.set(user);
    this.modalPreviousRole.set(user.role);

    this.modalName.set((user as any).name || user.displayName || '');
    this.modalBio.set((user as any).bio || '');
    this.modalTagline.set((user as any).tagline || '');
    this.modalFacebook.set((user as any).facebook || '');
    this.modalTwitter.set((user as any).twitter || '');
    this.modalWebsite.set((user as any).website || '');
    this.modalPhotoURL.set(user.photoURL || null);
    this.modalFileSelected = null;

    this.showWriterProfileModal.set(true);
    this.error.set(null);
  }

  protected closeWriterModal(): void {
    this.showWriterProfileModal.set(false);
    this.selectedUserForModal.set(null);
    this.modalFileSelected = null;
    this.error.set(null);
  }

  protected onModalFileSelected(event: any): void {
    const file = event.target.files?.[0];
    if (file) {
      this.modalFileSelected = file;
    }
  }

  protected startEditWriter(writer: any): void {
    const user: UserProfile = {
      uid: writer.id,
      email: writer.email || null,
      displayName: writer.name || null,
      photoURL: writer.photoURL || null,
      role: 'writer',
      ...writer,
    };
    this.openWriterModal(user);
  }

  protected async saveWriterProfile(): Promise<void> {
    const user = this.selectedUserForModal();
    if (!user) return;

    const name = this.modalName().trim();
    const bio = this.modalBio().trim();
    const tagline = this.modalTagline().trim() || null;
    const facebook = this.modalFacebook().trim() || null;
    const twitter = this.modalTwitter().trim() || null;
    const website = this.modalWebsite().trim() || null;

    if (!name) {
      this.error.set('براہِ کرم نام لکھیں۔');
      return;
    }

    this.busy.set(true);
    this.error.set(null);

    try {
      let photoURL = this.modalPhotoURL();
      if (this.modalFileSelected) {
        photoURL = await this.data.uploadWriterPhoto(user.uid, this.modalFileSelected);
      }

      await this.data.updateUserWriterProfile(user.uid, {
        role: 'writer' satisfies Role,
        name,
        displayName: name,
        bio,
        tagline,
        facebook,
        twitter,
        website,
        photoURL,
        likeCount: (user as any).likeCount ?? 0,
        columnCount: (user as any).columnCount ?? 0,
      });

      this.closeWriterModal();
      this.users.reload();
      this.writers.reload();
    } catch (e) {
      console.error(e);
      this.error.set('معلومات محفوظ کرنے میں خرابی پیش آئی۔');
    } finally {
      this.busy.set(false);
    }
  }

  protected async deleteWriter(id: string, photoURL: string | null): Promise<void> {
    if (!confirm('کیا آپ واقعی اس کالم نگار کو حذف کرنا چاہتے ہیں؟ اس سے ان کے تمام کالم، تبصرے اور لائکس بھی حذف ہو جائیں گے۔')) {
      return;
    }

    this.busy.set(true);
    try {
      if (photoURL) {
        await this.data.deletePhoto(photoURL);
      }
      await this.data.deleteWriter(id);
      this.writers.reload();
      this.users.reload();
    } catch (e) {
      console.error(e);
      alert('کالم نگار کو حذف کرنے میں خرابی پیش آئی۔');
    } finally {
      this.busy.set(false);
    }
  }

  // ---------- USERS TAB ----------
  protected readonly users = resource({
    loader: () => this.data.listUsers(),
  });

  protected async changeRole(user: UserProfile, event: any): Promise<void> {
    const newRole = event.target.value as Role;
    if (newRole === 'writer') {
      this.openWriterModal(user);
      // Revert select dropdown value in case they cancel
      event.target.value = user.role;
      return;
    }

    if (confirm('کیا آپ واقعی اس صارف کا اختیار تبدیل کرنا چاہتے ہیں؟')) {
      this.busy.set(true);
      try {
        await this.data.setRole(user.uid, newRole);
        this.users.reload();
        this.writers.reload();
      } catch (e) {
        console.error(e);
        alert('اختیار تبدیل کرنے میں خرابی پیش آئی۔');
      } finally {
        this.busy.set(false);
      }
    } else {
      event.target.value = user.role;
    }
  }

  // ---------- COMMENTS TAB ----------
  protected readonly comments = resource({
    loader: async () => {
      const snap = await getDocs(
        query(collection(db, 'comments'), orderBy('createdAt', 'desc'), limit(100))
      );
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as any);
    },
  });

  protected async deleteComment(id: string, columnId: string): Promise<void> {
    if (!confirm('کیا آپ واقعی یہ تبصرہ حذف کرنا چاہتے ہیں؟')) return;

    this.busy.set(true);
    try {
      await this.data.deleteComment(id, columnId);
      this.comments.reload();
    } catch (e) {
      console.error(e);
      alert('تبصرہ حذف کرنے میں خرابی پیش آئی۔');
    } finally {
      this.busy.set(false);
    }
  }
}
