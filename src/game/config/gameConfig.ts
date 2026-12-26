import type { AffinityTier, ProbabilityModelConfig, RiskLevel } from '../models/types';

export const GAME_CONFIG = {
  schemaVersion: 9,
  stats: {
    min: 0,
    injuredFloor: 1,
    /** Cap liberado acima de 10 (até 20) para progressão longa e missões de alto nível */
    max: 20,
    injuryPenaltyPerLevel: 1,
  },
  probability: {
    defaultModel: {
      type: 'weighted_coverage',
      minimum: 0.15,
      maximum: 1.0,
      gamma: 1.0,
    } as ProbabilityModelConfig,
    /** Se a equipe não preencher todos os requisitos exatamente, a chance NUNCA pode ser 100% */
    incompleteRequirementsMaxChance: 0.94,
    riskCaps: {
      low: 1.0,
      normal: 1.0,
      high: 0.96,
      critical: 0.92,
    } as Record<RiskLevel, number>,
  },
  rngAssistance: {
    initialAutoWins: 3,
    autoWinThreshold: 0.76,
    lowChanceFloorMin: 0.01,
    lowChanceFloorMax: 0.14,
    lowChanceFloorValue: 0.15,
  },
  timing: {
    minTravelSec: 3,
    minWorkSec: 4,
    /** Turnos mais longos e cadenciados */
    baseRestSec: {
      low: 14,
      normal: 18,
      high: 24,
      critical: 30,
    } as Record<RiskLevel, number>,
    failureRestExtraSec: 10,
  },
  shiftLimits: {
    /** Limite base de heróis distintos que podem atuar no mesmo turno (upgradeável após Turno 6) */
    baseHeroesPerShift: 5,
    /** Intervalo padrão entre Chefões (Turno 3, 6, 9, 12, 15, 18) */
    bossIntervalShifts: 3,
  },
  progression: {
    /** Heróis começam no Nível 0 (sem habilidades), ganham +1 ponto de atributo por nível */
    startingLevel: 0,
    maxLevel: 10,
    /** Rate de XP mais cadenciada: Nv.0->1 = 200, 1->2 = 320, 2->3 = 440, ..., 9->10 = 1280 */
    baseXpForLevelZero: 200,
    xpIncrementPerLevel: 120,
    statPointsPerLevel: 1,
    dispatcherBaseXp: 260,
    dispatcherXpIncrement: 140,
    failureXpRatio: 0.3,
  },
  satisfaction: {
    /** Nenhum herói começa com lealdade alta demais */
    initialDefault: 48,
    initialOsPiores: 26,
    initialRecruit: 36,
    initialExBoss: 28,
    min: 0,
    max: 100,
    thresholds: {
      loyal: 75,
      stable: 40,
      discontent: 20,
    },
    loyalChanceBonus: 0.03,
    discontentChancePenalty: -0.04,
    insubordinateChancePenalty: -0.08,
    gainOnSuccess: 7,
    gainOnVolunteerSuccess: 5,
    gainOnLevelUp: 6,
    gainOnSynergyPartner: 3,
    lossOnFailure: -12,
    lossOnInjury: -8,
    lossOnDispatchedInjured: -10,
    lossOnOverwork: -8,
    lossOnMissedVolunteer: -7,
    overworkMissionThreshold: 4,
  },
  affinity: {
    maxPoints: 100,
    /** Ganho base entre duplas que atuam juntas (escalado pela compatibilidade de personalidade!) */
    gainOnSuccess: 9,
    gainOnFailure: 3,
    gainOnBossVictory: 14,
    /** Limiares mais altos para desbloquear sinergias (os heróis precisam se conhecer primeiro!) */
    duoComboTier1Min: 35,
    duoComboTier2Min: 68,
    duoComboTier3Min: 95,
    /** Cap rígido de atributos por sinergia: NUNCA pode passar de 3 atributos! */
    maxSynergyStatBonus: 3,
    /** Primeiro nível de sinergia: +1 atributo OU +8% de chance (nunca os dois juntos) */
    tier1ChanceBonus: 0.08,
    tier2ChanceBonus: 0.12,
    tier3ChanceBonus: 0.16,
    tiers: [
      {
        level: 0,
        name: 'Desconhecido',
        minPoints: 0,
        copyRatio: 0,
        copiesTwoStats: false,
        copiesStylePassive: false,
        bonusSuccessChance: 0,
      },
      {
        level: 1,
        name: 'Parceiro',
        minPoints: 25,
        copyRatio: 0.2,
        copiesTwoStats: false,
        copiesStylePassive: false,
        bonusSuccessChance: 0,
      },
      {
        level: 2,
        name: 'Sintonia',
        minPoints: 50,
        copyRatio: 0.35,
        copiesTwoStats: false,
        copiesStylePassive: true,
        bonusSuccessChance: 0,
      },
      {
        level: 3,
        name: 'Irmão de Campo',
        minPoints: 75,
        copyRatio: 0.5,
        copiesTwoStats: true,
        copiesStylePassive: true,
        bonusSuccessChance: 0,
      },
    ] as readonly AffinityTier[],
  },
  optimizer: {
    alphaSuccess: 100,
    betaAgents: 11,
    lambdaRisk: 14,
    muOpportunity: 4,
  },
  initialResources: {
    credits: 350,
    reputation: 60,
  },
  bossEncounter: {
    maxTurnsSafetyCap: 140,
    defeatXpRatio: 0.3,
    victorySatisfactionGain: 14,
    defeatSatisfactionLoss: -8,
  },
  intermission: {
    chatsPerIntermission: 2,
  },
} as const;
