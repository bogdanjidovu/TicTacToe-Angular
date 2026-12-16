import { Component, input, linkedSignal, model } from '@angular/core';

export const MAX_NAME_LENGTH = 12;

@Component({
  selector: 'app-player-name',
  template: `
    <span class="sizer" aria-hidden="true">{{ draft() || placeholder() }}</span>
    <input
      #field
      type="text"
      autocomplete="off"
      spellcheck="false"
      enterkeyhint="done"
      [attr.maxlength]="maxLength"
      [attr.aria-label]="placeholder() + ' name'"
      [placeholder]="placeholder()"
      [value]="draft()"
      (focus)="field.select()"
      (input)="draft.set(field.value)"
      (change)="commit()"
      (keydown.enter)="field.blur()"
      (keydown.escape)="draft.set(name()); field.blur()"
    />
  `,
  styleUrl: './player-name.component.scss',
})
export class PlayerNameComponent {
  readonly maxLength = MAX_NAME_LENGTH;

  /** The custom name, or an empty string to show the placeholder. */
  readonly name = model.required<string>();
  readonly placeholder = input.required<string>();

  /** What is being typed; only becomes the name on Enter or blur. */
  readonly draft = linkedSignal(() => this.name());

  commit() {
    this.draft.set(this.draft().trim());
    this.name.set(this.draft());
  }
}
