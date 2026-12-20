# 💸 CashCtrl

Application de gestion de finances personnelles — multi-comptes, transactions planifiées, portefeuille boursier, assurances-vie et prêts.

---

## Aperçu

| Dashboard                                      | Transactions                                         |
| ---------------------------------------------- | ---------------------------------------------------- |
| ![Dashboard](./docs/screenshots/dashboard.png) | ![Transactions](./docs/screenshots/transactions.png) |

| Portefeuille boursier (PEA)                | Assurance-vie                                       |
| ------------------------------------------ | --------------------------------------------------- |
| ![PEA](./docs/screenshots/account-pea.png) | ![Assurance-vie](./docs/screenshots/account-av.png) |

| Planifications                                      | Paramètres                                     |
| --------------------------------------------------- | ---------------------------------------------- |
| ![Planifications](./docs/screenshots/scheduled.png) | ![Paramètres](./docs/screenshots/settings.png) |

| Rapports                                    | Compte courant (prévisionnel)                            |
| ------------------------------------------- | -------------------------------------------------------- |
| ![Rapports](./docs/screenshots/reports.png) | ![Compte courant](./docs/screenshots/account-detail.png) |

| Synthèse pour un courtier                          |
| -------------------------------------------------- |
| ![Synthèse](./docs/screenshots/broker-summary.png) |

| Simulateur de prêt                                   |
| ---------------------------------------------------- |
| ![Simulateur](./docs/screenshots/loan-simulator.png) |

### 🌗 Thème clair / sombre

L'interface suit la préférence système et se bascule manuellement (Clair / Sombre / Système) depuis les Réglages.

| Clair                                                | Sombre                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| ![Dashboard clair](./docs/screenshots/dashboard.png) | ![Dashboard sombre](./docs/screenshots/dashboard-dark.png) |

---

## ✨ Fonctionnalités

| Domaine                 | Détail                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Comptes**             | Multi-comptes, multi-banques avec logos auto, favoris ordonnables, disponibilité de l'épargne par type de compte                                                                                                                                                                                                                                                                   |
| **Transactions**        | Revenus / dépenses, catégories, sous-catégories, notes, fractionnement ; filtres dans l'URL (partage, favoris, retour arrière), dont « sans catégorie », validées / non validées, virements exclus                                                                                                                                                                                 |
| **Transferts**          | Double écriture atomique entre comptes                                                                                                                                                                                                                                                                                                                                             |
| **Planifiées**          | Récurrence flexible (jour / semaine / mois / an), gestion jours fériés                                                                                                                                                                                                                                                                                                             |
| **Prévisionnel**        | Solde projeté à 30/90 jours (planifiées, transferts, échéances de prêts), alerte de découvert sur le dashboard, historique + projection par compte                                                                                                                                                                                                                                 |
| **Recherche globale**   | Palette de commande (Ctrl+K / ⌘K) : comptes, transactions (libellé et notes), planifications, titres et pages — insensible aux accents                                                                                                                                                                                                                                             |
| **Portefeuille**        | Achats / ventes / transferts de titres, suivi PRU, prix historiques, gestion des tickers (suppression des caches inutilisés)                                                                                                                                                                                                                                                       |
| **Assurance-vie**       | Supports euro/UC, versements, rachats, arbitrages, intérêts, réévaluations                                                                                                                                                                                                                                                                                                         |
| **Prêts**               | Tableau d'amortissement, remboursements anticipés                                                                                                                                                                                                                                                                                                                                  |
| **Remboursements**      | Suivi des dépenses à se faire rembourser                                                                                                                                                                                                                                                                                                                                           |
| **Simulateur PER**      | Calcul de la déductibilité fiscale (barèmes IR en base)                                                                                                                                                                                                                                                                                                                            |
| **Rapports**            | Comparaison annuelle revenus/dépenses et performances boursières par année ; catégories et métriques du dashboard cliquables vers les transactions correspondantes                                                                                                                                                                                                                 |
| **Synthèse courtier**   | Document imprimable / PDF pour un courtier en crédit immobilier : situation, projet et apport, revenus et historique du variable, charges, crédits en cours, épargne et capacité d'épargne, taux d'endettement, reste à vivre et mensualité possible ; liste des justificatifs à réunir, imprimée à part ; réglages et sauvegardes nommées conservés dans le navigateur uniquement |
| **Simulateur de prêt**  | Comparaison de trois offres au plus : mensualité, coût total, TAEG estimé, endettement et montant empruntable d'après la synthèse courtier                                                                                                                                                                                                                                         |
| **Catégorisation auto** | Règles LIKE pour affecter automatiquement une catégorie aux transactions                                                                                                                                                                                                                                                                                                           |
| **Import / Export**     | Import QIF / XHB (Homebank) / CSV (wizard de mapping colonnes) ; export JSON toutes entités                                                                                                                                                                                                                                                                                        |
| **Sauvegarde**          | Sauvegardes incrémentales automatiques                                                                                                                                                                                                                                                                                                                                             |
| **2FA**                 | Double authentification TOTP (Google Authenticator, Authy…) ; « Se souvenir de cet appareil » 30 jours, révocable dans les Réglages                                                                                                                                                                                                                                                |
| **i18n**                | Interface disponible en français et en anglais via react-i18next — détection automatique de la langue du navigateur, sélecteur dans les Réglages, persistance localStorage ; namespaces par feature                                                                                                                                                                                |

---

## 🚀 Démarrage rapide

```bash
git clone https://github.com/jerem-gt/cashctrl
cd cashctrl
npm install
npm run dev
```

- Frontend : <http://localhost:5173>
- Backend : <http://localhost:3000>

**Premier démarrage :** aucun compte n'existe. Le serveur écrit dans ses logs une ligne `setup token: <jeton>` (Docker : `docker logs cash-ctrl | grep "setup token"`) ; ouvrir l'application et saisir ce jeton pour créer le premier compte, qui est administrateur. Les autres comptes se gèrent ensuite dans l'application.

**Mot de passe oublié :** un lien valable 30 minutes est envoyé par e-mail si le compte a une adresse et que le serveur a un SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) ainsi que `APP_URL` (URL publique, sans slash final). Sinon, le lien est écrit dans les logs du serveur. Voir `server/.env.example`.

---

## 🧱 Stack

| Couche          | Technologie                          | Version |
| --------------- | ------------------------------------ | ------- |
| Frontend        | React + Vite                         | 19 / 8  |
| Style           | Tailwind CSS                         | 4       |
| État async      | TanStack Query                       | 5       |
| Routing         | React Router                         | 7       |
| Backend         | Node.js + Express                    | 24 / 5  |
| Base de données | SQLite (better-sqlite3)              | —       |
| Validation      | Zod                                  | 4       |
| Charts          | Recharts                             | 3       |
| i18n            | react-i18next                        | 15      |
| Tests           | Vitest + Testing Library + MSW       | 4       |
| CI/CD           | GitHub Actions + Docker + Watchtower | —       |

---

## 📁 Structure

```
client/src/
  pages/          → 10 pages (Dashboard, Transactions, Accounts, Reports, Scheduled, Settings…)
  components/     → Composants UI réutilisables
  features/       → Modules autonomes (settings…)
  hooks/          → Logique métier + data fetching (TanStack Query)
  lib/            → Utilitaires (format, money, parseurs, calcul fiscal)
  api/            → Client fetch

server/src/
  modules/        → 22 modules (accounts, transactions, stocks, insurance, loans, categorization-rules…)
  db/             → Schéma, seeds, migrations SQLite
  lib/            → Helpers métier (money, scheduled, backup…)
```

---

## 🧪 Tests

```bash
npm test --workspace=server   # Vitest + supertest + SQLite in-memory
npm test --workspace=client   # Vitest + Testing Library + MSW
```

---

## 🚀 Déploiement

Image Docker multi-stage via GitHub Actions. Déployée sur NAS Synology par une stack Portainer qui lit `docker-compose.yml` depuis GitHub.

---

## 📄 Licence

MIT
