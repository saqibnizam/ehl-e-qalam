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

  protected readonly showWriterForm = signal(false);
  protected readonly editingWriterId = signal<string | null>(null);
  protected readonly writerName = signal('');
  protected readonly writerBio = signal('');
  protected readonly writerUid = signal<string | null>(null);
  protected readonly writerPhotoURL = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  private selectedFile: File | null = null;

  protected onFileSelected(event: any): void {
    const file = event.target.files?.[0];
    if (file) {
      this.selectedFile = file;
    }
  }

  protected startAddWriter(): void {
    this.editingWriterId.set(null);
    this.writerName.set('');
    this.writerBio.set('');
    this.writerUid.set('');
    this.writerPhotoURL.set(null);
    this.selectedFile = null;
    this.error.set(null);
    this.showWriterForm.set(true);
  }

  protected startEditWriter(writer: Writer): void {
    this.editingWriterId.set(writer.id);
    this.writerName.set(writer.name);
    this.writerBio.set(writer.bio);
    this.writerUid.set(writer.uid || '');
    this.writerPhotoURL.set(writer.photoURL);
    this.selectedFile = null;
    this.error.set(null);
    this.showWriterForm.set(true);
  }

  protected cancelWriterForm(): void {
    this.showWriterForm.set(false);
    this.editingWriterId.set(null);
    this.writerName.set('');
    this.writerBio.set('');
    this.writerUid.set('');
    this.writerPhotoURL.set(null);
    this.selectedFile = null;
    this.error.set(null);
  }

  protected async saveWriter(): Promise<void> {
    const name = this.writerName().trim();
    const bio = this.writerBio().trim();
    const uidInput = this.writerUid()?.trim() || null;

    if (!name) {
      this.error.set('براہِ کرم نام لکھیں۔');
      return;
    }

    this.busy.set(true);
    this.error.set(null);

    try {
      let id = this.editingWriterId();
      let photoURL = this.writerPhotoURL();

      if (id) {
        // Update existing writer
        if (this.selectedFile) {
          photoURL = await this.data.uploadWriterPhoto(id, this.selectedFile);
        }
        await this.data.updateWriter(id, {
          name,
          bio,
          uid: uidInput,
          photoURL,
        });
      } else {
        // Create new writer first
        id = await this.data.createWriter({
          name,
          bio,
          uid: uidInput,
          photoURL: null,
        });
        if (this.selectedFile) {
          photoURL = await this.data.uploadWriterPhoto(id, this.selectedFile);
          await this.data.updateWriter(id, { photoURL });
        }
      }

      this.writers.reload();
      this.cancelWriterForm();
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
    this.busy.set(true);
    try {
      await this.data.setRole(user.uid, newRole, user.writerId || null);
      this.users.reload();
    } catch (e) {
      console.error(e);
      alert('اختیار تبدیل کرنے میں خرابی پیش آئی۔');
    } finally {
      this.busy.set(false);
    }
  }

  protected async changeWriterLink(user: UserProfile, event: any): Promise<void> {
    const val = event.target.value;
    const newWriterId = val === 'null' || !val ? null : val;
    this.busy.set(true);
    try {
      await this.data.setRole(user.uid, user.role, newWriterId);
      this.users.reload();
    } catch (e) {
      console.error(e);
      alert('کالم نگار سے لنک کرنے میں خرابی پیش آئی۔');
    } finally {
      this.busy.set(false);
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
