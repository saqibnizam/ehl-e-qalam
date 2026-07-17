import { Component, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DataService } from '../../core/data.service';

@Component({
  selector: 'app-writers',
  imports: [RouterLink],
  templateUrl: './writers.page.html',
  styleUrl: './writers.page.scss',
})
export class WritersPage {
  private readonly data = inject(DataService);

  protected readonly writers = resource({
    loader: () => this.data.listWriters(),
  });

  protected initials(name: string): string {
    return name.trim().charAt(0) || '؟';
  }
}
