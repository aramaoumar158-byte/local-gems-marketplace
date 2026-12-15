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
- [x] Clés fournies par le propriétaire = clés de TEST : slot Stripe STRIPE_TEST_API_KEY limité aux sk_test_, clé SasPay sk_live_ bloquée sans SASPAY_ALLOW_LIVE=true
- [x] SasPay : SASPAY_API_KEY et SASPAY_WEBHOOK_SECRET enregistrés dans le coffre ; code prêt (session de paiement + webhook signé /api/public/saspay-webhook)
- [x] SasPay : mode test activé (SASPAY_PAYMENTS_ENABLED=true) ; webhook /api/public/saspay-webhook vérifié : il refuse une confirmation non signée (401)
- [ ] SasPay : paiement de test bout en bout avec un compte client, puis création du webhook dans app.saspay.me vers https://mali-makers-market.lovable.app/api/public/saspay-webhook pour la confirmation automatique
- [ ] SasPay : versements aux vendeurs — adresse IP fixe exigée par SasPay, donc versements depuis le tableau de bord SasPay pour l'instant
- [x] Stripe : STRIPE_TEST_API_KEY (sk_test_), STRIPE_WEBHOOK_SECRET et STRIPE_PAYMENTS_ENABLED=true enregistrés — mode test uniquement, aucune clé réelle dans ce projet
- [ ] Stripe : paiement de test bout en bout avec une carte de test, et endpoint à créer dans Stripe vers https://mali-makers-market.lovable.app/api/public/stripe-webhook
- [x] Parcours de test guidé /admin/payment-tests (réservé aux administrateurs, vérifié côté serveur) : contrôle de configuration, commande fictive TEST-… de 1 000 FCFA marquée « Démo », paiement SasPay ou Stripe en mode test, suivi du statut, nettoyage
- [x] Accès à /admin/payment-tests vérifié : le compte du propriétaire était Fabricant seulement, il a été mis administrateur à sa demande ; la page s'ouvre et affiche SasPay et Stripe « Prêt pour un paiement de test »
- [ ] Test de paiement bout en bout par le propriétaire — la page est accessible et la configuration est verte, il reste à créer la commande de test puis payer avec une carte de test
- [ ] Passage en argent réel : seulement après validation des tests et demande explicite du propriétaire

## Plus tard (hors sprint 1)
- Mobile Money, wallet, retraits, commissions, messagerie temps réel
