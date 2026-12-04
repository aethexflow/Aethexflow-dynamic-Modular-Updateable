export type Semver = `${number}.${number}.${number}`;

export type Capability =
  | 'text'
  | 'streaming'
  | 'vision'
  | 'audio.input'
  | 'audio.output'
  | 'files'
  | 'tool-calling'
  | 'structured-output'
  | 'reasoning'
  | 'image-generation'
  | 'embeddings'
  | 'long-context'
  | 'citations'
  | 'computer-use'
  | 'realtime'
  | (string & {});

export interface ModuleManifest {
  id: string;
  version: Semver;
  name: string;
  description?: string;
  requires?: Record<string, string>;
  provides?: Capability[];
  entrypoint?: string;
  channel?: 'stable' | 'beta' | 'experimental';
}

export type ModuleState = 'installed' | 'enabled' | 'disabled' | 'failed';

export interface RegisteredModule {
  manifest: ModuleManifest;
  state: ModuleState;
  error?: { code: string; message: string };
}

export interface FeatureFlag {
  key: string;
  enabled: boolean;
  rollout?: number;
  description?: string;
}

export interface ModuleContext {
  readonly moduleId: string;
  readonly signal: AbortSignal;
  readonly capabilities: ReadonlySet<Capability>;
  readonly events: EventBus;
  log(event: string, data?: Record<string, unknown>): void;
}

export interface AethexModule {
  manifest: ModuleManifest;
  enable(context: ModuleContext): Promise<void>;
  disable(context: ModuleContext): Promise<void>;
}

export type KernelLogger = (entry: {
  moduleId: string;
  event: string;
  data?: Record<string, unknown>;
  timestamp: string;
}) => void;

export type EventHandler<T = unknown> = (payload: T) => void | Promise<void>;

export class EventBus {
  private readonly listeners = new Map<string, Set<EventHandler>>();

  on<T = unknown>(topic: string, handler: EventHandler<T>): () => void {
    const set = this.listeners.get(topic) ?? new Set<EventHandler>();
    set.add(handler as EventHandler);
    this.listeners.set(topic, set);
    return () => set.delete(handler as EventHandler);
  }

  async emit<T = unknown>(topic: string, payload: T): Promise<void> {
    const set = this.listeners.get(topic);
    if (!set) return;
    for (const handler of set) {
      await handler(payload);
    }
  }
}

export class ModuleRegistry {
  private readonly modules = new Map<string, RegisteredModule>();
  private readonly instances = new Map<string, AethexModule>();
  private readonly controllers = new Map<string, AbortController>();
  private readonly capabilities = new Map<Capability, Set<string>>();
  readonly events = new EventBus();
  private readonly logger: KernelLogger;

  constructor(logger?: KernelLogger) {
    this.logger =
      logger ??
      ((entry) => {
        if (process.env.NODE_ENV !== 'test') {
          console.info(JSON.stringify(entry));
        }
      });
  }

  register(module: AethexModule): RegisteredModule {
    const { id } = module.manifest;
    if (this.modules.has(id)) {
      throw new Error(`Module already registered: ${id}`);
    }
    const record: RegisteredModule = { manifest: module.manifest, state: 'installed' };
    this.modules.set(id, record);
    this.instances.set(id, module);

    for (const cap of module.manifest.provides ?? []) {
      const owners = this.capabilities.get(cap) ?? new Set<string>();
      owners.add(id);
      this.capabilities.set(cap, owners);
    }
    return record;
  }

  get(id: string): RegisteredModule | undefined {
    return this.modules.get(id);
  }

  list(): RegisteredModule[] {
    return [...this.modules.values()];
  }

  providersFor(capability: Capability): string[] {
    return [...(this.capabilities.get(capability) ?? [])];
  }

  dependencyOrder(): string[] {
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const order: string[] = [];

    const visit = (id: string): void => {
      if (visiting.has(id)) throw new Error(`Circular module dependency: ${id}`);
      if (visited.has(id)) return;
      const mod = this.modules.get(id);
      if (!mod) throw new Error(`Missing module dependency: ${id}`);
      visiting.add(id);
      for (const dep of Object.keys(mod.manifest.requires ?? {})) {
        visit(dep);
      }
      visiting.delete(id);
      visited.add(id);
      order.push(id);
    };

    for (const id of this.modules.keys()) visit(id);
    return order;
  }

  async enableAll(): Promise<RegisteredModule[]> {
    for (const id of this.dependencyOrder()) {
      await this.enable(id);
    }
    return this.list();
  }

  async enable(id: string): Promise<RegisteredModule> {
    const record = this.modules.get(id);
    const instance = this.instances.get(id);
    if (!record || !instance) throw new Error(`Unknown module: ${id}`);
    if (record.state === 'enabled') return record;

    for (const dep of Object.keys(record.manifest.requires ?? {})) {
      const depRec = this.modules.get(dep);
      if (!depRec || depRec.state !== 'enabled') {
        await this.enable(dep);
      }
    }

    const controller = new AbortController();
    this.controllers.set(id, controller);

    const ctx: ModuleContext = {
      moduleId: id,
      signal: controller.signal,
      capabilities: new Set(record.manifest.provides ?? []),
      events: this.events,
      log: (event, data) =>
        this.logger({ moduleId: id, event, data, timestamp: new Date().toISOString() }),
    };

    try {
      await instance.enable(ctx);
      record.state = 'enabled';
      record.error = undefined;
      await this.events.emit('module.enabled', { id });
    } catch (err) {
      record.state = 'failed';
      record.error = {
        code: 'ENABLE_FAILED',
        message: err instanceof Error ? err.message : String(err),
      };
      throw err;
    }
    return record;
  }

  async disable(id: string): Promise<RegisteredModule> {
    const record = this.modules.get(id);
    const instance = this.instances.get(id);
    if (!record || !instance) throw new Error(`Unknown module: ${id}`);
    if (record.state !== 'enabled') return record;

    this.controllers.get(id)?.abort();
    this.controllers.delete(id);

    const ctx: ModuleContext = {
      moduleId: id,
      signal: new AbortController().signal,
      capabilities: new Set(record.manifest.provides ?? []),
      events: this.events,
      log: (event, data) =>
        this.logger({ moduleId: id, event, data, timestamp: new Date().toISOString() }),
    };

    await instance.disable(ctx);
    record.state = 'disabled';
    await this.events.emit('module.disabled', { id });
    return record;
  }

  async disableAll(): Promise<RegisteredModule[]> {
    for (const id of this.dependencyOrder().reverse()) {
      await this.disable(id);
    }
    return this.list();
  }
}

export class FeatureFlagRegistry {
  private readonly flags = new Map<string, FeatureFlag>();
  set(flag: FeatureFlag): void { this.flags.set(flag.key, flag); }
  get(key: string): FeatureFlag | undefined { return this.flags.get(key); }
  list(): FeatureFlag[] { return [...this.flags.values()]; }
  enabled(key: string, bucket = 0): boolean {
    const flag = this.flags.get(key);
    return Boolean(flag?.enabled && (flag.rollout === undefined || bucket < flag.rollout));
  }
}
