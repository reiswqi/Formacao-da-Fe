-- Schéma initial (SQLite). Voir docs/donnees.md pour l’équivalent PostgreSQL et la politique de conservation.
-- Les contenus éditoriaux vivent dans content/fr (versionnés). La base ne contient que des données de compte,
-- d’accès et des données personnelles de l’élève.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT,
  role TEXT NOT NULL DEFAULT 'eleve' CHECK (role IN ('eleve','admin','editeur')),
  prefs TEXT NOT NULL DEFAULT '{}',
  onboarding TEXT,
  timezone TEXT NOT NULL DEFAULT 'Europe/Paris',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS login_tokens_email ON login_tokens(email, created_at);

-- Correspondance explicite compte vendeur + offre validée → produit interne.
CREATE TABLE IF NOT EXISTS external_offer_map (
  seller_account TEXT NOT NULL,
  offer_key TEXT NOT NULL,
  product_id TEXT NOT NULL,
  validated_at TEXT NOT NULL,
  PRIMARY KEY (seller_account, offer_key)
);

-- Une concession par origine d’achat et par produit.
CREATE TABLE IF NOT EXISTS purchases (
  purchase_ref TEXT NOT NULL,
  product_id TEXT NOT NULL,
  buyer_email TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL,
  last_event_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'plateforme',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (purchase_ref, product_id)
);
CREATE INDEX IF NOT EXISTS purchases_email ON purchases(buyer_email);
CREATE INDEX IF NOT EXISTS purchases_user ON purchases(user_id);

CREATE TABLE IF NOT EXISTS processed_events (
  event_id TEXT PRIMARY KEY,
  received_at TEXT NOT NULL,
  outcome TEXT NOT NULL
);

-- Événements à examiner manuellement : offre inconnue, changement d’e-mail, etc.
CREATE TABLE IF NOT EXISTS review_queue (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by TEXT,
  resolution TEXT
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('en-cours','termine')),
  last_anchor TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id)
);

CREATE TABLE IF NOT EXISTS bookmarks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  anchor TEXT NOT NULL DEFAULT '',
  label TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id, anchor)
);

CREATE TABLE IF NOT EXISTS personal_notes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  anchor TEXT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notes_user_item ON personal_notes(user_id, item_id);

-- Champs interactifs des lectures (réponses privées, cases cochées, messages adaptés).
CREATE TABLE IF NOT EXISTS item_fields (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  field_id TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, field_id)
);

-- Copies remplies des fiches. Le modèle vierge reste dans content/fr.
CREATE TABLE IF NOT EXISTS worksheet_answers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  worksheet_id TEXT NOT NULL,
  label TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ws_user ON worksheet_answers(user_id, worksheet_id);

-- Plans d’accompagnement (90 jours), anonymes par défaut.
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pseudonym TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'personnel' CHECK (kind IN ('personnel','individuel')),
  decision_at TEXT,
  decision_time_known INTEGER NOT NULL DEFAULT 0,
  timezone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'actif' CHECK (status IN ('actif','pause','termine','refus')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  done_at TEXT,
  note TEXT,
  PRIMARY KEY (plan_id, task_id)
);

CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
