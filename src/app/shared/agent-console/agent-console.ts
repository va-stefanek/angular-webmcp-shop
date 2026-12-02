import { JsonPipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';

type RegisteredTool = WebMCP.RegisteredTool;

/**
 * A human-operable stand-in for an AI agent. It calls `getTools()` and `executeTool()` on
 * `document.modelContext`, the same two calls a browser agent makes, so you can see that the
 * tools registered across the app (bootstrap-level, service-level, route-level and Signal Forms)
 * are real and callable, and watch the app state change when you run one.
 *
 * `executeTool()` is part of Chrome's implementation and of the W3C polyfill. Arguments are
 * passed as an object: JSON string arguments are deprecated since Chrome 155.
 */
@Component({
  selector: 'app-agent-console',
  imports: [JsonPipe],
  templateUrl: './agent-console.html',
})
export class AgentConsole {
  private readonly modelContext = getModelContext();
  private rawTools = new Map<string, RegisteredTool>();

  readonly supported = !!this.modelContext;
  readonly canExecute = typeof this.modelContext?.executeTool === 'function';

  readonly open = signal(false);
  readonly tools = signal<RegisteredTool[]>([]);
  readonly selectedToolName = signal<string | null>(null);
  readonly argsJson = signal('{}');
  readonly output = signal<string | null>(null);
  readonly outputIsError = signal(false);
  readonly running = signal(false);

  readonly selectedTool = computed(() => this.tools().find((t) => t.name === this.selectedToolName()));
  readonly selectedSchema = computed(() => parseInputSchema(this.selectedTool()?.inputSchema));

  constructor() {
    void this.refresh();
    if (typeof this.modelContext?.addEventListener === 'function') {
      const handler = () => void this.refresh();
      this.modelContext.addEventListener('toolchange', handler);
      inject(DestroyRef).onDestroy(() => this.modelContext?.removeEventListener('toolchange', handler));
    }
  }

  toggle(): void {
    this.open.update((value) => !value);
  }

  select(name: string): void {
    this.selectedToolName.set(name);
    this.output.set(null);
    this.argsJson.set(sampleArgsFor(parseInputSchema(this.tools().find((t) => t.name === name)?.inputSchema)));
  }

  async run(): Promise<void> {
    const tool = this.selectedTool();
    const rawTool = tool ? this.rawTools.get(tool.name) : undefined;
    if (!this.modelContext?.executeTool || !rawTool) return;

    this.running.set(true);
    this.output.set(null);
    try {
      const args = JSON.parse(this.argsJson() || '{}');
      const resultJson = await this.modelContext.executeTool(rawTool, args);
      const parsed = resultJson ? JSON.parse(resultJson) : null;
      this.outputIsError.set(!!parsed?.isError);
      this.output.set(JSON.stringify(parsed, null, 2));
    } catch (error) {
      this.outputIsError.set(true);
      this.output.set(error instanceof Error ? error.message : String(error));
    } finally {
      this.running.set(false);
    }
  }

  private async refresh(): Promise<void> {
    if (!this.modelContext) return;
    const tools = await this.modelContext.getTools();
    this.rawTools = new Map(tools.map((tool) => [tool.name, tool]));
    this.tools.set(tools);

    const selected = this.selectedToolName();
    if (selected && !this.rawTools.has(selected)) {
      this.selectedToolName.set(null);
    }
  }
}

function getModelContext(): WebMCP.ModelContext | undefined {
  if (typeof document === 'undefined') return undefined;
  return document.modelContext;
}

/**
 * Current runtimes return `inputSchema` as a parsed object, but older Chrome builds returned a
 * JSON string. Branching on `typeof` keeps the console working on both.
 */
function parseInputSchema(inputSchema: unknown): Record<string, unknown> | undefined {
  if (typeof inputSchema === 'string') {
    try {
      return JSON.parse(inputSchema);
    } catch {
      return undefined;
    }
  }
  return inputSchema && typeof inputSchema === 'object' ? (inputSchema as Record<string, unknown>) : undefined;
}

function sampleArgsFor(inputSchema: Record<string, unknown> | undefined): string {
  if (!inputSchema || inputSchema['type'] !== 'object') {
    return '{}';
  }
  const properties = (inputSchema['properties'] as Record<string, { type?: string }>) ?? {};
  const sample: Record<string, unknown> = {};
  for (const [key, prop] of Object.entries(properties)) {
    if (prop?.type === 'string') sample[key] = '';
    else if (prop?.type === 'number') sample[key] = 0;
    else if (prop?.type === 'boolean') sample[key] = false;
  }
  return JSON.stringify(sample, null, 2);
}
