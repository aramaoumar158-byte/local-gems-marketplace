# Roadmap — ANW KA SUKU (plateforme fabricants, vendeurs & clients, Mali)

Nom officiel exact à utiliser partout : **ANW KA SUKU**

## Sprint 0 — Fondations
- [x] Direction artistique (vert profond / orange-or / blanc / encre tech)
- [x] Page d'accueil publique (hero, recherche, catégories, produits, boutiques)
- [x] Navigation & layout partagés

## Sprint 1 — Auth, rôles & sécurité
- [x] Lovable Cloud activé
- [x] Schéma: profiles, user_roles, stores, products, orders (+ données de démo)
- [x] Inscription (nom, téléphone obligatoire, email facultatif, rôle client/vendeur)
- [x] Connexion par téléphone + mot de passe
- [x] Validation stricte du format Mali +223
- [x] Unicité du numéro de téléphone
- [x] Indicateur de robustesse + afficher/masquer le mot de passe
- [x] Case obligatoire Conditions d'utilisation + Politique de confidentialité
- [x] Pages /conditions et /confidentialite
- [x] État du compte: active / pending_verification / suspended
- [x] Écran de vérification après inscription
- [x] Page compte suspendu + blocage des écritures pour les comptes suspendus
- [x] Rôle Super Admin non attribuable publiquement (aucune écriture possible sur user_roles)
- [x] Redirection automatique /client /seller /admin
- [x] Protection des routes par rôle + règles d'accès base de données
- [ ] Vérification OTP par SMS — bloqué : nécessite un opérateur SMS externe
- [ ] Vérification email — prévue après activation de l'envoi d'emails

## Interfaces
- [x] Analyse IA manuelle des événements d’audit : sélection, contrôle administrateur, explications et vérification réelle via AI Gateway
- [x] Administrator audit: immutable records, actor/target snapshots, searchable paginated review and database authorization
- [ ] Administrator audit end-to-end verification — blocked: no administrator account exists; sign in with an internally authorized administrator (débloquable via `scripts/promote-super-admin.sql`)
- [x] Client: dashboard, explorer, favoris, panier, commandes, messages, profil
- [x] Vendeur: dashboard, boutique, produits, ajouter produit, commandes, messages, ventes, revenus, profil
- [x] Admin: dashboard, utilisateurs, vendeurs, clients, boutiques, produits, commandes, finances, statistiques
- [x] Branchement des écrans Client & Vendeur sur les données réelles (Supabase : catalogue actif, favoris, commandes, boutique & produits, ventes/revenus, métriques 7 jours) — admin déjà branché

## Vitrine publique & achats
- [x] Accueil public branché sur les données réelles : produits à la une, catégories, boutiques, recherche
- [x] Catalogue public `/explorer` avec recherche (`?q=`) et filtre par catégorie (`?cat=`)
- [x] Fiche produit `/produit/:id` (galerie, quantité, stock, favori, panier, boutique vendeur)
- [x] Page boutique `/boutique/:slug` (repli sur l'identifiant si la boutique n'a pas de slug)
- [x] Panier client en stockage local : badge d'en-tête, quantités, total en FCFA
- [x] Passage de commande : création `orders` + `order_items`, groupée par boutique, statut « en attente »
- [x] Visuel de repli (emoji de catégorie) pour les produits sans photo
- [ ] Messagerie client ↔ vendeur (`conversations` / `messages`)
- [ ] Commission plateforme et décrément du stock côté serveur (aujourd'hui : montant transmis par le client, stock inchangé)

## Paiements
- [x] Préparation Stripe côté serveur : clé privée exclue du dépôt, encaissements désactivés avant configuration complète
- [x] Séparation des fournisseurs : la clé sous STRIPE_LIVE_API_KEY est SasPay et ne doit jamais être envoyée à Stripe
- [ ] Confirmation automatique des paiements Stripe — en attente d'une véritable clé Stripe (STRIPE_SECRET_KEY), de la clé de signature webhook et d'une activation explicite
- [ ] Mobile Money via SasPay, encaissements et décaissements — en attente de confirmation du site du compte SasPay avant connexion et vérification des moyens disponibles au Mali ; aucun mouvement réel activé
- [x] SasPay : code prêt (session de paiement + webhook signé /api/public/saspay-webhook), désactivé tant que SASPAY_PAYMENTS_ENABLED n'est pas à true avec SASPAY_API_KEY et SASPAY_WEBHOOK_SECRET ; reste à tester en mode test avec le compte SasPay

## Plus tard (hors sprint 1)
- Mobile Money, wallet, retraits, commissions, messagerie temps réel
