import type { AgentState, CallDefinition, SlotAssignment } from '../models/types';
import {
  getInsubordinationOverrideHint,
  isInsubordinationOverridden,
} from '../systems/SatisfactionService';
import { g, pronouns } from '../systems/social/PronounHelper';

export interface TeamValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  overriddenInsubordinationIds: string[];
}

export function isAgentSelectable(agent: AgentState): boolean {
  return agent.availabilityStatus === 'available' && agent.injuryLevel < 2;
}

export function getAgentUnavailableReason(agent: AgentState): string | null {
  if (agent.injuryLevel >= 2 || agent.availabilityStatus === 'downed') {
    return `${g(agent, 'Incapacitado', 'Incapacitada', { situation: 'combat' })} — aguarde o próximo turno ou construa a Ala Médica Nv.3.`;
  }
  switch (agent.availabilityStatus) {
    case 'traveling':
      return 'Em deslocamento para outra ocorrência.';
    case 'working':
      return 'Atuando em campo neste momento.';
    case 'resting':
      return 'Em descanso pós-missão.';
    case 'wandering':
      return 'Foi "passear" pelo mapa por conta própria — indisponível temporariamente!';
    case 'assigned':
      return `${g(agent, 'Reservado', 'Reservada')} em outro despacho.`;
    case 'available':
      return null;
  }
}

export function validateTeamAssignments(
  call: CallDefinition,
  assignments: SlotAssignment[],
  agentMap: Map<string, AgentState>,
): TeamValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const overriddenInsubordinationIds: string[] = [];

  if (assignments.length === 0) {
    errors.push('Selecione pelo menos um agente para o despacho.');
    return { valid: false, errors, warnings, overriddenInsubordinationIds };
  }

  if (assignments.length > call.maxSlots) {
    errors.push(`Esta ocorrência permite no máximo ${call.maxSlots} agente(s).`);
  }

  const seenAgents = new Set<string>();
  const seenSlots = new Set<number>();

  for (const entry of assignments) {
    if (entry.slot < 0 || entry.slot >= call.maxSlots) {
      errors.push(`Slot inválido (${entry.slot + 1}) para esta ocorrência.`);
    }
    if (seenSlots.has(entry.slot)) {
      errors.push(`Mais de um agente atribuído ao Slot ${entry.slot + 1}.`);
    }
    seenSlots.add(entry.slot);

    if (seenAgents.has(entry.agentId)) {
      errors.push('O mesmo agente não pode ocupar dois slots simultaneamente.');
    }
    seenAgents.add(entry.agentId);

    const agent = agentMap.get(entry.agentId);
    if (!agent) {
      errors.push(`Agente não encontrado (${entry.agentId}).`);
      continue;
    }

    if (!isAgentSelectable(agent)) {
      const reason = getAgentUnavailableReason(agent) ?? 'Indisponível';
      errors.push(`${agent.codename}: ${reason}`);
      continue;
    }

    // Checar recusa por baixa satisfação / insubordinação (Vector espião aceita ir para sabotar/infiltrar)
    if (agent.refusedCallIds.includes(call.id) && !(agent.startsAsSpy && !agent.spyRedeemed)) {
      const override = isInsubordinationOverridden(agent, assignments, agentMap);
      if (override.overridden) {
        overriddenInsubordinationIds.push(agent.id);
        if (override.reason) warnings.push(override.reason);
      } else {
        const hint = getInsubordinationOverrideHint(Array.from(agentMap.values()), agent.id);
        errors.push(
          `${agent.codename} RECUSOU esta ocorrência (Satisfação ${agent.satisfaction}% — ${hint}) para convencê-${pronouns(agent, { situation: 'tense' }).lo}.`,
        );
      }
    }

    if (agent.injuryLevel === 1) {
      warnings.push(
        `Enviar ${agent.codename} ${g(agent, 'ferido', 'ferida', { situation: 'combat' })} reduz sua Satisfação em -10 e arrisca incapacitação.`,
      );
    }

    // Reaver em Forma Bestial/Monstruosa só aceita ser enviado SOZINHO!
    if (agent.id === 'agent_reaver' && agent.reaverForm === 'beast' && assignments.length > 1) {
      errors.push(
        '🐺 Reaver está em Forma Bestial (Monstruosa) e só aceita ser enviado SOZINHO nesta missão! (Muda de forma automaticamente após a próxima missão.)',
      );
    }

    // E.R.V.A.S. (Ernesto Raimundo Venceslau Armando da Silva) tem pavor de mulheres e recusa atuar junto com elas!
    if (agent.refusesWomen) {
      const femaleTeammates = assignments
        .map((a) => agentMap.get(a.agentId))
        .filter((m): m is AgentState => Boolean(m && m.id !== agent.id && m.gender === 'female'));
      if (femaleTeammates.length > 0) {
        errors.push(
          `E.R.V.A.S.: "Ernesto Raimundo Venceslau Armando da Silva!" (🦜 Maya: "Ele tem pavor de mulher e se recusa a ir em missão com ${femaleTeammates.map((f) => f.codename).join(', ')}!")`,
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    overriddenInsubordinationIds,
  };
}
