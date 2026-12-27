import { CartItem, ConfirmationRecord, DietProfile, GroupPlan, Order, StoredUser } from '../types/index.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export const DEFAULT_DEMO_USER_ID = 'user-demo-1';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PERSISTENCE_FILE = path.resolve(__dirname, '../../runtime-state.json');

export function resolvePersistenceFile(
  configuredPath: string | undefined,
  nodeEnv: string | undefined,
  existsSync: (filePath: string) => boolean = fs.existsSync,
): string {
  const target = configuredPath?.trim() ? path.resolve(configuredPath) : DEFAULT_PERSISTENCE_FILE;
  if (nodeEnv === 'production' && !configuredPath?.trim()) {
    throw new Error('STATE_PERSISTENCE_FILE must point to an external absolute path in production.');
  }
  if (nodeEnv === 'production' && target === DEFAULT_PERSISTENCE_FILE) {
    throw new Error('Production state must not use the repository-local runtime-state.json path.');
  }
  if (nodeEnv === 'production' && target !== DEFAULT_PERSISTENCE_FILE &&
      !existsSync(target) && existsSync(DEFAULT_PERSISTENCE_FILE)) {
    throw new Error(
      'Existing local state was found but the configured state file is missing. Back up and migrate the existing state before startup.'
    );
  }
  return target;
}

const PERSISTENCE_FILE = resolvePersistenceFile(process.env.STATE_PERSISTENCE_FILE, process.env.NODE_ENV);

interface PersistedState {
  groupPlans?: [string, GroupPlan][];
  users: [string, StoredUser][];
  revokedTokens?: [string, number][];
  carts: [string, CartItem[]][];
  orders: Order[];
  confirmations: [string, ConfirmationRecord][];
  chatHistory: [string, ChatTurn[]][];
  sessionBudgets: [string, number][];
  sessionEtas: [string, number][];
  sessionDiets: [string, DietProfile][];
  sessionAllergens: [string, string[]][];
  sessionCities: [string, string][];
  sessionActiveRestaurant: [string, string][];
  sessionSelectedDish: [string, string][];
  sessionLastConfirmationId: [string, string][];
  sessionGeneralChat?: [string, boolean][];
  sessionLastOrder?: [string, string][];
  sessionLastDishSearch?: [string, { args: Record<string, unknown>; constraints: Record<string, unknown>; nextOffset: number; total: number }][];
  sessionLastMenuDishes: [string, Array<{ dish_id: string; restaurant_id: string; name: string; price: number }>][];
  contactMessages: ContactMessage[];
}

class AppStateStore {
  groupPlans = new Map<string, GroupPlan>();
  users = new Map<string, StoredUser>();
  revokedTokens = new Map<string, number>();
  carts = new Map<string, CartItem[]>();
  orders: Order[] = [];
  confirmations = new Map<string, ConfirmationRecord>();
  chatHistory = new Map<string, ChatTurn[]>();
  sessionBudgets = new Map<string, number>();
  sessionEtas = new Map<string, number>();
  sessionDiets = new Map<string, DietProfile>();
  sessionAllergens = new Map<string, string[]>();
  sessionCities = new Map<string, string>();
  sessionActiveRestaurant = new Map<string, string>();
  sessionSelectedDish = new Map<string, string>();
  sessionLastConfirmationId = new Map<string, string>();
  sessionGeneralChat = new Map<string, boolean>();
  sessionLastOrder = new Map<string, string>();
  sessionLastDishSearch = new Map<string, { args: Record<string, unknown>; constraints: Record<string, unknown>; nextOffset: number; total: number }>();
  sessionLastMenuDishes = new Map<
    string,
    Array<{ dish_id: string; restaurant_id: string; name: string; price: number }>
  >();
  contactMessages: ContactMessage[] = [];

  constructor() {
    this.users.set(DEFAULT_DEMO_USER_ID, {
      id: DEFAULT_DEMO_USER_ID,
      name: 'Guest User',
      email: 'guest@twiggygenie.local',
      phone: '+91 98765 43210',
      defaultAddress: 'Indiranagar, Bengaluru',
      city: 'Bengaluru',
      diet: 'nonveg',
      allergens: [],
      budget: 2000,
      dietaryPreference: 'all',
      favoriteRestaurantIds: [],
    });
    this.load();
  }

  load(): void {
    if (!fs.existsSync(PERSISTENCE_FILE)) return;
    try {
      const saved = JSON.parse(fs.readFileSync(PERSISTENCE_FILE, 'utf8')) as PersistedState;
      this.users = new Map(saved.users || []);
      this.revokedTokens = new Map(saved.revokedTokens || []);
      if (!this.users.has(DEFAULT_DEMO_USER_ID)) {
        const demo = Array.from(this.users.entries()).find(([id]) => id === DEFAULT_DEMO_USER_ID);
        if (!demo) {
          this.users.set(DEFAULT_DEMO_USER_ID, {
            id: DEFAULT_DEMO_USER_ID,
            name: 'Guest User',
            email: 'guest@twiggygenie.local',
            phone: '+91 98765 43210',
            defaultAddress: 'Indiranagar, Bengaluru',
            city: 'Bengaluru',
            diet: 'nonveg',
            allergens: [],
            budget: 2000,
            dietaryPreference: 'all',
            favoriteRestaurantIds: [],
          });
        }
      }
      this.carts = new Map(saved.carts || []);
      this.groupPlans = new Map(saved.groupPlans || []);
      this.orders = saved.orders || [];
      this.confirmations = new Map(saved.confirmations || []);
      this.chatHistory = new Map(saved.chatHistory || []);
      this.sessionBudgets = new Map(saved.sessionBudgets || []);
      this.sessionEtas = new Map(saved.sessionEtas || []);
      this.sessionDiets = new Map(saved.sessionDiets || []);
      this.sessionAllergens = new Map(saved.sessionAllergens || []);
      this.sessionCities = new Map(saved.sessionCities || []);
      this.sessionActiveRestaurant = new Map(saved.sessionActiveRestaurant || []);
      this.sessionSelectedDish = new Map(saved.sessionSelectedDish || []);
      this.sessionLastConfirmationId = new Map(saved.sessionLastConfirmationId || []);
      this.sessionGeneralChat = new Map(saved.sessionGeneralChat || []);
      this.sessionLastOrder = new Map(saved.sessionLastOrder || []);
      this.sessionLastDishSearch = new Map(saved.sessionLastDishSearch || []);
      this.sessionLastMenuDishes = new Map(saved.sessionLastMenuDishes || []);
      this.contactMessages = saved.contactMessages || [];
    } catch (error) {
      console.error('Could not load persisted Twiggy Genie state:', error);
      if (process.env.NODE_ENV === 'production') {
        throw new Error('Persisted Twiggy Genie state is unreadable; refusing to start with empty state.');
      }
    }
  }

  save(): void {
    const persisted: PersistedState = {
      groupPlans: Array.from(this.groupPlans.entries()),
      users: Array.from(this.users.entries()),
      revokedTokens: Array.from(this.revokedTokens.entries()),
      carts: Array.from(this.carts.entries()),
      orders: this.orders,
      confirmations: Array.from(this.confirmations.entries()),
      chatHistory: Array.from(this.chatHistory.entries()),
      sessionBudgets: Array.from(this.sessionBudgets.entries()),
      sessionEtas: Array.from(this.sessionEtas.entries()),
      sessionDiets: Array.from(this.sessionDiets.entries()),
      sessionAllergens: Array.from(this.sessionAllergens.entries()),
      sessionCities: Array.from(this.sessionCities.entries()),
      sessionActiveRestaurant: Array.from(this.sessionActiveRestaurant.entries()),
      sessionSelectedDish: Array.from(this.sessionSelectedDish.entries()),
      sessionLastConfirmationId: Array.from(this.sessionLastConfirmationId.entries()),
      sessionGeneralChat: Array.from(this.sessionGeneralChat.entries()),
      sessionLastOrder: Array.from(this.sessionLastOrder.entries()),
      sessionLastDishSearch: Array.from(this.sessionLastDishSearch.entries()),
      sessionLastMenuDishes: Array.from(this.sessionLastMenuDishes.entries()),
      contactMessages: this.contactMessages,
    };
    fs.mkdirSync(path.dirname(PERSISTENCE_FILE), { recursive: true });
    const temporaryFile = `${PERSISTENCE_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(temporaryFile, JSON.stringify(persisted));
    fs.renameSync(temporaryFile, PERSISTENCE_FILE);
  }

  getUser(userId: string): StoredUser {
    const user = this.users.get(userId);
    if (!user) throw new Error(`User '${userId}' not found.`);
    return user;
  }

  getUserCart(userId: string): CartItem[] {
    let cart = this.carts.get(userId);
    if (!cart) {
      cart = [];
      this.carts.set(userId, cart);
    }
    return cart;
  }

  invalidateCartConfirmations(userId: string): void {
    for (const record of this.confirmations.values()) {
      if (record.userId === userId) record.used = true;
    }
    for (const [key, id] of this.sessionLastConfirmationId) {
      if (this.confirmations.get(id)?.userId === userId) this.sessionLastConfirmationId.delete(key);
    }
  }

  invalidateCartDerivedState(userId: string): void {
    this.invalidateCartConfirmations(userId);
    this.groupPlans.delete(userId);
  }

  setUserCart(userId: string, items: CartItem[]): void {
    this.invalidateCartDerivedState(userId);
    this.carts.set(userId, items);
    persistState();
  }
}

export const store = new AppStateStore();

export function persistState(): void {
  store.save();
}
