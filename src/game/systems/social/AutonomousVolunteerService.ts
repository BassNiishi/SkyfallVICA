import { isAgentSelectable } from '../../calculations/TeamBuilder';
import type {
  AgentState,
  AutonomousVolunteerProposal,
  CallInstance,
  FacilityLevels,
  SlotAssignment,
  SocialIntelligenceState,
  VolunteerMotivation,
} from '../../models/types';
import { computeFacilityBonuses } from '../FacilityService';
import {
  classifyRivalryKind,
  computeAffinityToneTier,
  getDirectedRelation,
} from './DirectedRelationService';
import { applySignatureVoice } from './UtteranceRealizer';
import { g, pronouns } from './PronounHelper';

/**
 * Seção 7 — Autonomia de Escala & Voluntários Comprometidos:
 * Avalia quais heróis disponíveis no turno desejam acompanhar, proteger,
 * competir ou atuar em sinergia com os heróis já selecionados pelo Operador.
 * Respeita rigorosamente disponibilidade, ferimentos, limite de vagas, limite de efetivo e E.R.V.A.S.!
 */
export function evaluateMissionVolunteers(
  call: CallInstance,
  currentAssignments: readonly SlotAssignment[],
  shiftAgents: readonly AgentState[],
  social: SocialIntelligenceState | undefined,
  deployedHeroIdsThisShift: readonly string[],
  facilities: FacilityLevels,
): AutonomousVolunteerProposal[] {
  if (call.status !== 'open' || currentAssignments.length === 0) {
    return [];
  }

  const assignedIds = new Set(currentAssignments.map((a) => a.agentId));
  const selectedAgents = currentAssignments
    .map((a) => shiftAgents.find((ag) => ag.id === a.agentId))
    .filter((ag): ag is AgentState => Boolean(ag));

  if (selectedAgents.length === 0) return [];

  const hasOpenSlot = currentAssignments.length < call.maxSlots;
  const maxHeroesPerShift = computeFacilityBonuses(facilities).maxHeroesPerShift;
  const deployedSet = new Set(deployedHeroIdsThisShift);
  const projectedDeployedCount = new Set([
    ...deployedHeroIdsThisShift,
    ...currentAssignments.map((a) => a.agentId),
  ]).size;

  const proposals: Array<{ proposal: AutonomousVolunteerProposal; priority: number }> = [];

  for (const candidate of shiftAgents) {
    if (assignedIds.has(candidate.id)) continue;
    // Regra de validade 7.5: precisa estar disponível, não ferido grave/incapacitado e sem recusa desta missão
    if (!isAgentSelectable(candidate)) continue;
    if (candidate.injuryLevel >= 2) continue;
    if (candidate.refusedCallIds.includes(call.id)) continue;

    // Regra E.R.V.A.S.: não se voluntaria se já houver mulher escalada
    if (candidate.refusesWomen && selectedAgents.some((s) => s.gender === 'female')) continue;
    if (candidate.gender === 'female' && selectedAgents.some((s) => s.refusesWomen)) continue;

    // Respeita limite de efetivo do turno
    const wouldExceedShiftLimit =
      !deployedSet.has(candidate.id) && projectedDeployedCount >= maxHeroesPerShift;

    let bestMotive: VolunteerMotivation | null = null;
    let bestTarget: AgentState | null = null;
    let bestScore = 0;

    for (const target of selectedAgents) {
      const rel = getDirectedRelation(social, candidate.id, target.id);
      const tone = computeAffinityToneTier(rel);
      const rivalryKind = classifyRivalryKind(rel);
      const isPartner =
        rel.romancePhase === 'committed' || rel.romancePhase === 'dating_casual';

      // 1) Casal estabelecido / paixão forte quer acompanhar o parceiro!
      if (isPartner || (rel.attraction >= 62 && rel.trust >= 45)) {
        const sc = 92 + rel.attraction * 0.2;
        if (sc > bestScore) {
          bestScore = sc;
          bestMotive = 'romantic_partner';
          bestTarget = target;
        }
      }

      // 2) Proteção de amigo próximo ferido ou missão de risco Alto/Crítico
      if (
        (tone === 'deep_bond' || tone === 'close') &&
        (target.injuryLevel > 0 || call.risk === 'high' || call.risk === 'critical')
      ) {
        const sc = 86 + rel.intimacy * 0.2;
        if (sc > bestScore) {
          bestScore = sc;
          bestMotive = 'wants_to_protect';
          bestTarget = target;
        }
      }

      // 3) Rivalidade saudável ou competitiva -> quer ir para SUPERAR o rival!
      if (rivalryKind === 'healthy' || rivalryKind === 'competitive') {
        const sc = 78 + rel.rivalry * 0.25;
        if (sc > bestScore) {
          bestScore = sc;
          bestMotive = 'rival_challenge';
          bestTarget = target;
        }
      }

      // 4) Parceiro de sinergia altíssima (mesmo sem amizade profunda!)
      if (rel.synergy >= 68 && rivalryKind !== 'hostile') {
        const sc = 74 + rel.synergy * 0.22;
        if (sc > bestScore) {
          bestScore = sc;
          bestMotive = 'high_synergy_partner';
          bestTarget = target;
        }
      }

      // 5) Amigo muito próximo quer ir junto
      if (tone === 'deep_bond' || rel.friendship >= 72) {
        const sc = 70 + rel.friendship * 0.2;
        if (sc > bestScore) {
          bestScore = sc;
          bestMotive = 'wants_to_accompany';
          bestTarget = target;
        }
      }
    }

    if (!bestMotive || !bestTarget) continue;

    const quote = buildVolunteerQuote(candidate, bestTarget, bestMotive, hasOpenSlot && !wouldExceedShiftLimit);
    const canAutoCommit = hasOpenSlot && !wouldExceedShiftLimit;
    const blockedReason = !hasOpenSlot
      ? 'Todas as vagas desta ocorrência já estão preenchidas.'
      : wouldExceedShiftLimit
        ? `Limite de efetivo do turno (${maxHeroesPerShift}) atingido.`
        : undefined;

    proposals.push({
      priority: bestScore,
      proposal: {
        missionId: call.id,
        heroId: candidate.id,
        targetHeroId: bestTarget.id,
        selectionType: 'autonomous_volunteer',
        volunteerReason: bestMotive,
        locked: true,
        initiatedBy: candidate.id,
        quote,
        canAutoCommit,
        blockedReason,
      },
    });
  }

  return proposals
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 2)
    .map((p) => p.proposal);
}

function buildVolunteerQuote(
  hero: AgentState,
  target: AgentState,
  motive: VolunteerMotivation,
  hasSpace: boolean,
): string {
  if (!hasSpace) {
    return applySignatureVoice(
      hero,
      motive === 'rival_challenge'
        ? `"Sem vaga pra mim com ${target.codename}? Tsc... na próxima não me deixa de fora, Operador."`
        : `"Poxa, Operador, queria muito ir com ${target.codename} nessa... me chama na próxima!"`,
      `Ele queria muito ir com ${target.codename}, mas ficou sem vaga!`,
    );
  }

  switch (motive) {
    case 'romantic_partner':
      return applySignatureVoice(
        hero,
        `"Espera, Operador — se ${target.codename} vai nessa, eu também vou! Não vou ficar olhando no radar enquanto ${pronouns(target, { situation: 'combat' }).subj} arrisca a pele."`,
        `Ele insistiu em acompanhar ${target.codename} na missão!`,
      );
    case 'wants_to_protect':
      return applySignatureVoice(
        hero,
        `"Você vai mandar ${target.codename} nesse risco sem minha cobertura? Me coloca nessa escala agora, Operador."`,
        `Ele quer ir junto pra proteger ${target.codename}!`,
      );
    case 'rival_challenge':
      return applySignatureVoice(
        hero,
        `"Se ${target.codename} acha que vai resolver isso ${g(target, 'sozinho', 'sozinha', { situation: 'combat' })} e levar todo o crédito, quero ver! Operador, me coloca nessa — quero competir de perto!"`,
        `Ele se ofereceu pra competir direto com ${target.codename}!`,
      );
    case 'high_synergy_partner':
      return applySignatureVoice(
        hero,
        `"Operador, eu e ${target.codename} operamos na mesma frequência — se me escalar junto, a gente fecha essa ocorrência com o dobro de precisão."`,
        `Ele pediu pra ir junto por causa da ótima sinergia com ${target.codename}!`,
      );
    default:
      return applySignatureVoice(
        hero,
        `"Se ${target.codename} tá indo nessa, eu também quero participar, Operador!"`,
        `Ele pediu pra acompanhar ${target.codename}!`,
      );
  }
}

/**
 * Compromete um voluntário espontâneo em uma vaga livre da escala com `locked: true`
 * (Seção 7.4: uma vez aceito pelo sistema, o Operador não pode simplesmente removê-lo!).
 */
export function commitAutonomousVolunteerToAssignments(
  currentAssignments: readonly SlotAssignment[],
  proposal: AutonomousVolunteerProposal,
  maxSlots: number,
): { ok: boolean; assignments: SlotAssignment[]; error?: string } {
  if (!proposal.canAutoCommit) {
    return {
      ok: false,
      assignments: [...currentAssignments],
      error: proposal.blockedReason ?? 'Não há vaga disponível para este voluntário.',
    };
  }
  if (currentAssignments.some((a) => a.agentId === proposal.heroId)) {
    return {
      ok: false,
      assignments: [...currentAssignments],
      error: 'Este herói já está na formação.',
    };
  }
  if (currentAssignments.length >= maxSlots) {
    return {
      ok: false,
      assignments: [...currentAssignments],
      error: 'Não há slots livres nesta ocorrência.',
    };
  }

  const usedSlots = new Set(currentAssignments.map((a) => a.slot));
  let freeSlot = 0;
  while (usedSlots.has(freeSlot) && freeSlot < maxSlots) {
    freeSlot += 1;
  }
  if (freeSlot >= maxSlots) {
    return {
      ok: false,
      assignments: [...currentAssignments],
      error: 'Sem slot livre.',
    };
  }

  const next: SlotAssignment[] = [
    ...currentAssignments,
    {
      agentId: proposal.heroId,
      slot: freeSlot,
      selectionType: 'autonomous_volunteer' as const,
      volunteerReason: proposal.volunteerReason,
      locked: true,
      initiatedBy: proposal.initiatedBy,
      volunteerQuote: proposal.quote,
    },
  ].sort((a, b) => a.slot - b.slot);

  return { ok: true, assignments: next };
}
