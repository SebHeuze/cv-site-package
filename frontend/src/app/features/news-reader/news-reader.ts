import { Component, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

import { ConfigService } from '../../core/services/config.service';

@Component({
  selector: 'app-news-reader',
  templateUrl: './news-reader.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './news-reader.scss',
})
export class NewsReader {
  readonly isLoading = signal(true);
  readonly newsUrl: SafeResourceUrl | null;

  constructor() {
    const url = inject(ConfigService).get('newsUrl');
    this.newsUrl = url ? inject(DomSanitizer).bypassSecurityTrustResourceUrl(url) : null;
  }
}
