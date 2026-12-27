import { describe, expect, it } from 'vitest';

import i18n from '@/i18n';

import {
  joinParts,
  loanTerms,
  priceLabel,
  profileLines,
  projectDescription,
  projectLabel,
  prorataNote,
  rfrLabel,
} from './labels';
import { type BrokerSettings, DEFAULT_SETTINGS } from './settings';

const t = i18n.getFixedT('fr', 'brokerSummary');
const settings = (patch: Partial<BrokerSettings>) => ({ ...DEFAULT_SETTINGS, ...patch });
const lines = (patch: Partial<BrokerSettings>) => profileLines(t, settings(patch), '2026-06-15');

describe('profileLines', () => {
  it('ne produit rien, sans séparateur, quand rien n’est saisi', () => {
    expect(lines({})).toEqual({ main: '', secondary: '' });
  });

  it('joint les seules valeurs renseignées', () => {
    const { main, secondary } = lines({
      birthDate: '1990-01-15',
      children: '2',
      firstTimeBuyer: true,
      job: '  ',
      contract: 'permanent',
      jobSince: '2019-03-01',
      careerSince: '2008',
      mainBank: 'BNP',
    });
    expect(main).toBe('36 ans · 2 enfants à charge · primo-accédant · CDI depuis mars 2019');
    expect(secondary).toBe("18 ans d'expérience · banque principale : BNP");
  });

  it("donne la date seule sans contrat et ignore une date d'embauche future", () => {
    expect(lines({ jobSince: '2021-03-01' }).main).toBe('En poste depuis mars 2021');
    expect(lines({ jobSince: '2099-03-01', contract: 'permanent' }).main).toBe('CDI');
  });

  it("omet les enfants à charge quand il n'y en a aucun", () => {
    expect(lines({ children: '0', job: 'Ingénieur' }).main).toBe('Ingénieur');
  });
});

describe('projectDescription et loanTerms', () => {
  it('omettent les valeurs absentes', () => {
    expect(projectDescription(t, settings({}))).toBe('');
    expect(projectDescription(t, settings({ projectSurface: '70', projectTimeline: '2027' }))).toBe(
      '70 m² · 2027',
    );
    expect(loanTerms(t, settings({}), null)).toBe('');
    expect(loanTerms(t, settings({ projectRate: '3.4' }), 20)).toMatch(/^20 ans à 3,4\s%$/);
  });
});

describe('joinParts, priceLabel et projectLabel', () => {
  it('écartent les valeurs vides', () => {
    expect(joinParts([' Apport ', '  ', 'PEL'])).toBe('Apport · PEL');
    expect(projectLabel(t, '', null)).toBe('');
    expect(projectLabel(t, 'main_home', 240000)).toMatch(/^Résidence principale · 240\s000/);
  });

  it('donnent un prix seul ou une fourchette', () => {
    expect(priceLabel(t, { price: null, priceMin: null })).toBe('');
    expect(priceLabel(t, { price: 300000, priceMin: null })).toMatch(/^300\s000\s€$/);
    expect(priceLabel(t, { price: 300000, priceMin: 250000 })).toMatch(
      /^250\s000\s€ à 300\s000\s€$/,
    );
  });
});

describe('prorataNote et rfrLabel', () => {
  const row = (year: string, isProrated: boolean) => ({
    year,
    variable: 1000,
    isProrated,
    savingsPlan: null,
  });

  it("n'explique que les années au prorata, avec l'arrivée si elle les justifie", () => {
    expect(prorataNote(t, [row('2025', false)], '2025-03-01')).toBe('');
    expect(prorataNote(t, [row('2025', true)], '')).toBe(
      'Prorata : période travaillée incomplète.',
    );
    expect(prorataNote(t, [row('2025', true)], '2025-03-01')).toBe(
      'Prorata : période travaillée incomplète, arrivée en mars 2025.',
    );
  });

  it("précise l'année du revenu fiscal quand elle est saisie", () => {
    expect(rfrLabel(t, '31 000 €', ' ')).toBe('Revenu fiscal de référence : 31 000 €');
    expect(rfrLabel(t, '31 000 €', '2025')).toBe(
      'Revenu fiscal de référence (revenus 2025) : 31 000 €',
    );
  });
});
