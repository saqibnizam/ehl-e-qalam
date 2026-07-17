import { Component, computed, inject, resource, signal, effect } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { Column } from '../../core/models';
import { UrduDatePipe } from '../../shared/urdu-date.pipe';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, FormsModule, UrduDatePipe],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export class DashboardPage {
  protected readonly auth = inject(AuthService);
  protected readonly data = inject(DataService);
  private readonly router = inject(Router);

  // Active writer ID selection for Admin, or default to logged-in writer's ID
  protected readonly activeWriterId = signal<string | null>(null);

  protected readonly selectedWriterId = computed(() => {
    return this.activeWriterId() || this.auth.writerId();
  });

  // Resource to load all writers for admin selection dropdown
  protected readonly writersList = resource({
    loader: () => this.data.listWriters(),
  });

  // Resource to load details of the selected writer
  protected readonly writer = resource({
    params: () => this.selectedWriterId(),
    loader: ({ params }) => (params ? this.data.getWriter(params) : Promise.resolve(null)),
  });

  // Resource to load columns of the selected writer
  protected readonly columns = resource({
    params: () => this.selectedWriterId(),
    loader: ({ params }) => (params ? this.data.listColumns(params) : Promise.resolve([])),
  });

  // Form states
  protected readonly showForm = signal(false);
  protected readonly editingColumnId = signal<string | null>(null);
  protected readonly colTitle = signal('');
  protected readonly colBody = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // If the user's writerId changes (or becomes available), synchronize
    effect(() => {
      const wid = this.auth.writerId();
      if (wid && !this.activeWriterId()) {
        this.activeWriterId.set(wid);
      }
    });
  }

  protected startAdd(): void {
    this.editingColumnId.set(null);
    this.colTitle.set('');
    this.colBody.set('');
    this.error.set(null);
    this.showForm.set(true);
  }

  protected startEdit(col: Column): void {
    this.editingColumnId.set(col.id);
    this.colTitle.set(col.title);
    this.colBody.set(col.body);
    this.error.set(null);
    this.showForm.set(true);
  }

  protected cancelForm(): void {
    this.showForm.set(false);
    this.editingColumnId.set(null);
    this.colTitle.set('');
    this.colBody.set('');
    this.error.set(null);
  }

  protected async saveColumn(): Promise<void> {
    const title = this.colTitle().trim();
    const body = this.colBody().trim();
    const writerId = this.selectedWriterId();
    const writerName = this.writer.value()?.name;

    if (!title || !body) {
      this.error.set('براہِ کرم تمام فیلڈز پُر کریں۔');
      return;
    }
    if (!writerId || !writerName) {
      this.error.set('کالم نگار کی معلومات غائب ہیں۔');
      return;
    }

    this.busy.set(true);
    this.error.set(null);

    try {
      if (this.editingColumnId()) {
        await this.data.updateColumn(this.editingColumnId()!, { title, body });
      } else {
        await this.data.createColumn({
          writerId,
          writerName,
          title,
          body,
        });
      }
      this.columns.reload();
      this.cancelForm();
    } catch (e) {
      console.error(e);
      this.error.set('کالم محفوظ کرنے میں خرابی پیش آئی۔');
    } finally {
      this.busy.set(false);
    }
  }

  protected async deleteColumn(id: string): Promise<void> {
    if (!confirm('کیا آپ واقعی یہ کالم حذف کرنا چاہتے ہیں؟')) return;

    this.busy.set(true);
    try {
      await this.data.deleteColumn(id);
      this.columns.reload();
      // If we were editing this column, close the form
      if (this.editingColumnId() === id) {
        this.cancelForm();
      }
    } catch (e) {
      console.error(e);
      alert('کالم حذف کرنے میں خرابی پیش آئی۔');
    } finally {
      this.busy.set(false);
    }
  }
}
