-- =============================================================================
-- BilletCI — Reset propre de public.users (+ traces Auth / FK)
-- =============================================================================
-- À exécuter dans : Supabase Dashboard → SQL Editor → New query → Run
--
-- Pourquoi pas un simple DELETE / Truncate dans l'UI ?
--   1. Les comptes restent dans Authentication → Users (auth.users)
--   2. Des FK ON DELETE SET NULL laissent des lignes orphelines (orders, events…)
--   3. La séquence SERIAL (users_id_seq) continue à incrémenter
--
-- Ce script :
--   • supprime les comptes Supabase Auth liés (auth_id)
--   • nettoie / détache les tables qui référencent public.users
--   • vide public.users et remet l'ID à 1
--
-- ⚠️ IRREVERSIBLE — à utiliser sur une base de DEV / staging uniquement.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Tables qui CASCADE sur users → suppression explicite (propre)
-- -----------------------------------------------------------------------------
DELETE FROM public.user_reports;
DELETE FROM public.event_staff;
DELETE FROM public.reviews;
DELETE FROM public.cart_items WHERE user_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Tables ON DELETE SET NULL → détacher pour ne pas laisser d'ID fantômes
--    (sinon l'UI / les audits gardent des target_user_id / organizer_id morts)
-- -----------------------------------------------------------------------------
UPDATE public.events
SET organizer_id = NULL
WHERE organizer_id IS NOT NULL;

UPDATE public.orders
SET user_id = NULL
WHERE user_id IS NOT NULL;

UPDATE public.event_scan_tokens
SET created_by = NULL
WHERE created_by IS NOT NULL;

UPDATE public.admin_audit_logs
SET target_user_id = NULL
WHERE target_user_id IS NOT NULL;

UPDATE public.event_reports
SET reporter_user_id = NULL
WHERE reporter_user_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 3. Vider public.users + reset de la séquence d'ID
--    (DELETE plutôt que TRUNCATE : les FK SET NULL bloquent TRUNCATE sans CASCADE)
-- -----------------------------------------------------------------------------
DELETE FROM public.users;
ALTER SEQUENCE public.users_id_seq RESTART WITH 1;

-- -----------------------------------------------------------------------------
-- 4. Supprimer TOUS les comptes Supabase Auth (Authentication → Users)
--    Cascade Auth : identities, sessions, refresh_tokens, etc.
--    Inclut les orphelins laissés par un vidage manuel incomplet.
-- -----------------------------------------------------------------------------
DELETE FROM auth.users;

COMMIT;

-- -----------------------------------------------------------------------------
-- 5. Vérifications (à relancer si besoin)
-- -----------------------------------------------------------------------------
-- SELECT COUNT(*) AS users_left FROM public.users;
-- SELECT COUNT(*) AS auth_left
-- FROM auth.users u
-- WHERE u.id IN (SELECT auth_id FROM public.users WHERE auth_id IS NOT NULL);
-- SELECT last_value, is_called FROM public.users_id_seq;

-- =============================================================================
-- OPTION B (optionnelle) — reset TOTAL marketplace (users + events + orders…)
-- =============================================================================
-- Décommenter et exécuter SEULEMENT si tu veux tout remettre à zéro.
-- Ne pas mélanger avec le script ci-dessus dans la même session sans contrôle.
--
-- BEGIN;
--
-- CREATE TEMP TABLE _auth_ids_full ON COMMIT DROP AS
-- SELECT DISTINCT auth_id FROM public.users WHERE auth_id IS NOT NULL;
--
-- TRUNCATE TABLE
--   public.ticket_pdf_downloads,
--   public.tickets,
--   public.order_refunds,
--   public.order_disputes,
--   public.order_items,
--   public.orders,
--   public.cart_items,
--   public.reviews,
--   public.event_reports,
--   public.user_reports,
--   public.event_staff,
--   public.event_scan_tokens,
--   public.admin_audit_logs,
--   public.ticket_types,
--   public.events,
--   public.users
-- RESTART IDENTITY CASCADE;
--
-- DELETE FROM auth.users
-- WHERE id IN (SELECT auth_id FROM _auth_ids_full);
--
-- COMMIT;
-- =============================================================================
