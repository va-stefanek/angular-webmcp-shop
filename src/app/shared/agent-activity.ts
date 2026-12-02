import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/**
 * Makes agent activity visible to the human. The WebMCP draft fires `toolactivated` on
 * `document.modelContext` every time a tool starts executing, whoever the caller is
 * (a browser agent, an extension, or the Agent Console in this demo). We keep the last one
 * in a signal so the header can show "Agent called submit_checkout" for a few seconds.
 */
@Injectable({ providedIn: 'root' })
export class AgentActivity {
  readonly lastTool = signal<string | null>(null);

  constructor() {
    const modelContext = typeof document === 'undefined' ? undefined : document.modelContext;
    if (typeof modelContext?.addEventListener !== 'function') return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const onActivated = (event: Event) => {
      this.lastTool.set((event as ToolActivatedEvent).toolName);
      clearTimeout(timer);
      timer = setTimeout(() => this.lastTool.set(null), 4000);
    };

    modelContext.addEventListener('toolactivated', onActivated);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(timer);
      modelContext.removeEventListener('toolactivated', onActivated);
    });
  }
}
