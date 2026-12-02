import { installWebMCP } from '@w3c/webmcp-polyfill';

/**
 * Angular's `provideExperimentalWebMcpTools` / `declareExperimentalWebMcpTool` only ever
 * call into `document.modelContext` (falling back to the deprecated `navigator.modelContext`).
 * They never create that object themselves. Native support is still limited to Chrome/Edge
 * (origin trial, or `chrome://flags/#enable-webmcp-testing` locally), so without a runtime here
 * every `registerTool()` call in this app would silently do nothing.
 *
 * `@w3c/webmcp-polyfill` is the Community Group's own polyfill of the draft. It does nothing
 * when `document.modelContext` already exists, so it is safe to keep once native support lands.
 *
 * Must run before `bootstrapApplication`: tool registration happens in constructors and
 * environment initializers during bootstrap, so the runtime has to exist already.
 */
export function initWebMcpRuntime(): void {
  if (typeof window === 'undefined') {
    return; // SSR / prerender: no DOM, nothing to install.
  }
  installWebMCP();
}
