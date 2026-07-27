# Supabase — BilletCI

L'application utilise **uniquement Supabase** comme base de données. Il n'y a pas de PostgreSQL local.

## Configuration

### 1. Créer un projet Supabase

1. Allez sur [supabase.com](https://supabase.com) et créez un projet
2. Notez le **Project ref**, le **mot de passe DB** et la **région**

### 2. Exécuter le schéma SQL

**Nouvelle installation** — collez tout [`schema.sql`](./schema.sql) dans le SQL Editor et cliquez **Run**.

**Base déjà existante** — exécutez les migrations :

- [`migrations/add_auth_id_to_users.sql`](./migrations/add_auth_id_to_users.sql) (lie `public.users` ↔ Supabase Auth)
- [`migrations/add_ticket_pdf_downloads.sql`](./migrations/add_ticket_pdf_downloads.sql) (stats téléchargements PDF billets)
- [`migrations/add_event_staff_and_scan_tokens.sql`](./migrations/add_event_staff_and_scan_tokens.sql) (équipe staff + liens de scan temporaires)
- [`migrations/add_admin_user_moderation.sql`](./migrations/add_admin_user_moderation.sql) (modération utilisateurs admin + audit + signalements)
- [`migrations/add_admin_organizer_moderation.sql`](./migrations/add_admin_organizer_moderation.sql) (validation organisateurs, commission, suspension events)
- [`migrations/add_admin_event_moderation.sql`](./migrations/add_admin_event_moderation.sql) (publication, blocage ventes, correction, signalements events)
- [`migrations/add_admin_order_moderation.sql`](./migrations/add_admin_order_moderation.sql) (litiges, remboursements, notes admin sur commandes)

### 3. Configurer `.env`

```bash
cp .env.example .env
```

Remplissez les variables depuis **Project Settings → API** et **Database** :

```env
SUPABASE_URL=https://[REF].supabase.co
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
DATABASE_URL=postgresql://postgres.[REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres
SESSION_SECRET=votre-secret-jwt
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=...
# Frontend : laisser vide en local (proxy Vite). En prod : origine du backend.
VITE_API_BASE_URL=
```

**Base déjà existante** — exécutez aussi les migrations manquantes (`add_auth_id_to_users.sql`, `add_ticket_pdf_downloads.sql`).

### 4. Lancer l'application

```bash
pnpm install
pnpm dev
```

## Données dynamiques

`schema.sql` + `migrations/*.sql` définissent uniquement la structure.
Les événements / billets / commandes sont créés via l’API (clients, organisateurs, admin).

Admin plateforme : variables d'environnement `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`.

## CLI Supabase (optionnel)

```bash
pnpm exec supabase login
pnpm exec supabase link --project-ref [REF]
```

## Architecture auth

```
Inscription / Connexion
        ↓
  Supabase Auth (auth.users)     ← visible dans Authentication → Users
        ↓ auth_id
  public.users (profil app)      ← rôle, téléphone, avatar…
        ↓
  JWT session API (SESSION_SECRET)
```

- **Mot de passe** : géré par Supabase Auth
- **Profil applicatif** : table `public.users` (liée par `auth_id`)
- **Comptes créés avant cette mise à jour** : liés automatiquement à Supabase Auth à la prochaine connexion

## Architecture données

```
Frontend (React)  →  API Express  →  Supabase
```

- **Schéma** : géré via `supabase/schema.sql` (SQL Editor)
- **API** : se connecte via `DATABASE_URL` (pooler Supabase)
