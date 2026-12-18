import { Component, Input, ChangeDetectionStrategy } from '@angular/core';


@Component({
  selector: 'app-desktop-icon',
  imports: [],
  templateUrl: './desktop-icon.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './desktop-icon.scss',
})
export class DesktopIcon {
  @Input() icon: string = '';
  @Input() label: string = '';
}
