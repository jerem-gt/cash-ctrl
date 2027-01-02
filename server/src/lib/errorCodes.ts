import { BASE_ERROR_MESSAGES, createErrorRegistry } from '@jerem-gt/ctrl-shared/server/apiErrors';
import { AUTH_ERROR_MESSAGES } from '@jerem-gt/ctrl-shared/server/auth';

/**
 * Registre unique des codes d'erreur de l'API et de leurs messages FR de repli : les codes de base
 * de ctrl-shared (`common.*`, `validation.*`) puis ceux de CashCtrl.
 *
 * Le serveur renvoie `{ error: { code, message, params? } }` : `code` est la clé
 * stable traduite côté client (namespace i18n `errors`), `message` est le rendu FR
 * (repli si une traduction manque, et lisibilité en debug/logs). Les templates
 * utilisent des placeholders `{{param}}` interpolés par `renderMessage`.
 */
export const ERROR_MESSAGES = {
  ...BASE_ERROR_MESSAGES,
  // Comptes et authentification : module d'auth de ctrl-shared.
  ...AUTH_ERROR_MESSAGES,

  // ── Comptes ───────────────────────────────────────────────────────────────
  'account.not_found': 'Compte introuvable',
  'account.already_closed': 'Ce compte est déjà clôturé',
  'account.not_closed': "Ce compte n'est pas clôturé",
  'account.favorite_closed': 'Un compte clôturé ne peut pas être favori',
  'account.favorites_out_of_sync': 'La liste des favoris a changé, rechargez la page.',
  'account.close_requires_zero_or_target':
    'Le solde doit être nul ou un compte de destination est requis',

  // ── Types de compte ───────────────────────────────────────────────────────
  'account_type.not_found': 'Type de compte introuvable',
  'account_type.in_use': 'Ce type est utilisé par {{count}} compte(s).',

  // ── Transactions ──────────────────────────────────────────────────────────
  'transaction.not_found': 'Transaction introuvable',
  'transaction.no_direct_on_av_per':
    'Impossible de créer une transaction directement sur un compte AV/PER',
  'transaction.use_transfers_update': 'Utilisez PUT /api/transfers/:id pour modifier un transfert',
  'transaction.use_transfers_delete':
    'Utilisez DELETE /api/transfers/:id pour supprimer un transfert',
  'transaction.is_stock_fees':
    "Cette transaction correspond aux frais d'une opération boursière. Modifiez l'opération pour changer les frais.",

  'transaction.splits_total_mismatch':
    'La somme des ventilations ({{sum}} €) doit être égale au montant ({{total}} €)',

  // ── Transferts ────────────────────────────────────────────────────────────
  'transaction.is_loan_interest':
    "Cette transaction est la part d'intérêts d'une mensualité de prêt. Modifiez la mensualité pour la changer.",
  'transfer.same_account': 'Les deux comptes doivent être différents',
  'transfer.not_a_transfer_update':
    "Ce n'est pas un transfert — utilisez PUT /api/transactions/:id",
  'transfer.not_a_transfer_delete':
    "Ce n'est pas un transfert — utilisez DELETE /api/transactions/:id",
  'transfer.use_loan_prepayment':
    'Un prêt se rembourse depuis sa page, avec « Remboursement anticipé ».',
  'transfer.is_loan_prepayment':
    'Ce virement est un remboursement anticipé : annulez-le depuis la page du prêt.',
  'transfer.loan_account_locked': 'Une mensualité de prêt reste versée au compte de ce prêt.',

  // ── Banques ───────────────────────────────────────────────────────────────
  'bank.not_found': 'Banque introuvable',
  'bank.in_use': 'Cette banque est utilisée par {{count}} compte(s).',
  'bank.no_file': 'Aucun fichier fourni',
  'bank.no_login_url': "Cette banque n'a pas d'adresse de connexion",
  'bank.logo_fetch_failed': 'Aucun logo trouvé pour ce site',

  // ── Catégories / sous-catégories / moyens de paiement ─────────────────────
  'category.not_found': 'Catégorie introuvable',
  'category.in_use':
    'Cette catégorie est utilisée par {{count}} transaction(s) et ne peut pas être supprimée.',
  'subcategory.not_found': 'Sous-catégorie introuvable',
  'subcategory.in_use':
    'Cette sous-catégorie est utilisée par {{count}} transaction(s) et ne peut pas être supprimée.',
  'payment_method.not_found': 'Moyen de paiement introuvable',
  'payment_method.in_use':
    'Ce moyen de paiement est utilisé par {{count}} transaction(s) et ne peut pas être supprimé.',

  // ── Remboursements ────────────────────────────────────────────────────────
  'reimbursement.only_expense': 'Seules les dépenses peuvent avoir des remboursements',
  'reimbursement.linked_not_found': 'Transaction liée introuvable',
  'reimbursement.linked_must_be_income': 'La transaction liée doit être un revenu',

  // ── Planifications ────────────────────────────────────────────────────────
  'scheduled.not_found': 'Planification introuvable',
  'scheduled.destination_required': 'Un compte destination est requis pour un transfert',
  'scheduled.account_must_be_av_per': 'Le compte doit être une assurance vie ou un PER',
  'scheduled.source_required_versement': 'Un compte source est requis pour un versement planifié',

  // ── Assurance ─────────────────────────────────────────────────────────────
  'insurance.account_not_insurance': "Ce compte n'est pas une enveloppe assurance",
  'insurance.support_not_found': 'Support introuvable',
  'insurance.support_source_not_found': 'Support source introuvable',
  'insurance.support_dest_not_found': 'Support destination introuvable',
  'insurance.support_has_operations': 'Ce support a des opérations enregistrées',
  'insurance.operation_not_found': 'Opération introuvable',
  'insurance.supports_must_differ': 'Les supports source et destination doivent être différents',
  'insurance.interets_euro_only': 'Les intérêts ne concernent que les fonds euro',
  'insurance.revalorisation_uc_only': 'La revalorisation ne concerne que les UC',
  'insurance.arbitrage_not_editable': 'Les arbitrages ne peuvent pas être modifiés',
  'insurance.amount_positive': 'Le montant doit être positif',
  'insurance.net_amount_positive':
    'Le montant net après frais et prélèvements sociaux doit être positif',
  'insurance.insufficient_balance': 'Solde insuffisant : {{balance}} € disponible(s)',
  'insurance.insufficient_balance_support': 'Solde insuffisant sur {{support}} : {{balance}} €',

  // ── Bourse ────────────────────────────────────────────────────────────────
  'stock.operation_not_found': 'Opération introuvable',
  'stock.account_not_investment': "Ce compte n'est pas un compte d'investissement",
  'stock.source_account_not_found': 'Compte source introuvable',
  'stock.dest_account_not_found': 'Compte destination introuvable',
  'stock.source_not_investment': "Le compte source n'est pas un compte d'investissement",
  'stock.dest_not_investment': "Le compte destination n'est pas un compte d'investissement",
  'stock.accounts_must_differ': 'Les comptes source et destination doivent être différents',
  'stock.price_not_found': 'Cotation introuvable pour {{ticker}}',
  'stock.insufficient_position': 'Position insuffisante : {{available}} action(s) disponible(s)',
  'stock.net_amount_after_fees_positive': 'Le montant net après frais doit être positif',
  'stock.net_amount_positive': 'Le montant net doit être positif',
  'stock.ticker_required': 'Le ticker est requis',
  'stock.ticker_not_cached': 'Aucune cotation en cache pour {{ticker}}',
  'stock.ticker_in_use':
    'Impossible de supprimer {{ticker}} : il est encore utilisé par une position ou un historique de prix.',
  'stock.ticker_exists': 'Le ticker {{ticker}} existe déjà dans la cache.',
  'stock.ticker_used_by_others':
    'Impossible de renommer {{ticker}} : il est détenu par un autre utilisateur.',
  'stock.ticker_same': 'Le nouveau ticker doit être différent de l’actuel.',

  // ── Prêts ─────────────────────────────────────────────────────────────────
  'loan.not_found': 'Prêt introuvable',
  'loan.installment_not_found': 'Mensualité introuvable',
  'loan.closed': 'Ce prêt est clôturé.',
  'loan.installments_pending': "Validez d'abord les échéances dues avant cette date.",
  'loan.prepayment_not_found': 'Remboursement anticipé introuvable',
  'loan.prepayment_exceeds': 'Le montant dépasse le capital restant dû ({{remaining}} €).',
  'loan.prepayment_date_invalid':
    "La date doit être comprise entre la dernière opération du prêt ({{earliest}}) et aujourd'hui.",
  'loan.prepayment_source_invalid': 'Ce compte ne peut pas être débité pour rembourser un prêt.',
  'loan.prepayment_locked':
    "Seul le dernier remboursement peut être annulé, tant qu'aucune échéance suivante n'est payée.",
  'loan.installment_locked':
    'Cette échéance précède un remboursement anticipé : elle doit rester payée, capital compris.',
  'loan.balance_mismatch':
    'Le solde du compte ne correspond pas au capital restant dû : vérifiez les virements manuels et les mensualités modifiées.',
  'loan.close_requires_prepayment':
    'Il reste du capital à rembourser : soldez le prêt par un remboursement anticipé.',
  'loan.reopen_requires_cancel':
    'Ce prêt a été soldé par anticipation : annulez ce remboursement pour le rouvrir.',

  // ── Sauvegardes ───────────────────────────────────────────────────────────
  'backup.invalid_filename': 'Nom de fichier invalide',
  'backup.not_found': 'Backup introuvable',

  // ── Fiscalité ─────────────────────────────────────────────────────────────
  'tax.bracket_not_found': 'Barème {{year}} introuvable',

  // ── Réglages ──────────────────────────────────────────────────────────────
  'settings.ref_not_owned': "{{col}} : l'id {{id}} n'appartient pas à cet utilisateur",

  // ── Règles de catégorisation ──────────────────────────────────────────────
  'categorization_rule.not_found': 'Règle introuvable',
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;
export type { ErrorParams } from '@jerem-gt/ctrl-shared/server/errors';

/** `renderMessage`, `buildError` et `sendError` sur ce registre (cf. ctrl-shared `apiErrors`). */
export const errorRegistry = createErrorRegistry(ERROR_MESSAGES);
export const { renderMessage, buildError, sendError } = errorRegistry;
