import { Component, computed, inject, input, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { UrduDatePipe } from '../../shared/urdu-date.pipe';

@Component({
  selector: 'app-writer',
  imports: [RouterLink, FormsModule, UrduDatePipe],
  templateUrl: './writer.page.html',
  styleUrl: './writer.page.scss',
})
export class WriterPage {
  /** Bound from the route via withComponentInputBinding. */
  readonly writerId = input.required<string>();
  readonly columnId = input<string>();

  private readonly data = inject(DataService);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);

  protected readonly writer = resource({
    params: () => this.writerId(),
    loader: ({ params }) => this.data.getWriter(params),
  });

  protected readonly columns = resource({
    params: () => this.writerId(),
    loader: ({ params }) => this.data.listColumns(params),
  });

  /** The route's column when given, otherwise the writer's latest. */
  protected readonly selected = computed(() => {
    const list = this.columns.value() ?? [];
    const id = this.columnId();
    return (id ? list.find((c) => c.id === id) : list[0]) ?? null;
  });

  protected readonly comments = resource({
    params: () => this.selected()?.id,
    loader: ({ params }) => (params ? this.data.listComments(params) : Promise.resolve([])),
  });

  protected readonly liked = resource({
    params: () => {
      const uid = this.auth.user()?.uid;
      const columnId = this.selected()?.id;
      return uid && columnId ? { uid, columnId } : undefined;
    },
    loader: ({ params }) => this.data.hasLiked(params.columnId, params.uid),
  });

  /** Local overlay so the heart reacts instantly without a Firestore round-trip. */
  private readonly likeDelta = signal(0);
  protected readonly busy = signal(false);
  protected readonly commentText = signal('');
  protected readonly error = signal<string | null>(null);

  protected readonly likeCount = computed(() => (this.selected()?.likeCount ?? 0) + this.likeDelta());
  protected readonly isLiked = computed(() => {
    const base = this.liked.value() ?? false;
    return this.likeDelta() === 0 ? base : this.likeDelta() > 0;
  });

  protected select(columnId: string): void {
    this.likeDelta.set(0);
    this.router.navigate(['/writer', this.writerId(), 'column', columnId]);
  }

  protected async toggleLike(): Promise<void> {
    const column = this.selected();
    const uid = this.auth.user()?.uid;
    if (!column) return;
    if (!uid) {
      this.router.navigate(['/login']);
      return;
    }

    // Optimistic: flip the heart now, roll back if Firestore rejects the write.
    const optimistic = this.isLiked() ? -1 : 1;
    this.likeDelta.update((d) => d + optimistic);
    try {
      await this.data.toggleLike(column.id, column.writerId, uid);
    } catch {
      this.likeDelta.update((d) => d - optimistic);
      this.error.set('پسند محفوظ نہیں ہو سکی۔');
    }
  }

  protected async submitComment(): Promise<void> {
    const text = this.commentText().trim();
    const column = this.selected();
    const user = this.auth.user();
    if (!text || !column || !user || this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    try {
      await this.data.addComment({
        columnId: column.id,
        uid: user.uid,
        displayName: user.displayName,
        photoURL: user.photoURL,
        text,
      });
      this.commentText.set('');
      this.comments.reload();
    } catch {
      this.error.set('تبصرہ محفوظ نہیں ہو سکا۔');
    } finally {
      this.busy.set(false);
    }
  }

  protected canDeleteComment(commentUid: string): boolean {
    return this.auth.isAdmin() || this.auth.user()?.uid === commentUid;
  }

  protected async deleteComment(id: string): Promise<void> {
    const column = this.selected();
    if (!column || !confirm('یہ تبصرہ حذف کر دیا جائے؟')) return;
    await this.data.deleteComment(id, column.id);
    this.comments.reload();
  }
}
