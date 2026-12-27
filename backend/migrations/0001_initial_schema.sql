CREATE TYPE order_status AS ENUM (
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED'
);

CREATE TABLE users (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL DEFAULT '',
  default_address text NOT NULL DEFAULT '',
  city text NOT NULL,
  diet text NOT NULL CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
  allergens jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(allergens) = 'array'),
  budget numeric(12, 2) NOT NULL CHECK (budget > 0),
  dietary_preference text NOT NULL CHECK (dietary_preference IN ('all', 'veg', 'non-veg', 'egg')),
  favorite_restaurant_ids jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(favorite_restaurant_ids) = 'array'),
  password_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_unique ON users (lower(email));

CREATE TABLE revoked_tokens (
  token_hash char(64) PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX revoked_tokens_expiry_idx ON revoked_tokens (expires_at);

CREATE TABLE carts (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE cart_items (
  cart_item_id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES carts(user_id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  item_id text NOT NULL,
  restaurant_id text NOT NULL,
  restaurant_name text NOT NULL,
  name text NOT NULL,
  image text NOT NULL,
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  dietary text NOT NULL CHECK (dietary IN ('veg', 'non-veg', 'egg')),
  customizations jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(customizations) = 'object'),
  line_total numeric(12, 2) NOT NULL CHECK (line_total >= 0),
  UNIQUE (user_id, position)
);
CREATE INDEX cart_items_user_idx ON cart_items (user_id);

CREATE TABLE group_plans (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  participants jsonb NOT NULL CHECK (jsonb_typeof(participants) = 'array'),
  allocations jsonb NOT NULL CHECK (jsonb_typeof(allocations) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  order_id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL,
  updated_at_ms bigint NOT NULL,
  status order_status NOT NULL,
  is_demo_order boolean NOT NULL,
  restaurant_id text NOT NULL,
  restaurant_name text NOT NULL,
  subtotal numeric(12, 2) NOT NULL CHECK (subtotal >= 0),
  tax numeric(12, 2) NOT NULL CHECK (tax >= 0),
  delivery_fee numeric(12, 2) NOT NULL CHECK (delivery_fee >= 0),
  total numeric(12, 2) NOT NULL CHECK (total >= 0),
  group_shares jsonb,
  delivery_address text NOT NULL,
  payment_method text NOT NULL,
  notes text,
  estimated_delivery text NOT NULL
);
CREATE INDEX orders_user_created_idx ON orders (user_id, created_at DESC);
CREATE INDEX orders_status_updated_idx ON orders (status, updated_at_ms);

CREATE TABLE order_items (
  order_id text NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  cart_item_id text NOT NULL,
  item_id text NOT NULL,
  restaurant_id text NOT NULL,
  restaurant_name text NOT NULL,
  name text NOT NULL,
  image text NOT NULL,
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  dietary text NOT NULL CHECK (dietary IN ('veg', 'non-veg', 'egg')),
  customizations jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(customizations) = 'object'),
  line_total numeric(12, 2) NOT NULL CHECK (line_total >= 0),
  PRIMARY KEY (order_id, position)
);

CREATE TABLE order_timeline (
  order_id text NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  status order_status NOT NULL,
  label text NOT NULL,
  occurred_at timestamptz,
  completed boolean NOT NULL,
  PRIMARY KEY (order_id, position)
);

CREATE TABLE checkout_confirmations (
  confirmation_id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_key text NOT NULL,
  digest char(64) NOT NULL,
  effective_budget numeric(12, 2) CHECK (effective_budget IS NULL OR effective_budget > 0),
  expires_at timestamptz NOT NULL,
  used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX checkout_confirmations_user_idx ON checkout_confirmations (user_id, expires_at);
CREATE INDEX checkout_confirmations_pending_idx ON checkout_confirmations (user_id, session_key, expires_at)
  WHERE used = false;

CREATE TABLE user_session_state (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_key text NOT NULL,
  state_key text NOT NULL CHECK (state_key IN (
    'budget', 'eta', 'diet', 'allergens', 'city', 'active_restaurant',
    'selected_dish', 'last_confirmation_id', 'general_chat', 'last_order',
    'last_dish_search', 'last_menu_dishes'
  )),
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, session_key, state_key)
);
CREATE INDEX user_session_state_session_idx ON user_session_state (user_id, session_key);

CREATE TABLE chat_turns (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_key text NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, session_key, position)
);

CREATE TABLE contact_messages (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL
);
