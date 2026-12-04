import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: 'admin' | 'user';
  createdAt: string;
}

export interface StoredMessage {
  id: string;
  conversationId: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  text: string;
  model?: string;
  providerId?: string;
  usage?: { inputTokens?: number; outputTokens?: number; cost?: number };
  createdAt: string;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  title: string;
  model?: string;
  providerId?: string;
  createdAt: string;
  updatedAt: string;
}

interface DatabaseSnapshot {
  users: UserRecord[];
  conversations: ConversationRecord[];
  messages: StoredMessage[];
}

export interface StorageAdapter {
  createUser(input: Omit<UserRecord, 'id' | 'createdAt'>): Promise<UserRecord>;
  findUserByEmail(email: string): Promise<UserRecord | undefined>;
  findUserById(id: string): Promise<UserRecord | undefined>;
  createConversation(input: { userId: string; title: string; model?: string; providerId?: string }): Promise<ConversationRecord>;
  listConversations(userId: string): Promise<ConversationRecord[]>;
  getConversation(id: string, userId: string): Promise<{ conversation: ConversationRecord; messages: StoredMessage[] } | undefined>;
  deleteConversation(id: string, userId: string): Promise<boolean>;
  appendMessage(input: Omit<StoredMessage, 'id' | 'createdAt'>): Promise<StoredMessage>;
}

export class JsonFileStore implements StorageAdapter {
  private readonly filePath: string;
  private data: DatabaseSnapshot;

  constructor(dataDir = './data') {
    this.filePath = join(dataDir, 'aethexflow-db.json');
    this.data = this.load();
  }

  private load(): DatabaseSnapshot {
    if (!existsSync(this.filePath)) {
      return { users: [], conversations: [], messages: [] };
    }
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8')) as Partial<DatabaseSnapshot>;
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      };
    } catch {
      return { users: [], conversations: [], messages: [] };
    }
  }

  private flush(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf-8');
    renameSync(tmp, this.filePath);
  }

  async createUser(input: Omit<UserRecord, 'id' | 'createdAt'>): Promise<UserRecord> {
    const email = input.email.trim().toLowerCase();
    if (this.data.users.some((u) => u.email === email)) {
      throw new Error('Email already registered');
    }
    const user: UserRecord = {
      id: randomUUID(),
      email,
      name: input.name.trim() || email.split('@')[0],
      passwordHash: input.passwordHash,
      role: input.role,
      createdAt: new Date().toISOString(),
    };
    this.data.users.push(user);
    this.flush();
    return user;
  }

  async findUserByEmail(email: string): Promise<UserRecord | undefined> {
    const norm = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email === norm);
  }

  async findUserById(id: string): Promise<UserRecord | undefined> {
    return this.data.users.find((u) => u.id === id);
  }

  async createConversation(input: {
    userId: string;
    title: string;
    model?: string;
    providerId?: string;
  }): Promise<ConversationRecord> {
    const now = new Date().toISOString();
    const conv: ConversationRecord = {
      id: randomUUID(),
      userId: input.userId,
      title: input.title.trim() || 'New Chat',
      model: input.model,
      providerId: input.providerId,
      createdAt: now,
      updatedAt: now,
    };
    this.data.conversations.push(conv);
    this.flush();
    return conv;
  }

  async listConversations(userId: string): Promise<ConversationRecord[]> {
    return this.data.conversations
      .filter((c) => c.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getConversation(
    id: string,
    userId: string
  ): Promise<{ conversation: ConversationRecord; messages: StoredMessage[] } | undefined> {
    const conversation = this.data.conversations.find(
      (c) => c.id === id && c.userId === userId
    );
    if (!conversation) return undefined;
    const messages = this.data.messages
      .filter((m) => m.conversationId === id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return { conversation, messages };
  }

  async deleteConversation(id: string, userId: string): Promise<boolean> {
    const idx = this.data.conversations.findIndex(
      (c) => c.id === id && c.userId === userId
    );
    if (idx === -1) return false;
    this.data.conversations.splice(idx, 1);
    this.data.messages = this.data.messages.filter((m) => m.conversationId !== id);
    this.flush();
    return true;
  }

  async appendMessage(input: Omit<StoredMessage, 'id' | 'createdAt'>): Promise<StoredMessage> {
    const msg: StoredMessage = {
      ...input,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.data.messages.push(msg);
    const conv = this.data.conversations.find((c) => c.id === input.conversationId);
    if (conv) {
      conv.updatedAt = msg.createdAt;
      if (input.model) conv.model = input.model;
      if (input.providerId) conv.providerId = input.providerId;
      if (conv.title === 'New Chat' && input.role === 'user' && input.text.trim()) {
        conv.title = input.text.trim().slice(0, 60);
      }
    }
    this.flush();
    return msg;
  }
}
