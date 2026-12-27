import { describe, expect, it } from 'vitest';

import i18n from '@/i18n';

import { loanTerms, profileLines, projectDescription } from './labels';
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
