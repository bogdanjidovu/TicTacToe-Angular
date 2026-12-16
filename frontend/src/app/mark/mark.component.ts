import { Component, input } from '@angular/core';

import { Mark } from '../match/match';

@Component({
  selector: 'app-mark',
  template: `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      @if (mark() === 'X') {
        <g class="x">
          <path pathLength="1" d="M27 27 73 73" />
          <path pathLength="1" d="M73 27 27 73" />
        </g>
      } @else {
        <circle
          class="o"
          pathLength="1"
          cx="50"
          cy="50"
          r="25"
          transform="rotate(-90 50 50)"
        />
      }
    </svg>
  `,
  styleUrl: './mark.component.scss',
})
export class MarkComponent {
  readonly mark = input.required<Mark>();
}
