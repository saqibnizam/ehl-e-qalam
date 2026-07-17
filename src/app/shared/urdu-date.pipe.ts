import { Pipe, PipeTransform } from '@angular/core';
import { Timestamp } from 'firebase/firestore';

/** Formats a Firestore Timestamp as an Urdu long date, e.g. ۱۷ جولائی ۲۰۲۶. */
@Pipe({ name: 'urduDate' })
export class UrduDatePipe implements PipeTransform {
  private readonly formatter = new Intl.DateTimeFormat('ur-PK', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  transform(value: Timestamp | null | undefined): string {
    // serverTimestamp() reads back as null until the write is acknowledged.
    if (!value) return '—';
    return this.formatter.format(value.toDate());
  }
}
