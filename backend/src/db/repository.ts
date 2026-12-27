/**
 * Asynchronous persistence ports for the backend.
 *
 * Phase 1 establishes the boundary only. Business services still use the
 * existing JSON-backed store until the separately approved repository
 * migration phase. Implementations must scope every user-owned operation by
 * userId and use transactions for checkout and cart/confirmation changes.
 */

import type {
  CartItem,
  ConfirmationRecord,
  GroupPlan,
  Order,
  StoredUser,
} from '../types/index.js';

export interface RepositoryChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface RepositoryContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
}

export interface UserRepository {
  getUser(userId: string): Promise<StoredUser | undefined>;
  getUserByEmail(email: string): Promise<StoredUser | undefined>;
  createUser(user: StoredUser): Promise<void>;
  updateUser(user: StoredUser): Promise<void>;
}

export interface CartRepository {
  getCart(userId: string): Promise<CartItem[]>;
  replaceCart(userId: string, items: CartItem[]): Promise<void>;
}

export interface OrderRepository {
  getOrders(userId: string): Promise<Order[]>;
  getOrder(userId: string, orderId: string): Promise<Order | undefined>;
  createOrder(order: Order): Promise<void>;
  updateOrder(order: Order): Promise<void>;
}

export interface CheckoutRepository {
  getConfirmation(userId: string, confirmationId: string): Promise<ConfirmationRecord | undefined>;
  saveConfirmation(record: ConfirmationRecord): Promise<void>;
  /** Atomically consumes one eligible confirmation and commits its order/cart changes. */
  placeConfirmedOrder(input: {
    userId: string;
    confirmationId: string;
    sessionKey: string;
    digest: string;
    now: Date;
    order: Order;
  }): Promise<boolean>;
}

export interface SessionRepository {
  getValue<T>(userId: string, sessionKey: string, stateKey: string): Promise<T | undefined>;
  setValue<T>(userId: string, sessionKey: string, stateKey: string, value: T): Promise<void>;
  deleteSession(userId: string, sessionKey: string): Promise<void>;
  getChatHistory(userId: string, sessionKey: string): Promise<RepositoryChatTurn[]>;
  appendChatTurns(userId: string, sessionKey: string, turns: RepositoryChatTurn[]): Promise<void>;
}

export interface AuxiliaryRepository {
  getGroupPlan(userId: string): Promise<GroupPlan | undefined>;
  setGroupPlan(userId: string, plan: GroupPlan | undefined): Promise<void>;
  revokeToken(userId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  isTokenRevoked(tokenHash: string, now: Date): Promise<boolean>;
  addContactMessage(message: RepositoryContactMessage): Promise<void>;
}

export interface RepositoryTransaction {
  users: UserRepository;
  carts: CartRepository;
  orders: OrderRepository;
  checkout: CheckoutRepository;
  sessions: SessionRepository;
  auxiliary: AuxiliaryRepository;
}

export interface ApplicationRepository extends RepositoryTransaction {
  readonly driver: 'json' | 'postgres';
  ready(): Promise<void>;
  transaction<T>(work: (tx: RepositoryTransaction) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
