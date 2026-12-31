/**
 * Script de balanceamento e log de eventos da Etapa 1 (1.000 lutas por composição).
 * Uso: npm run sim:boss
 */
import { getBossById } from '../src/data/bosses';
import { getHeroById } from '../src/data/heroes';
import { runAutobattleSimulation } from '../src/game/autobattle/sim/AutobattleSimulator';
import type { AgentState } from '../src/game/models/types';
import { createAgentFromDefinition } from '../src/game/systems/CampaignEngine';

interface CompSpec {
  label: string;
  bossId: string;
  heroIds: string[];
  level: number;
  fights: number;
}

function buildSquad(heroIds: string[], level: number): AgentState[] {
  return heroIds.map((id) => {
    const def = getHeroById(id)!;
    const ag = createAgentFromDefinition(def, 0, false);
    const stats = { ...ag.stats };
    if (level > 0) {
      stats.combat += Math.floor(level * 0.45);
      stats.vigor += Math.floor(level * 0.4);
      stats.agility += Math.floor(level * 0.3);
      stats.intellect += Math.floor(level * 0.25);
    }
    return { ...ag, level, stats, satisfaction: 70 };
  });
}

const COMPOSITIONS: CompSpec[] = [
  {
    label: 'Skyfall Base (Nv.2) vs Voltage (Jake)',
    bossId: 'boss_jake',
    heroIds: ['agent_nick', 'agent_eddie', 'agent_sofia', 'agent_trevor', 'agent_cygni'],
    level: 2,
    fights: 250,
  },
  {
    label: 'Supernovas Base (Nv.2) vs Dr. Cataclisma',
    bossId: 'boss_cataclisma',
    heroIds: ['agent_tyler', 'agent_onfire', 'agent_antonella', 'agent_cyberpunk', 'agent_void'],
    level: 2,
    fights: 250,
  },
  {
    label: 'Supernovas + Rossi (Nv.4) vs Conde Vlad',
    bossId: 'boss_conde_vlad',
    heroIds: ['agent_antonella', 'agent_onfire', 'agent_wildcard', 'agent_spectra'],
    level: 4,
    fights: 250,
  },
  {
    label: 'Os Piores (Nv.3) vs Voltage (Jake)',
    bossId: 'boss_jake',
    heroIds: ['agent_latex', 'agent_pedro', 'agent_zumbi', 'agent_vladimpala', 'agent_headshot'],
    level: 3,
    fights: 250,
  },
];

let totalBattles = 0;
console.log('======================================================================');
console.log('  VICA AUTOBATTLE — SIMULADOR DE 1.000 LUTAS (ETAPA 1 — 20 TICKS/S)');
console.log('======================================================================\n');

for (const comp of COMPOSITIONS) {
  const boss = getBossById(comp.bossId)!;
  const squad = buildSquad(comp.heroIds, comp.level);
  let wins = 0;
  let totalDur = 0;
  let phase2Count = 0;
  let enrageCount = 0;
  const mvpCounts: Record<string, number> = {};

  for (let i = 0; i < comp.fights; i++) {
    const res = runAutobattleSimulation({
      heroes: squad,
      boss,
      seed: 10_000 + totalBattles,
    });
    totalBattles += 1;
    if (res.victory) wins += 1;
    totalDur += res.durationSec;
    if (res.phase2Triggered) phase2Count += 1;
    if (res.enrageTriggered) enrageCount += 1;
    if (res.mvpHeroId) {
      const name = res.heroPerformance.find((h) => h.heroId === res.mvpHeroId)?.codename ?? res.mvpHeroId;
      mvpCounts[name] = (mvpCounts[name] ?? 0) + 1;
    }
  }

  const winPct = ((wins / comp.fights) * 100).toFixed(1);
  const avgSec = (totalDur / comp.fights).toFixed(1);
  const topMvp = Object.entries(mvpCounts).sort((a, b) => b[1] - a[1])[0];
  console.log(`• ${comp.label} [${comp.fights} lutas]`);
  console.log(
    `  Taxa de Vitória: ${winPct}% (${wins}/${comp.fights}) | Duração média: ${avgSec}s | Fase 2: ${phase2Count} | Fúria 60s: ${enrageCount}`,
  );
  console.log(`  MVP mais frequente: ${topMvp ? `${topMvp[0]} (${topMvp[1]}x)` : '-'}\n`);
}

console.log(`Total executado: ${totalBattles} lutas determinísticas.\n`);

// Log de amostra dos eventos de 1 luta completa (Seed #2026)
const sampleBoss = getBossById('boss_jake')!;
const sampleSquad = buildSquad(['agent_nick', 'agent_eddie', 'agent_sofia', 'agent_trevor', 'agent_cygni'], 2);
const sample = runAutobattleSimulation({ heroes: sampleSquad, boss: sampleBoss, seed: 2026 });

console.log('----------------------------------------------------------------------');
console.log(`  LOG DE EVENTOS DE AMOSTRA — Seed #2026 | ${sample.arenaTheme.name}`);
console.log(`  Resultado: ${sample.victory ? 'VITÓRIA' : 'DERROTA'} em ${sample.durationSec}s (${sample.events.length} eventos)`);
console.log('----------------------------------------------------------------------');

const interesting = sample.events.filter((e) => e.type !== 'move').slice(0, 28);
for (const ev of interesting) {
  const t = `${ev.timeSec.toFixed(1).padStart(4, ' ')}s [t${String(ev.tick).padStart(3, '0')}]`;
  switch (ev.type) {
    case 'attack':
      console.log(`  ${t} ATTACK      ${ev.actorId} -> ${ev.targetId} (${ev.ranged ? 'ranged' : 'melee'})`);
      break;
    case 'skill':
      console.log(
        `  ${t} SKILL       ${ev.actorId} usou "${ev.skillName}"${ev.isTelegraph ? ` [AVISO AoE r=${ev.aoeRadius}px, ${ev.windupSec}s]` : ''}`,
      );
      break;
    case 'ultimate':
      console.log(`  ${t} ★ ULTIMATE  ${ev.actorCodename} -> "${ev.ultimateName}"`);
      break;
    case 'damage':
      console.log(
        `  ${t} DAMAGE      ${ev.sourceId} -> ${ev.targetId}: -${ev.amount}${ev.absorbedByShield ? ` (${ev.absorbedByShield} esc)` : ''}${ev.isCrit ? ' CRIT!' : ''} [HP ${ev.targetHp}/${ev.targetMaxHp}]`,
      );
      break;
    case 'heal':
      console.log(
        `  ${t} HEAL        ${ev.sourceId} -> ${ev.targetId}: +${ev.amount} [HP ${ev.targetHp}/${ev.targetMaxHp}]`,
      );
      break;
    case 'status':
      console.log(`  ${t} STATUS      ${ev.targetId}: ${ev.label}`);
      break;
    case 'phase_change':
      console.log(`  ${t} ⚡ PHASE ${ev.phase}   ${ev.label}`);
      break;
    case 'death':
      console.log(`  ${t} ☠ DEATH     ${ev.unitId} (por ${ev.killerId})`);
      break;
    case 'end':
      console.log(`  ${t} 🏁 END      ${ev.victory ? 'VITÓRIA' : 'DERROTA'} (${ev.reason}) | MVP: ${ev.mvpHeroId}`);
      break;
  }
}

console.log('\nDesempenho por Herói (Seed #2026):');
for (const p of sample.heroPerformance) {
  const tag = p.heroId === sample.mvpHeroId ? ' ★ MVP' : '';
  console.log(
    `  - ${p.codename.padEnd(16)} [${p.role.padEnd(7)}] | Dano: ${String(p.damageDealt).padStart(4)} | Cura: ${String(p.healingDone).padStart(3)} | Escudo: ${String(p.shieldGranted).padStart(3)} | HP final: ${p.finalHp}/${p.maxHp}${tag}`,
  );
}
