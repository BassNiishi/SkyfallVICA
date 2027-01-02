export type StatKey = 'combat' | 'vigor' | 'agility' | 'charisma' | 'intellect';

export const ALL_STAT_KEYS: readonly StatKey[] = [
  'combat',
  'vigor',
  'agility',
  'charisma',
  'intellect',
] as const;

export const STAT_LABELS: Record<StatKey, string> = {
  combat: 'Combate',
  vigor: 'Vigor',
  agility: 'Agilidade',
  charisma: 'Carisma',
  intellect: 'Intelecto',
};

export const STAT_SHORT_LABELS: Record<StatKey, string> = {
  combat: 'CMB',
  vigor: 'VIG',
  agility: 'AGI',
  charisma: 'CAR',
  intellect: 'INT',
};

export type StatVector = Record<StatKey, number>;

export type AvailabilityStatus =
  | 'available'
  | 'assigned'
  | 'traveling'
  | 'working'
  | 'resting'
  | 'wandering'
  | 'downed';

export type InjuryLevel = 0 | 1 | 2;

export type LoyaltyTier = 'loyal' | 'stable' | 'discontent' | 'insubordinate';

export type CallCategory = 'disaster' | 'crime' | 'terrorism' | 'calamity';

export type RiskLevel = 'low' | 'normal' | 'high' | 'critical';

export type CallStatus =
  | 'open'
  | 'traveling'
  | 'working'
  | 'awaiting_complication'
  | 'resolved'
  | 'failed'
  | 'missed';

export type CampaignModeId = 'skyfall' | 'supernovas' | 'os_piores' | 'random' | 'custom';

export type HeroFaction = 'skyfall' | 'supernovas' | 'os_piores' | 'extra';

export type EmblemType =
  | 'soundwave'
  | 'shield-star'
  | 'shuriken'
  | 'scythe'
  | 'chevron'
  | 'density'
  | 'darkblade'
  | 'violin-flame'
  | 'diamond'
  | 'cyber'
  | 'gravity'
  | 'rings'
  | 'snowflake'
  | 'crosshair'
  | 'bolt'
  | 'brain'
  | 'latex'
  | 'trowel'
  | 'bat'
  | 'skull-dice'
  | 'claw'
  | 'crown'
  | 'thumb'
  | 'mic'
  | 'parrot'
  | 'eye'
  | 'mass'
  | 'vector'
  | 'atom'
  | 'flame'
  | 'blood'
  | 'singularity'
  | 'rupture'
  | 'wildcard'
  | 'spectra';

export interface PortraitPlaceholder {
  initials: string;
  code: string;
  accentColor: string;
  secondaryColor: string;
  emblem: EmblemType;
  roleLabel: string;
}

export type AbilityEffectType =
  | 'travel_reduction_pct'
  | 'work_reduction_pct'
  | 'rest_reduction_pct'
  | 'stat_bonus'
  | 'team_stat_bonus'
  | 'success_chance_flat'
  | 'injury_immunity_first'
  | 'affinity_mimic'
  | 'tactical_gap_fill'
  | 'low_coverage_chaos'
  | 'drunk_vampire'
  | 'crowd_penalty'
  | 'spy_saboteur'
  | 'wildcard_signature'
  | 'wildcard_domino'
  | 'wildcard_perfect_copy'
  | 'wildcard_all_for_one'
  | 'enemy_stat_debuff'
  | 'boss_field_control'
  | 'team_failure_sacrifice'
  | 'sonic_flank_construct'
  | 'shift_start_team_shield'
  | 'never_incapacitated'
  | 'high_risk_stat_with_rest_penalty'
  | 'portal_solo_min_travel_and_reinforce'
  | 'solo_risk_bonus_ignore_cap';

export interface AbilityCondition {
  slotIndex?: number;
  minSlotIndex?: number;
  minTeamSize?: number;
  callCategories?: CallCategory[];
  callTags?: string[];
  riskLevels?: RiskLevel[];
}

export interface AbilityDefinition {
  id: string;
  name: string;
  description: string;
  /** Nível mínimo do herói para desbloquear (Nv.0 sem skill; Nv.1 passiva; Nv.3 1ª skill; Nv.5 2ª skill; Nv.10 suprema) */
  unlockLevel: number;
  effectType: AbilityEffectType;
  condition?: AbilityCondition;
  value?: number;
  statBonuses?: Partial<StatVector>;
  /** Tag usada quando Nick copia o estilo desse herói em Nível 2+ de afinidade */
  mimicStyleTag?: 'sonic_speed' | 'anti_super' | 'death_ward' | 'tactical_command' | 'ice_web' | 'predator';
}

export interface PortraitFocus {
  /** Posição horizontal (%) do centro do rosto na imagem original (0–100) */
  x: number;
  /** Posição vertical (%) do centro do rosto na imagem original (0–100) */
  y: number;
  /** Zoom aplicado no retrato quadrado para dar ênfase ao rosto (padrão 1.8) */
  zoom?: number;
}

export interface AgentDefinition {
  id: string;
  name: string;
  codename: string;
  title: string;
  faction: HeroFaction;
  description: string;
  portraitPlaceholder: PortraitPlaceholder;
  portraitPath?: string;
  portraitFocus?: PortraitFocus;
  /** Atributos iniciais no Nível 0 (Zumbi Específico e Reaver podem ter atributos em 0) */
  baseStats: StatVector;
  /** Categorias de ocorrência pelas quais este herói costuma se voluntariar quando Leal */
  preferredCategories: CallCategory[];
  abilities: AbilityDefinition[];
  /** Mapa inicial de afinidade opcional (aplicado apenas para colegas presentes no elenco) */
  initialAffinity?: Record<string, number>;
  /** Custo em Verba VICA para recrutar na Base */
  recruitCost: number;
  /** Gênero do personagem (usado em interações sociais e na fobia do E.R.V.A.S.) */
  gender?: 'male' | 'female' | 'other';
  /** Nível inicial ao entrar na equipe (ex.: Vector entra já no Nível 6!) */
  startingLevel?: number;
  /** Satisfação/Lealdade inicial específica (sobrescreve padrão da facção) */
  initialSatisfaction?: number;
  /** E.R.V.A.S.: recusa ir em missão ou conversar com mulheres e só repete o próprio nome */
  refusesWomen?: boolean;
  /** Zumbi Específico: recebe +1 em atributo aleatório automaticamente ao subir de nível */
  randomStatOnLevelUp?: boolean;
  /** Vladimpala: começa bêbado e precisa consumir sangue entre turnos para ficar sóbrio */
  startsDrunk?: boolean;
  /** ID do Boss que precisa ser derrotado antes deste herói ficar recrutável (ex.: Reaver sempre; Yuriko na Skyfall) */
  unlockAfterBossId?: string;
  /** Se definido, a trava de boss para recrutamento só se aplica a essa campanha */
  bossLockOnlyInMode?: CampaignModeId;
  /** Heróis-boss recrutáveis (ex.: Yatagarasu +1, Reaver +2) escalam sua Soma (OVR) acima da média da equipe */
  scaleOvrBonusOverTeam?: number;
  /** Vector: entra como espião da Chinorússia (1% moral, sabota/foge até salvar irmã no 6º turno na equipe!) */
  startsAsSpy?: boolean;
  /** Turno mínimo concluído para liberar contratação na campanha exclusiva */
  unlockAfterShift?: number;
}

export type HeroRarity = 'common' | 'uncommon' | 'rare' | 'epic';

export interface AgentState extends AgentDefinition {
  stats: StatVector;
  availabilityStatus: AvailabilityStatus;
  injuryLevel: InjuryLevel;
  restEndsAtMs: number | null;
  activeDispatchId: string | null;
  experience: number;
  /** Progressão procedural: heróis começam no Nível 0 (sem skills) */
  level: number;
  unspentStatPoints: number;
  /** Afinidade individual espelhada para compatibilidade (usada no mimetismo do Touchdown) */
  affinity: Record<string, number>;
  /** Controla imunidade ao primeiro ferimento por turno */
  firstInjuryImmunityUsed: boolean;
  /** Satisfação / Lealdade (0 a 100) */
  satisfaction: number;
  /** Quantidade de missões consecutivas sem descanso completo de turno (fadiga) */
  consecutiveMissions: number;
  /** ID da ocorrência para a qual o herói se auto-ofereceu (quando Leal) */
  volunteeredCallId: string | null;
  /** IDs de ocorrências que este herói recusou (quando Descontente/Insubordinado) */
  refusedCallIds: string[];
  /** Estado de sobriedade temporária (Vladimpala) para o próximo dia */
  isSoberForShift?: boolean;
  /** Passeio pelo mapa durante o turno (insubordinação/insatisfação/espião) */
  wanderEndsAtMs?: number | null;
  wanderPos?: { x: number; y: number } | null;
  wanderReason?: string | null;
  /** Vector: turnos completos na equipe como espião e status de redenção após salvar a irmã */
  spyShiftsInTeam?: number;
  spyRedeemed?: boolean;
  /** Wildcard (Nathan Rossi): assinatura de atributos armazenada no cinto até a próxima missão */
  wildcardCopiedFromId?: string | null;
  wildcardCopiedFromCodename?: string | null;
  wildcardCopiedStats?: StatVector | null;
  /** Wildcard Nv.5 (Cópia Perfeita): alvo selecionado manualmente (escalação ou reserva; null = automático) */
  wildcardPerfectCopyTargetId?: string | null;
  /** Playlist Nv.10 (Despacho): escudo sonoro individual de 1 min no início do turno */
  eddieShiftShieldExpiresAtMs?: number | null;
  eddieShiftShieldUsed?: boolean;
  /** Reaver: alterna entre forma Contida ('human') e Bestial ('beast' — apenas solo!) entre missões */
  reaverForm?: 'human' | 'beast';
  /** Shinigami Girl Nv.05 (Travessia Fúnebre): reforço por portal usado neste turno (máx. 1x/turno) */
  sofiaPortalReinforceUsed?: boolean;
}

export interface ShiftChatterEntry {
  id: string;
  shiftNumber?: number;
  timestampMs: number;
  agentId: string;
  codename: string;
  accentColor: string;
  text: string;
  kind:
    | 'banter'
    | 'wander'
    | 'flirt'
    | 'spy'
    | 'dispatch'
    | 'story'
    | 'conflict'
    | 'boss'
    | 'social'
    | 'operator_radio'
    | 'romance';
}

export interface BossBattleHistoryEntry {
  id: string;
  shiftNumber: number;
  bossId: string;
  bossName: string;
  bossCodename: string;
  locationName: string;
  victory: boolean;
  participants: string[];
  lines: Array<{
    step: number;
    actorName: string;
    side: 'hero' | 'boss' | 'system';
    kind: string;
    message: string;
  }>;
}

// =========================================================================
// SISTEMA DE INTELIGÊNCIA SOCIAL, MEMÓRIA E NARRATIVA DINÂMICA
// =========================================================================
export type RomanceStage = 'none' | 'spark' | 'dating';

/** Estágios graduais de evolução afetiva/romântica (não obrigatórios nem lineares) */
export type RomanceLifecyclePhase =
  | 'unknown'
  | 'curious'
  | 'approaching'
  | 'close_bond'
  | 'romantic_interest'
  | 'flirting'
  | 'date_invited'
  | 'dating_casual'
  | 'committed'
  | 'strained';

/** Classificação dinâmica de rivalidade */
export type RivalryKind = 'none' | 'healthy' | 'competitive' | 'hostile';

/** 12 Intenções Comunicativas decididas ANTES de gerar qualquer fala */
export type CommunicativeIntent =
  | 'provoke'
  | 'joke'
  | 'console'
  | 'show_interest'
  | 'deflect'
  | 'disagree'
  | 'seek_attention'
  | 'share_experience'
  | 'show_insecurity'
  | 'everyday_smalltalk'
  | 'idle_remark'
  | 'silent_observe';

export type VerbosityStyle = 'laconic' | 'concise' | 'expressive' | 'rambling';
export type HumorStyle =
  | 'none'
  | 'dry_sarcasm'
  | 'playful'
  | 'self_deprecating'
  | 'meta_4th_wall'
  | 'chaotic'
  | 'inappropriate';
export type AffectionStyle =
  | 'direct_warm'
  | 'teasing'
  | 'protective_quiet'
  | 'awkward_shy'
  | 'tsundere_denial'
  | 'action_over_words';
export type IrritationStyle =
  | 'cold_cut'
  | 'explosive'
  | 'passive_silence'
  | 'sarcastic_jab'
  | 'defensive_rant'
  | 'avoid_change_subject';
export type DisagreementStyle =
  | 'blunt_logic'
  | 'defiant'
  | 'diplomatic_reframe'
  | 'dismissive_joke'
  | 'silent_withdrawal';

/** DNA Comunicativo executável de cada personagem (lido diretamente pelo motor de diálogos) */
export interface HeroCommunicationDNA {
  verbosity: VerbosityStyle;
  humorStyle: HumorStyle;
  affectionStyle: AffectionStyle;
  irritationStyle: IrritationStyle;
  disagreementStyle: DisagreementStyle;
  /** 0..100: disposição para iniciar conversas espontâneas vs ficar observando */
  initiationDrive: number;
  /** 0..100: receio de rejeição ao tomar iniciativa romântica */
  rejectionFear: number;
  /** Interesses e hábitos cotidianos reais (evita que toda conversa seja sobre missões!) */
  everydayInterests: readonly string[];
  /** Aberturas/expressões típicas do vocabulário do herói */
  speechOpeners: readonly string[];
  /** Apelidos carinhosos/íntimos que o herói só usa em alta intimidade ou romance */
  petNames: readonly string[];
}

/** Relação DIRECIONAL (A → B ≠ B → A) com 10 dimensões independentes (0..100) */
export interface DirectedHeroRelation {
  friendship: number; // 0..100
  trust: number; // 0..100
  respect: number; // 0..100
  synergy: number; // 0..100
  intimacy: number; // 0..100
  admiration: number; // 0..100
  attraction: number; // 0..100
  rivalry: number; // 0..100
  resentment: number; // 0..100
  jealousy: number; // 0..100
  romancePhase?: RomanceLifecyclePhase;
  rivalryKind?: RivalryKind;
  lastInteractedShift?: number;
  rejectedOnceShift?: number;
}

/** Subtexto emocional derivado das memórias (influencia tom/intenção SEM recitar o log) */
export interface BehavioralSubtext {
  undercurrent:
    | 'resentful_quiet'
    | 'wounded_pride'
    | 'protective_guilt'
    | 'unspoken_jealousy'
    | 'lingering_grief'
    | 'quiet_gratitude'
    | 'restless_boredom'
    | 'guarded_distrust'
    | 'relaxed_ease';
  intensity: number; // 0..100
  avoidedHeroIds: string[];
  implicitNote?: string;
}

/** Registro individual anti-repetição por herói */
export interface HeroUtteranceRecord {
  intent: CommunicativeIntent;
  structureFamily: string;
  topicDomain: string;
  lexicalKey: string;
  shiftNumber: number;
}

export type ConversationClimate =
  | 'relaxed'
  | 'playful'
  | 'warm'
  | 'awkward'
  | 'tense'
  | 'guarded'
  | 'chaotic';

export type ConversationTopicDomain =
  | 'everyday'
  | 'teasing'
  | 'personal'
  | 'relationship'
  | 'base_life'
  | 'rivalry'
  | 'mission_echo';

export interface ConversationTurn {
  speakerId: string;
  speakerName: string;
  accentColor: string;
  intent: CommunicativeIntent;
  text: string;
  addressedToId?: string;
  expectsReply: boolean;
  isSilence?: boolean;
}

/** Estado persistente durante cada cena social ou sequência no rádio */
export interface ConversationState {
  id: string;
  participants: string[];
  currentTopic: string;
  topicDomain: ConversationTopicDomain;
  emotionalClimate: ConversationClimate;
  turns: ConversationTurn[];
  participantIntents: Record<string, CommunicativeIntent>;
  engagement: Record<string, 'engaged' | 'observing' | 'disinterested' | 'avoiding'>;
  sharedReferences: string[];
  pendingTopics: string[];
  topicShifts: number;
  lastUpdatedClockMs?: number;
}

export type VolunteerMotivation =
  | 'wants_to_accompany'
  | 'wants_to_protect'
  | 'high_synergy_partner'
  | 'rival_challenge'
  | 'prove_worth'
  | 'romantic_partner';

export interface AutonomousVolunteerProposal {
  missionId: string;
  heroId: string;
  targetHeroId: string;
  selectionType: 'autonomous_volunteer';
  volunteerReason: VolunteerMotivation;
  locked: boolean;
  initiatedBy: string;
  quote: string;
  canAutoCommit: boolean;
  blockedReason?: string;
}

export type RelationshipPresetKind =
  | 'neutral'
  | 'rivalry'
  | 'best_friends'
  | 'spark'
  | 'dating';

export interface HeroPairRelation {
  friendship: number; // 0..100
  trust: number; // 0..100
  respect: number; // 0..100
  rivalry: number; // 0..100
  resentment: number; // 0..100
  admiration: number; // 0..100
  attraction: number; // 0..100
  /** Estágio romântico atual do par ('none' | 'spark' | 'dating') */
  romanceStage?: RomanceStage;
  /** Se verdadeiro, este par possui exclusividade romântica canônica */
  romanceExclusive?: boolean;
  /** Turno em que o casal entrou oficialmente em relacionamento */
  romanceStartedShift?: number;
  /** Override manual via seletor de teste (código CUPID) */
  manualRomanceOverride?: boolean;
}

export interface OperatorRelation {
  leadershipTrust: number; // 0..100
  professionalRespect: number; // 0..100
  loyalty: number; // 0..100
  gratitude: number; // 0..100
  frustration: number; // 0..100
  closeness: number; // 0..100
}

export interface TeamPerception {
  belonging: number; // 0..100
  integration: number; // 0..100
  perceivedMorale: number; // 0..100
  isolation: number; // 0..100
}

export interface VillainRelation {
  encounters: number;
  heroWins: number;
  villainWins: number;
  rivalry: number; // 0..100
  respect: number; // 0..100
  resentment: number; // 0..100
  trauma: number; // 0..100
  wantsRematch: boolean;
  lastShiftEncountered: number;
}

export interface HeroEmotionalState {
  mood: string;
  stress: number; // 0..100
  fatigue: number; // 0..100
  frustration: number; // 0..100
  guilt: number; // 0..100
  motivation: number; // 0..100
  professionalSatisfaction: number; // 0..100
  senseOfUsefulness: number; // 0..100
  recognition: number; // 0..100
  benchedStreak: number;
  selectedStreak: number;
}

export type MemoryCategory = 'personal' | 'relational' | 'collective' | 'historical';
export type MemorySource = 'witnessed' | 'operator_told' | 'teammate_told' | 'rumor';
export type MemoryImportance = 'everyday' | 'significant' | 'landmark';

export interface NarrativeMemory {
  id: string;
  category: MemoryCategory;
  type: string;
  summary: string;
  shiftNumber: number;
  participants: string[];
  knownByIds: string[];
  source: MemorySource;
  importance: MemoryImportance;
  emotionalImpact: number; // -30..+30
  affectedRelations?: string[];
}

export interface SocialSceneOption {
  id: string;
  label: string;
  intent: 'empathize' | 'mediate' | 'take_responsibility' | 'push_cooperation' | 'side_a' | 'side_b' | 'ignore' | 'praise' | 'firm';
  description?: string;
}

export interface SocialSceneLine {
  speakerId: string;
  speakerName: string;
  accentColor?: string;
  text: string;
  isInternalThought?: boolean;
}

export interface SocialScene {
  id: string;
  shiftNumber: number;
  kind: 'direct_operator' | 'observed_conflict' | 'observed_bonding' | 'villain_aftermath' | 'benched_reaction';
  title: string;
  contextTag: string;
  participantIds: string[];
  lines: SocialSceneLine[];
  options: SocialSceneOption[];
  resolved: boolean;
  chosenOptionId?: string;
  resolutionLines?: SocialSceneLine[];
  outcomeSummary?: string;
  /** Estado persistente da conversa (assunto, clima, intenções, engajamento, mudanças de assunto) */
  conversationState?: ConversationState;
  /** Categoria narrativa da cena (permite cenas autônomas sem exigir alteração de afinidade) */
  sceneCategory?:
    | 'everyday'
    | 'friendship'
    | 'romance_initiative'
    | 'date'
    | 'rivalry'
    | 'conflict'
    | 'story'
    | 'benched';
  /** Se verdadeiro, observar a cena não precisa gerar alteração artificial de afinidade */
  noRelationshipImpact?: boolean;
  /** Metadados opcionais para iniciativas românticas/encontros autônomos */
  romanticMeta?: {
    initiatorId: string;
    recipientId: string;
    kind: 'confession' | 'date_invite' | 'date_event' | 'relationship_tension';
  };
}

export interface SocialIntelligenceState {
  /** Relacionamento multidimensional por chave "heroA::heroB" */
  heroPairs: Record<string, HeroPairRelation>;
  /** Relações DIRECIONAIS (A -> B ≠ B -> A) com 10 dimensões independentes (chave "fromId->toId") */
  directedRelations?: Record<string, DirectedHeroRelation>;
  /** Relação de cada herói com o Operador (chave heroId) */
  operatorRelations: Record<string, OperatorRelation>;
  /** Percepção coletiva da equipe por herói */
  teamPerceptions: Record<string, TeamPerception>;
  /** Relação e memória individual entre herói e vilão (chave "heroId::bossId") */
  villainRelations: Record<string, VillainRelation>;
  /** Estado emocional e satisfação profissional por herói */
  emotions: Record<string, HeroEmotionalState>;
  /** Memórias narrativas persistentes (pessoal, relacional, coletiva, histórica) */
  memories: NarrativeMemory[];
  /** Cenas sociais geradas no Break atual (controladas pelo Narrative Director) */
  breakScenes: SocialScene[];
  /** IDs de tópicos recentes para evitar repetição artificial */
  recentTopicKeys: string[];
  /** Histórico anti-repetição de falas/intenções/estruturas por herói */
  utteranceHistoryByHero?: Record<string, HeroUtteranceRecord[]>;
  /** Estado persistente da conversa ativa no Rádio de Campo durante o turno */
  activeRadioConversation?: ConversationState | null;
  /** Código secreto NOBOUNDS: remove todos os limitadores de relacionamento romântico */
  noRomanceBounds?: boolean;
  /** Código secreto CUPID: libera o botão Seletor & Testador de Relacionamentos na UI */
  relationshipEditorUnlocked?: boolean;
}

export type FacilityId =
  | 'training_center'
  | 'offline_dojo'
  | 'stat_lab'
  | 'social_hub'
  | 'intel_scouting'
  | 'lounge'
  | 'rest_quarters'
  | 'medbay'
  | 'finance_office'
  | 'hangar'
  | 'comms_tower'
  | 'roster_expansion';

export interface FacilityLevelSpec {
  level: 1 | 2 | 3 | 4 | 5;
  cost: number;
  summary: string;
  /** Turno do Boss que precisa ser enfrentado na Aeronave Skyfall para liberar este nível (ex.: 6, 9, 12, 15) */
  requiredBossShift?: number;
}

export interface FacilityDefinition {
  id: FacilityId;
  name: string;
  icon: string;
  categoryLabel: string;
  description: string;
  /** Turno mínimo concluído para liberar a construção (ex.: Expansão de Efetivo após Turno 6) */
  minShiftToUnlock?: number;
  levels: readonly FacilityLevelSpec[];
}

export type FacilityLevels = Record<FacilityId, 0 | 1 | 2 | 3 | 4 | 5>;

export interface AffinityTier {
  level: 0 | 1 | 2 | 3;
  name: string;
  minPoints: number;
  copyRatio: number;
  copiesTwoStats: boolean;
  copiesStylePassive: boolean;
  bonusSuccessChance: number;
}

export type SynergyBonusMode = 'chance' | 'stats';

export interface SynergyEffect {
  /** Regra estrita: toda sinergia concede OU taxa de acerto ('chance') OU atributos ('stats') — nunca ambos */
  bonusMode?: SynergyBonusMode;
  /** Atributo(s) escalados quando bonusMode === 'stats' (Nv.1 +1, Nv.2 +2, Nv.3 +3 MÁXIMO) */
  primaryStat?: StatKey;
  secondaryStat?: StatKey;
  successChanceFlat?: number;
  statBonuses?: Partial<StatVector>;
  travelReductionPct?: number;
  workReductionPct?: number;
  restReductionPct?: number;
}

export interface SynergyDefinition {
  id: string;
  name: string;
  description: string;
  requiredAgentIds: string[];
  /** Afinidade mínima entre a dupla para ativar (opcional; 0 = sempre ativa se juntos) */
  minPairAffinity?: number;
  condition?: AbilityCondition;
  effect: SynergyEffect;
}

export interface ProbabilityModelConfig {
  type: 'weighted_coverage';
  minimum: number;
  maximum: number;
  gamma: number;
}

export interface ComplicationOption {
  id: string;
  label: string;
  description: string;
  requiredStat?: StatKey;
  threshold?: number;
  bypassAgentId?: string;
  bypassTag?: string;
  onPassChanceDelta: number;
  onFailChanceDelta: number;
  passSummary: string;
  failSummary: string;
}

export interface ComplicationDefinition {
  id: string;
  title: string;
  description: string;
  /** Fração do tempo de execução (0 a 1) em que a complicação dispara */
  triggerAtProgress: number;
  options: ComplicationOption[];
}

export interface CallFollowUpSpec {
  callId: string;
  timing: 'same_shift' | 'next_shift';
  delaySec?: number;
  partLabel: string;
  narrativeNote: string;
}

export interface CallRewards {
  credits: number;
  xp: number;
  reputation: number;
}

export interface CallSector {
  name: string;
  x: number;
  y: number;
}

export type TrivialMissionFamily =
  | 'rescue_assistance'
  | 'superpower_everyday'
  | 'public_safety'
  | 'local_mystery'
  | 'social_mediation'
  | 'comedic_absurd'
  | 'community_service'
  | 'escort_protection'
  | 'minor_containment'
  | 'bureaucratic_institutional'
  | 'mission_aftermath'
  | 'personal_reputational';

export type TrivialNarrativeIntent =
  | 'humor'
  | 'everyday'
  | 'light_action'
  | 'rescue'
  | 'investigation'
  | 'social_dilemma'
  | 'interpersonal_conflict'
  | 'accidental_disaster'
  | 'community_service'
  | 'small_mystery'
  | 'absurd_situation'
  | 'protection'
  | 'mediation'
  | 'containment'
  | 'technical_help'
  | 'mission_consequence';

export type TrivialMissionCause =
  | 'accident'
  | 'human_error'
  | 'technical_failure'
  | 'negligence'
  | 'misunderstanding'
  | 'unusual_phenomenon'
  | 'criminal_action'
  | 'social_conflict'
  | 'urgent_need'
  | 'prior_consequence'
  | 'help_request'
  | 'coincidence';

export type TrivialMissionObjective =
  | 'rescue'
  | 'locate'
  | 'protect'
  | 'investigate'
  | 'negotiate'
  | 'contain'
  | 'recover'
  | 'transport'
  | 'evacuate'
  | 'repair'
  | 'guide'
  | 'prevent'
  | 'mediate'
  | 'verify'
  | 'assist';

export type TrivialMissionObstacle =
  | 'limited_time'
  | 'incomplete_info'
  | 'hazardous_environment'
  | 'panicking_civilians'
  | 'faulty_equipment'
  | 'conflicting_interests'
  | 'restricted_access'
  | 'weather'
  | 'uncooperative_witness'
  | 'discretion_needed'
  | 'limited_resources'
  | 'simultaneous_priorities'
  | 'unforeseen_consequence';

export type TrivialMissionTone =
  | 'light'
  | 'funny'
  | 'tense'
  | 'emotional'
  | 'strange'
  | 'heroic'
  | 'investigative'
  | 'everyday'
  | 'bureaucratic'
  | 'bittersweet'
  | 'competitive'
  | 'inspiring';

export type TrivialResolutionStructure =
  | 'controlled_force'
  | 'speed'
  | 'investigation'
  | 'negotiation'
  | 'coordination'
  | 'technical_rescue'
  | 'creative_powers'
  | 'discretion'
  | 'teamwork'
  | 'mediation'
  | 'planning';

export type TrivialAntagonismType =
  | 'none'
  | 'environment'
  | 'malfunction'
  | 'social_friction'
  | 'opportunist'
  | 'creature_or_anomaly';

export interface TrivialMissionMetadata {
  coreId: string;
  family: TrivialMissionFamily;
  intent: TrivialNarrativeIntent;
  cause: TrivialMissionCause;
  objective: TrivialMissionObjective;
  obstacle: TrivialMissionObstacle;
  tones: TrivialMissionTone[];
  resolutionStructure: TrivialResolutionStructure;
  antagonismType: TrivialAntagonismType;
  requiresCombat: boolean;
  involvesVillain: boolean;
  featuredHeroId?: string;
  sourceReportId?: string;
  semanticSignature: string;
  secondaryObjectives: string[];
  failureConsequences: string[];
  narrativeHooks: string[];
}

export interface MissionDiversityRecord {
  missionId: string;
  coreId: string;
  title: string;
  family: TrivialMissionFamily;
  intent: TrivialNarrativeIntent;
  cause: TrivialMissionCause;
  objective: TrivialMissionObjective;
  locationType: string;
  obstacle: TrivialMissionObstacle;
  antagonismType: TrivialAntagonismType;
  tones: TrivialMissionTone[];
  resolutionStructure: TrivialResolutionStructure;
  requiresCombat: boolean;
  involvesVillain: boolean;
  featuredHeroId?: string;
  semanticSignature: string;
  shiftNumber: number;
}

export interface MissionDiversityMemory {
  recentHistory: MissionDiversityRecord[];
  repertoireCounts: {
    families: Record<string, number>;
    causes: Record<string, number>;
    objectives: Record<string, number>;
    obstacles: Record<string, number>;
    tones: Record<string, number>;
    resolutionStructures: Record<string, number>;
    antagonisms: Record<string, number>;
    featuredHeroIds: Record<string, number>;
    coreIds: Record<string, number>;
  };
  totalGenerated: number;
}

export interface CallDefinition {
  id: string;
  code: string;
  title: string;
  description: string;
  category: CallCategory;
  tags: string[];
  sector: CallSector;
  requirements: StatVector;
  weights?: Partial<StatVector>;
  maxSlots: number;
  deadlineSec: number;
  travelSec: number;
  workSec: number;
  risk: RiskLevel;
  probabilityModel?: Partial<ProbabilityModelConfig>;
  rewards: CallRewards;
  complication?: ComplicationDefinition;
  /** Campanha principal onde esta missão é scriptada ('any' = pool compartilhada) */
  campaignFocus?: CampaignModeId | 'any';
  /** Faixa de dificuldade (1 = início T1-T3, 2 = T4-T6, 3 = T7-T11, 4 = T12-T18) */
  difficultyTier?: 1 | 2 | 3 | 4;
  /** Dia em que esta missão entra na campanha scriptada */
  dayNumber?: number;
  /** Se true, pertence ao turno especial Spider Crisis (Ravenswood) */
  isSpiderCrisis?: boolean;
  /** Se true, pertence à missão especial de redenção do Vector (salvar sua irmã no 6º turno) */
  isVectorRescueMission?: boolean;
  /** Se true, é a missão pré-Reaver na qual Eddie se oferece e sofre emboscada (Sofia reduz para ferido) */
  isPreReaverTrap?: boolean;
  /** Se true, foi gerada proceduralmente pelo Autogerador de Missões */
  isProcedural?: boolean;
  /** Metadados estruturais e de diversidade quando gerada pelo Motor de Missões Triviais */
  trivialMeta?: TrivialMissionMetadata;
  /** Se true, só entra quando disparada como Parte 2/3 ou evento especial */
  isFollowUpOnly?: boolean;
  /** Se true, missão exclusiva do arco do Submundo (Turnos 4–6 Supernovas) */
  isUnderworldCall?: boolean;
  /** Se true, concluir/acalmar esta ocorrência desbloqueia Ruptura para recrutamento */
  unlocksRuptura?: boolean;
  /** Rótulo visual de série (ex.: "Parte 1/3", "Parte 2/2") */
  partLabel?: string;
  /** Continuação disparada em caso de sucesso */
  followUpOnSuccess?: CallFollowUpSpec;
  /** Continuação disparada em caso de falha ou expiração */
  followUpOnFailure?: CallFollowUpSpec;
  /** ID do boss que esta missão dá foreshadowing */
  foreshadowBossId?: string;
  /** Pista narrativa revelada ao concluir a missão */
  foreshadowNote?: string;
  /** Em qual segundo do relógio de turno a ocorrência aparece */
  spawnAtSec: number;
  unlockAfterCallId?: string;
  isFinalProtocol?: boolean;
}

export interface CallInstance extends CallDefinition {
  status: CallStatus;
  spawnedAtMs: number;
  expiresAtMs: number;
  activeDispatchId: string | null;
  /** Nota contextual se esta ocorrência foi gerada como continuação de outra */
  followUpOriginNote?: string;
}

export interface ScheduledFollowUpCall {
  callId: string;
  triggerShift: number;
  sourceTitle: string;
  reason: 'success' | 'failure';
  partLabel: string;
  narrativeNote: string;
}

export interface CampaignBossSlot {
  bossId: string;
  order: number;
  unlockAtShift: number;
  prerequisiteBossId: string | null;
  /** Ciclo na Campanha Aleatória Infinita (1 = 1ª aparição; 2+ = repetições escaladas após enfrentar todos) */
  cycleNumber?: number;
}

export interface SlotAssignment {
  agentId: string;
  slot: number;
  /** 'manual' (padrão) ou 'autonomous_volunteer' (voluntário espontâneo comprometido) */
  selectionType?: 'manual' | 'autonomous_volunteer';
  volunteerReason?: VolunteerMotivation;
  /** Voluntário aceito fica comprometido e bloqueado para remoção pelo Operador */
  locked?: boolean;
  initiatedBy?: string;
  volunteerQuote?: string;
}

export interface ActiveModifierSummary {
  id: string;
  sourceAgentId: string;
  name: string;
  description: string;
}

export interface ActiveSynergySummary {
  id: string;
  name: string;
  description: string;
  bonusChance: number;
  statBonuses?: Partial<StatVector>;
  bonusMode?: SynergyBonusMode;
  synergyLevel?: 1 | 2 | 3;
  compatibilityLabel?: string;
  isAffinityCombo?: boolean;
}

export interface NickMimicBreakdown {
  targetAgentId: string;
  targetName: string;
  affinityPoints: number;
  tier: AffinityTier;
  copiedStats: Partial<StatVector>;
  copiedStyleLabel?: string;
  copiedChanceBonus: number;
  copiedTravelReductionPct: number;
  copiedInjuryImmunity: boolean;
}

export interface TeamEvaluation {
  valid: boolean;
  errors: string[];
  warnings: string[];
  assignments: SlotAssignment[];
  individualEffectiveStats: Record<string, StatVector>;
  aggregatedStats: StatVector;
  coverage: number;
  /** Verdadeiro somente quando TODOS os requisitos de atributo da missão foram preenchidos (>= req) */
  allRequirementsMet: boolean;
  baseChance: number;
  synergyBonusChance: number;
  abilityBonusChance: number;
  satisfactionBonusChance: number;
  facilityBonusChance: number;
  displayedChance: number;
  travelDurationMs: number;
  workDurationMs: number;
  totalDurationMs: number;
  restReductionByAgent: Record<string, number>;
  injuryImmuneAgentIds: string[];
  activeModifiers: ActiveModifierSummary[];
  activeSynergies: ActiveSynergySummary[];
  nickMimic: NickMimicBreakdown | null;
  fitsDeadline: boolean;
  volunteeringAgentIds: string[];
  overriddenInsubordinationIds: string[];
  /** Requisitos efetivos da missão após penalidades inimigas (ex.: Supressão Telecinética da Spectra) */
  effectiveRequirements?: StatVector;
  /** Multiplicador de descanso multiplicativo por agente (ex.: Sofia 0.75 * 1.30 = 0.975) */
  restMultiplierByAgent?: Record<string, number>;
}

export interface DispatchRecord {
  id: string;
  callId: string;
  assignments: SlotAssignment[];
  individualEffectiveStatsSnapshot: Record<string, StatVector>;
  teamStatsSnapshot: StatVector;
  coverageSnapshot: number;
  displayedChance: number;
  activeModifiers: ActiveModifierSummary[];
  activeSynergies: ActiveSynergySummary[];
  nickMimic: NickMimicBreakdown | null;
  restReductionByAgent: Record<string, number>;
  injuryImmuneAgentIds: string[];
  volunteeringAgentIds: string[];
  /** Agentes insubordinados/Vector que se forçaram na missão para atrapalhar */
  forcedIntruderIds?: string[];
  dispatchedAtMs: number;
  arrivesAtMs: number;
  completesAtMs: number;
  travelDurationMs: number;
  workDurationMs: number;
  complicationTriggered: boolean;
  complicationOutcome?: {
    optionId: string;
    optionLabel: string;
    passed: boolean;
    summary: string;
    chanceDelta: number;
  };
  resolved: boolean;
  xpGranted: boolean;
  outcome?: 'resolved' | 'failed' | 'missed';
}

export interface AgentReportEntry {
  agentId: string;
  codename: string;
  xpGained: number;
  leveledUp: boolean;
  newLevel: number;
  unlockedAbilities: string[];
  /** Atributos aumentados aleatoriamente (Zumbi Específico) */
  randomStatsGained?: StatKey[];
  injuryApplied: boolean;
  injuryPreventedByAbility: boolean;
  newInjuryLevel: InjuryLevel;
  restDurationSec: number;
  satisfactionDelta: number;
  newSatisfaction: number;
  newLoyaltyTier: LoyaltyTier;
}

export interface AffinityChangeEntry {
  fromAgentId: string;
  fromCodename?: string;
  toAgentId: string;
  toCodename: string;
  delta: number;
  newValue: number;
  previousTier: number;
  newTier: number;
}

export interface MissionReport {
  id: string;
  dispatchId: string | null;
  callId: string;
  callCode: string;
  callTitle: string;
  category: CallCategory;
  outcome: 'resolved' | 'failed' | 'missed';
  timestampMs: number;
  displayedChance: number;
  coverage: number;
  rewardsGranted: CallRewards;
  complicationSummary?: string;
  foreshadowNote?: string;
  followUpTriggeredNote?: string;
  activeSynergies: string[];
  agentEntries: AgentReportEntry[];
  affinityChanges: AffinityChangeEntry[];
}

export interface RngState {
  autoWinsRemaining: number;
}

export type DayPhase = 'shift' | 'intermission';

export interface CampaignState {
  schemaVersion: number;
  campaignId: string;
  campaignMode: CampaignModeId;
  campaignName: string;
  createdAtMs: number;
  clockMs: number;
  lastRealTimestampMs: number;
  isPaused: boolean;
  speedMultiplier: 1 | 2 | 4;
  /** Dia / Turno atual (Bosses a cada 3 turnos: 3, 6, 9, 12, 15, 18) */
  shiftNumber: number;
  /** 'shift' = durante o turno (só missões); 'intermission' = entre turnos */
  dayPhase: DayPhase;
  /** Quantidade total de ocorrências previstas neste turno */
  shiftTotalCalls: number;
  /** Ocorrências selecionadas para o turno atual (persiste para turnos aleatórios/dinâmicos) */
  currentShiftCallDefs: CallDefinition[];
  /** Heróis distintos já escalados neste turno (para o Limite de Heróis por Turno) */
  deployedHeroIdsThisShift: string[];
  /** Heróis escolhidos na tela de seleção para compor o elenco ativo do turno atual */
  activeShiftHeroIds: string[];
  /** Treinos de Ponto de Atributo disponíveis neste intervalo (Laboratório de Aprimoramento) */
  statLabTrainingsRemaining: number;
  /** Heróis que já receberam ponto de atributo do Laboratório neste intervalo */
  statLabTrainedHeroIds: string[];
  /** Heróis que deixaram a equipe por eventos de história (ex.: General após briga com Eddie) */
  departedHeroIds: string[];
  /** Evento narrativo: Ruptura foi acalmado com sucesso no HR e está liberado para recrutamento */
  rupturaUnlocked?: boolean;
  /** Evento narrativo: Trinity (mãe do Nick) morreu na luta contra Marshall Rossi */
  trinityDeceased: boolean;
  /** Histórico persistente completo de todas as falas de turno (o texto nunca some!) */
  shiftHistoryLog: ShiftChatterEntry[];
  /** Histórico persistente completo de todas as falas/logs de Boss Fights */
  battleLogHistory: BossBattleHistoryEntry[];
  /** Camada persistente de Inteligência Social, Memória e Relacionamentos */
  social: SocialIntelligenceState;
  /** Memória persistente de diversidade do Gerador de Missões Triviais */
  missionDiversityMemory?: MissionDiversityMemory;
  /** Continuações (Parte 2/3) agendadas para turnos subsequentes */
  scheduledNextShiftCalls: ScheduledFollowUpCall[];
  /** Ordem de Chefões desta campanha (única para Skyfall / Supernovas; aleatória inteligente para Livre/Aleatória/Piores) */
  campaignBossLineup: CampaignBossSlot[];
  /** Afinidade universal entre TODOS os pares de heróis (chave ordenada "idA::idB" -> 0..100) */
  pairAffinities: Record<string, number>;
  /** Conversas restantes com heróis neste momento entre turnos */
  intermissionChatsRemaining: number;
  /** IDs dos heróis com quem você já conversou neste intervalo */
  chattedHeroIdsThisIntermission: string[];
  isFinalAct: boolean;
  rngAssistanceEnabled: boolean;
  rngState: RngState;
  credits: number;
  reputation: number;
  dispatcherXp: number;
  dispatcherRank: number;
  facilities: FacilityLevels;
  recruitedHeroIds: string[];
  defeatedBossIds: string[];
  /** IDs base de missões já concluídas com sucesso */
  resolvedCallBaseIds: string[];
  /** IDs de bosses cujo aviso de desbloqueio já foi dispensado */
  announcedBossIds: string[];
  bossUnlockBannerDismissed: boolean;
  /** Cooldown de rematch de chefões em campanhas normais (bossId -> turno mínimo para tentar de novo) */
  bossRetryShiftByBossId: Record<string, number>;
  /** Game Over (apenas em derrota contra Chefão na Campanha Aleatória!) */
  isGameOver: boolean;
  gameOverReason?: string;
  /** Falas e interações ao vivo durante o turno */
  shiftChatter: ShiftChatterEntry[];
  /** Controle suave de cooldown de impacto mecânico do rádio ao vivo por herói */
  lastRadioEffectMsByHero?: Record<string, number>;
  agents: AgentState[];
  calls: CallInstance[];
  dispatches: DispatchRecord[];
  reports: MissionReport[];
  unreadReportIds: string[];
  spawnedCallIds: string[];
  briefingSeen: boolean;
  /** Se true, o jogador já concluiu/fechou o tutorial do Pós-Turno (Base VICA) */
  intermissionTutorialSeen?: boolean;
  statsSummary: {
    resolved: number;
    failed: number;
    missed: number;
  };
}

export interface TeamSuggestion {
  assignments: SlotAssignment[];
  evaluation: TeamEvaluation;
  score: number;
  reasons: string[];
}
