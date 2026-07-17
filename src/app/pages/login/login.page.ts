import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-login',
  template: `
    <section class="card login">
      <h1 class="page-title">لاگ ان</h1>
      <p class="page-sub">پسند اور تبصرہ کرنے کے لیے اپنے گوگل اکاؤنٹ سے داخل ہوں۔</p>

      @if (error()) {
        <div class="error-banner">{{ error() }}</div>
      }

      <button type="button" class="btn" [disabled]="busy()" (click)="signIn()">
        {{ busy() ? 'انتظار کریں…' : 'گوگل سے لاگ ان کریں' }}
      </button>
    </section>
  `,
  styles: `
    .login {
      max-width: 420px;
      margin-inline: auto;
      padding: 2rem;
      text-align: center;
    }
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async signIn(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.signInWithGoogle();
      this.router.navigate(['/']);
    } catch (e: any) {
      console.error('Google Sign-In Error:', e);
      if (e?.code === 'auth/operation-not-allowed') {
        this.error.set('گوگل لاگ ان فعال نہیں ہے۔ براہِ کرم فائر بیس کنسول (Firebase Console) میں Authentication سیکشن کے تحت Google کو Sign-in method کے طور پر فعال (Enable) کریں۔');
      } else if (e?.code === 'auth/popup-blocked') {
        this.error.set('پوپ اپ بلاک ہو گیا ہے۔ براہِ کرم براؤزر سیٹنگز میں پوپ اپس کی اجازت دیں، یا ری ڈائریکٹ کے ذریعے کوشش کریں۔');
      } else {
        this.error.set('لاگ ان مکمل نہیں ہو سکا۔ دوبارہ کوشش کریں۔ اگر مسئلہ برقرار رہے تو یقینی بنائیں کہ فائر بیس کنسول میں گوگل لاگ ان فعال ہے۔');
      }
    } finally {
      this.busy.set(false);
    }
  }
}
