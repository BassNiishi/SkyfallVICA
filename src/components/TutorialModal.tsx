import { useEffect, useState } from 'react';
import type { IntermissionTab } from './IntermissionHub';

export type TutorialMode = 'shift' | 'intermission';

interface TutorialStep {
  badge: string;
  badgeClass: string;
  icon: string;
  title: string;
  lead: string;
  highlights: Array<{
    title: string;
    detail: string;
    accent: string;
  }>;
  proTip: string;
  intermissionTargetTab?: IntermissionTab;
  intermissionTargetLabel?: string;
}

const SHIFT_TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    badge: 'Passo 1 de 6 • O Básico',
    badgeClass: 'badge-cyan',
    icon: '📡',
    title: 'Seu Papel: Operador da Central VICA',
    lead: 'Nunca jogou Dispatch? Sem problema! Você não controla um herói andando na tela — você comanda a central inteira em tempo real, decidindo quem enviar para cada crise da cidade.',
    highlights: [
      {
        title: '1. Ocorrências surgem no Radar',
        detail:
          'Pinos aparecem no Mapa Tático e na lista abaixo dele. Cada ocorrência tem um cronômetro: se o tempo zerar antes da equipe concluir, a missão expira.',
        accent: 'var(--accent-cyan)',
      },
      {
        title: '2. Turno vs Base VICA',
        detail:
          'Durante o Turno você só gerencia ocorrências ao vivo. Quando todas terminam, você vai para o Pós-Turno (Base VICA) para evoluir heróis, construir instalações e enfrentar Chefões.',
        accent: 'var(--accent-emerald)',
      },
      {
        title: '3. Recompensas reais',
        detail:
          'Concluir missões rende XP para seus heróis subirem de nível, Verba ($) para investir na base e Reputação da agência.',
        accent: 'var(--accent-amber)',
      },
    ],
    proTip:
      'Relaxe: o relógio fica pausado enquanto este guia estiver aberto, e você pode apertar ⏸ Pausar a qualquer momento durante o turno para pensar com calma!',
  },
  {
    badge: 'Passo 2 de 6 • Deduzindo Missões',
    badgeClass: 'badge-violet',
    icon: '🔎',
    title: 'Leia a Sinopse — Os 5 Atributos',
    lead: 'Os números exatos e a % de chance ficam ocultos de propósito: ler a descrição da ocorrência revela que tipo de herói resolve aquele problema.',
    highlights: [
      {
        title: '⚔ Combate (CMB) & 🛡 Vigor (VIG)',
        detail:
          'Combate: criminosos, ameaças super-humanas e brigas diretas. Vigor: segurar estruturas, resistir a fogo/frio/desabamentos e proteger civis.',
        accent: 'var(--accent-rose)',
      },
      {
        title: '⚡ Agilidade (AGI) & 🧠 Intelecto (INT)',
        detail:
          'Agilidade: perseguições, resgates rápidos, altura e precisão. Intelecto: investigação, hacking, desarmar equipamentos e resolver mistérios.',
        accent: 'var(--accent-cyan)',
      },
      {
        title: '💬 Carisma (CAR)',
        detail:
          'Negociação, acalmar pessoas em pânico, mediar brigas sociais, conter multidões e evitar tragédias pelo diálogo (muitas missões não exigem combate!).',
        accent: 'var(--accent-amber)',
      },
    ],
    proTip:
      'Nem toda ocorrência é briga! Se o texto falar de vizinhos discutindo, pânico num elevador ou falha técnica, Carisma e Intelecto valem muito mais que Combate.',
  },
  {
    badge: 'Passo 3 de 6 • Despachando Equipes',
    badgeClass: 'badge-emerald',
    icon: '🎯',
    title: 'Como Escalar & Enviar Heróis',
    lead: 'Selecione uma ocorrência aberta no Mapa ou na lista. No painel de Despacho você vê quantas vagas (slots) aquela missão aceita e monta seu esquadrão.',
    highlights: [
      {
        title: 'Dois jeitos fáceis de escalar',
        detail:
          'Clique direto em um slot vazio da ocorrência para abrir a lista de heróis disponíveis — OU clique nos cards dos heróis na barra inferior (ou na aba Elenco Ativo no celular).',
        accent: 'var(--accent-emerald)',
      },
      {
        title: 'Limite de Efetivo do Turno',
        detail:
          'Fique de olho no contador de Efetivo no topo: existe um limite de quantos heróis distintos atuam no turno. Enviar duplas equilibradas costuma cobrir melhor os atributos.',
        accent: 'var(--accent-cyan)',
      },
      {
        title: 'Voluntários Espontâneos 🔒',
        detail:
          'Heróis com forte amizade, romance ou rivalidade podem se oferecer sozinhos quando você escolhe um colega! Um voluntário comprometido fica travado na escala.',
        accent: 'var(--accent-violet)',
      },
    ],
    proTip:
      'A posição nos slots também importa! Algumas habilidades só ativam no Slot 1 (Vanguarda) ou a partir do Slot 2 (Retaguarda) — vale conferir as fichas na Base VICA.',
  },
  {
    badge: 'Passo 4 de 6 • Em Campo',
    badgeClass: 'badge-amber',
    icon: '⚡',
    title: 'Viagem, Execução & Complicações',
    lead: 'Assim que você confirma o despacho, a equipe sai da base no mapa tático até o setor da ocorrência.',
    highlights: [
      {
        title: 'Deslocamento → Execução → Descanso',
        detail:
          'Os ícones coloridos mostram os heróis viajando e agindo no local. Ao terminar, eles descansam alguns segundos antes de ficarem disponíveis de novo.',
        accent: 'var(--accent-cyan)',
      },
      {
        title: '⚠ Complicações no Meio da Missão',
        detail:
          'Algumas crises pausam o jogo e pedem uma decisão tática sua! Você pode arriscar um teste de atributo ou usar uma Opção Especial exclusiva de um herói presente.',
        accent: 'var(--accent-amber)',
      },
      {
        title: 'Risco de Ferimento em Falha',
        detail:
          'Se a equipe falhar na missão, os participantes podem voltar Feridos (-1 em todos os atributos) ou Incapacitados (fora de ação até receberem tratamento).',
        accent: 'var(--accent-rose)',
      },
    ],
    proTip:
      'Se um herói ficar Ferido, enviar ele novamente reduz ainda mais a moral dele. Quando possível, deixe-o descansar e cure no Pós-Turno.',
  },
  {
    badge: 'Passo 5 de 6 • Equipe Viva',
    badgeClass: 'badge-rose',
    icon: '📻',
    title: 'Moral, Passeios & Rádio de Campo',
    lead: 'Seus heróis não são peças estáticas: eles têm personalidade, humor, memórias e reagem ao jeito como você comanda.',
    highlights: [
      {
        title: 'Satisfação & Lealdade',
        detail:
          'Heróis Leais se oferecem com bônus em missões compatíveis. Heróis Insatisfeitos ou Insubordinados podem recusar ordens, invadir missões para atrapalhar ou sair passeando pelo mapa!',
        accent: 'var(--accent-rose)',
      },
      {
        title: 'Rádio de Campo ao Vivo',
        detail:
          'Durante o turno, a equipe comenta o que está acontecendo no rádio — e você pode digitar mensagens em tempo real para um herói específico ou para o time inteiro!',
        accent: 'var(--accent-cyan)',
      },
      {
        title: 'Atenção aos Espiões e Excêntricos',
        detail:
          'Certos heróis têm regras únicas (ex.: Vladimpala atua bêbado sem sangue; E.R.V.A.S. evita missões com mulheres; Vector começa sabotando até você resolver o arco dele).',
        accent: 'var(--accent-violet)',
      },
    ],
    proTip:
      'Falar com a equipe no Rádio de Campo em momentos de tensão ou vitória ajuda a acompanhar o clima emocional de cada personagem.',
  },
  {
    badge: 'Passo 6 de 6 • Ritmo & Encerramento',
    badgeClass: 'badge-emerald',
    icon: '🌅',
    title: 'Velocidade, Relatórios & Fim do Turno',
    lead: 'Você tem controle total sobre o ritmo da simulação — nunca precisa correr sem entender o que está acontecendo.',
    highlights: [
      {
        title: 'Controles de Tempo no Topo',
        detail:
          'Use ⏸ Pausar para planejar sem pressa, 1x / 2x / 4x para acelerar deslocamentos longos e +10s para avançar um pequeno trecho de uma vez.',
        accent: 'var(--accent-cyan)',
      },
      {
        title: '📋 Relatórios de Missão',
        detail:
          'Ao concluir cada ocorrência, clique em Relatórios para ver XP ganho, subidas de nível, afinidades construídas e pistas importantes sobre futuros Chefões.',
        accent: 'var(--accent-amber)',
      },
      {
        title: 'Encerrar Turno → Base VICA',
        detail:
          'Quando todas as ocorrências do turno acabarem, um botão verde aparecerá no topo para ir ao Pós-Turno — onde mostraremos todas as ferramentas da Base VICA!',
        accent: 'var(--accent-emerald)',
      },
    ],
    proTip:
      'Pode rever este guia ou o Guia da Base quando quiser clicando no botão "? Tutorial" na barra superior!',
  },
];

const INTERMISSION_TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    badge: 'Guia da Base 1 de 8 • Convivência',
    badgeClass: 'badge-amber',
    icon: '💬',
    title: 'Convivência (Break Social & Conversas)',
    lead: 'O Pós-Turno é onde a equipe respira, processa o que viveu em campo e cria vínculos reais entre si e com você.',
    highlights: [
      {
        title: 'Cenas Espontâneas do Break Social',
        detail:
          'Heróis puxam papo entre si, brincam, discutem, desenvolvem amizades, rivalidades e até romances! Você pode observar ou intervir nas decisões sociais.',
        accent: 'var(--accent-amber)',
      },
      {
        title: 'Conversas Diretas com o Operador',
        detail:
          'Você tem um número limitado de conversas por intervalo (amplie com o Gabinete de Relações). Cada herói oferece 4 respostas sem spoiler — leia a personalidade dele para acertar o tom!',
        accent: 'var(--accent-cyan)',
      },
      {
        title: 'Impacto na Moral & Lealdade',
        detail:
          'Apoiar heróis abalados, feridos ou deixados no banco evita insubordinação e fortalece a confiança no seu comando.',
        accent: 'var(--accent-emerald)',
      },
    ],
    proTip:
      'Heróis frios/táticos costumam preferir objetividade; heróis emotivos valorizam empatia; já cobranças duras podem gerar ressentimento!',
    intermissionTargetTab: 'social',
    intermissionTargetLabel: 'Ir para aba 💬 Convivência',
  },
  {
    badge: 'Guia da Base 2 de 8 • Fichas',
    badgeClass: 'badge-cyan',
    icon: '📋',
    title: 'Fichas, Level Up & Habilidades',
    lead: 'Aqui você acompanha a evolução completa de cada agente da VICA — sem pagar dinheiro para subir de nível.',
    highlights: [
      {
        title: 'Progressão por XP',
        detail:
          'Todo XP vem de concluir missões e Boss Fights. Ao subir de nível, o herói recebe Pontos de Atributo para distribuir livremente em CMB, VIG, AGI, CAR ou INT (sem teto travado em 10!).',
        accent: 'var(--accent-cyan)',
      },
      {
        title: 'Desbloqueio de Habilidades (Nv. 1, 3, 5 e 10)',
        detail:
          'No Nível 0 o agente ainda não tem skills. Ele libera sua Passiva no Nível 1, habilidades táticas nos Níveis 3 e 5 e uma Suprema poderosa no Nível 10.',
        accent: 'var(--accent-violet)',
      },
      {
        title: 'Laboratório de Atributos na Ficha',
        detail:
          'Quando você construir o Laboratório de Aprimoramento Tático, poderá aplicar sessões extras de +1 Ponto de Atributo direto na ficha de um herói por intervalo.',
        accent: 'var(--accent-emerald)',
      },
    ],
    proTip:
      'Fique de olho no selo amarelo ★ na aba Fichas: ele avisa sempre que algum herói tem Pontos de Atributo prontos para distribuir!',
    intermissionTargetTab: 'dossier',
    intermissionTargetLabel: 'Ir para aba 📋 Fichas & Relações',
  },
  {
    badge: 'Guia da Base 3 de 8 • Ferimentos',
    badgeClass: 'badge-rose',
    icon: '🩹',
    title: 'Ferimentos, Incapacitação & Cuidados',
    lead: 'Missões fracassadas e heróis nocauteados em Boss Fights deixam sequelas reais que precisam da sua atenção entre os turnos.',
    highlights: [
      {
        title: '🩹 Ferido vs ☠ Incapacitado',
        detail:
          'Um agente Ferido sofre -1 em todos os atributos (mínimo 1) e perde moral se for enviado assim. Um agente Incapacitado (☠) não pode ir a nenhuma missão até ser recuperado.',
        accent: 'var(--accent-rose)',
      },
      {
        title: 'Cura Gratuita na Ala Médica',
        detail:
          'Construindo e evoluindo a Ala Médica, você pode curar agentes feridos gratuitamente na aba Fichas (e níveis mais altos recuperam a equipe automaticamente ao fim do turno!).',
        accent: 'var(--accent-emerald)',
      },
      {
        title: 'Cuidados Especiais de Agentes',
        detail:
          'Se tiver heróis com mecânicas próprias — como fornecer bolsa de sangue ao Vladimpala para deixá-lo sóbrio no próximo turno — a ação aparece direto na ficha dele.',
        accent: 'var(--accent-amber)',
      },
    ],
    proTip:
      'Heróis derrubados em uma Boss Fight voltam feridos ou incapacitados mesmo se você vencer a luta — sempre cheque os badges 🩹 e ☠ antes do próximo turno!',
    intermissionTargetTab: 'dossier',
    intermissionTargetLabel: 'Checar saúde em 📋 Fichas',
  },
  {
    badge: 'Guia da Base 4 de 8 • Instalações',
    badgeClass: 'badge-emerald',
    icon: '🏗',
    title: 'Instalações da Base (Níveis 1 a 5)',
    lead: 'Sua Verba ($) é usada para construir e evoluir a infraestrutura da VICA. Cada instalação dá um bônus focado e estratégico.',
    highlights: [
      {
        title: 'Evolução da Equipe',
        detail:
          'Centro de Treinamento (+XP em missões), Arena Off-Turno (XP passivo para quem ficou no banco) e Laboratório de Atributos (+1 ponto extra; Nv.2–5 liberam ao enfrentar Chefões dos Turnos 6, 9, 12 e 15).',
        accent: 'var(--accent-violet)',
      },
      {
        title: 'Inteligência, Moral & Operações',
        detail:
          'Setor de Inteligência (revela status secretos de recrutas), Área de Lazer (moral), Gabinete de Relações (+conversas), Dormitórios (descanso), Hangar (viagem), Torre de Rádio (prazo) e Financeiro (+verba).',
        accent: 'var(--accent-cyan)',
      },
      {
        title: 'Expansão de Efetivo',
        detail:
          'Desbloqueia a partir do Turno 6 para aumentar quantos heróis distintos podem ser escalados simultaneamente em cada turno!',
        accent: 'var(--accent-emerald)',
      },
    ],
    proTip:
      'No início, priorizar Ala Médica, Financeiro ou Setor de Inteligência costuma pagar o investimento muito rápido.',
    intermissionTargetTab: 'facilities',
    intermissionTargetLabel: 'Ir para aba 🏗 Instalações',
  },
  {
    badge: 'Guia da Base 5 de 8 • Contratação',
    badgeClass: 'badge-violet',
    icon: '🧬',
    title: 'Contratação de Novos Heróis',
    lead: 'Amplie o elenco da VICA contratando reforços com sua Verba conforme avança nos turnos e derrota Chefões.',
    highlights: [
      {
        title: 'Recrutas Únicos por Campanha',
        detail:
          'Cada campanha (Skyfall, Supernovas, Os Piores) tem seus próprios reforços desbloqueáveis por turno, evento narrativo ou vitória contra Chefões específicos.',
        accent: 'var(--accent-violet)',
      },
      {
        title: 'Status Secretos & Setor de Inteligência',
        detail:
          'Por padrão, os atributos e habilidades dos candidatos ficam confidenciais. Evolua o Setor de Inteligência & Triagem (Nv.1 a Nv.5) para revelar OVR, atributos, passivas e custos reais!',
        accent: 'var(--accent-cyan)',
      },
      {
        title: 'Modo Aleatório (Raridades OVR)',
        detail:
          'Na Campanha Aleatória Infinita, o recrutamento funciona por sorteio ponderado de raridade baseado no OVR inicial dos heróis restantes da pool.',
        accent: 'var(--accent-amber)',
      },
    ],
    proTip:
      'Novos recrutas e ex-chefões chegam inicialmente com lealdade mais baixa — converse com eles na Convivência para integrá-los rápido!',
    intermissionTargetTab: 'recruit',
    intermissionTargetLabel: 'Ir para aba 🧬 Contratar',
  },
  {
    badge: 'Guia da Base 6 de 8 • Histórico',
    badgeClass: 'badge-cyan',
    icon: '📜',
    title: 'Histórico Permanente de Falas & Batalhas',
    lead: 'Nada se perde! Todo diálogo do Rádio de Campo e cada linha das lutas contra Chefões ficam arquivados permanentemente.',
    highlights: [
      {
        title: 'Registro de Turnos',
        detail:
          'Reveja conversas espontâneas entre heróis, alertas de história (Strong Starts), brigas, confissões românticas e reações do rádio de qualquer turno anterior.',
        accent: 'var(--accent-cyan)',
      },
      {
        title: 'Logs Completos de Boss Fights',
        detail:
          'Releia falas dos vilões, provocações respondidas pelos seus heróis, ativações de habilidades especiais e momentos decisivos de cada batalha.',
        accent: 'var(--accent-amber)',
      },
    ],
    proTip:
      'Se alguma cena passou rápido durante uma missão agitada, basta abrir a aba Histórico para ler com calma.',
    intermissionTargetTab: 'history',
    intermissionTargetLabel: 'Ir para aba 📜 Histórico',
  },
  {
    badge: 'Guia da Base 7 de 8 • Aeronave Skyfall',
    badgeClass: 'badge-amber',
    icon: '✈',
    title: 'Aeronave Skyfall & Chefões (Boss Fights)',
    lead: 'A Aeronave Skyfall só abre no Pós-Turno e leva seu esquadrão até o território de cada grande vilão da campanha.',
    highlights: [
      {
        title: 'Desbloqueio a Cada 3 Turnos',
        detail:
          'Chefões liberam em sequência (Turnos 3, 6, 9, 12...). Cada Boss define um limite próprio de participantes (4, 5 ou 6 heróis) e possui fases e golpes únicos.',
        accent: 'var(--accent-amber)',
      },
      {
        title: 'Autobatalha Tática Adaptada',
        detail:
          'Os atributos dos seus heróis, as habilidades desbloqueadas no modo despacho e as sinergias da equipe funcionam automaticamente no combate por iniciativa ATB!',
        accent: 'var(--accent-cyan)',
      },
      {
        title: 'Derrota & Revanche',
        detail:
          'Nas campanhas normais (Skyfall, Supernovas, Os Piores, Livre), perder para um Boss NÃO é Game Over — você joga mais 1 turno e pode tentar de novo! (Na Aleatória Infinita, derrota é Game Over.)',
        accent: 'var(--accent-rose)',
      },
    ],
    proTip:
      'Levar certos heróis contra vilões ligados à história deles (como Ember vs Labareda ou Nick vs Marshall) ativa diálogos e bônus exclusivos!',
    intermissionTargetTab: 'skyfall',
    intermissionTargetLabel: 'Ir para aba ✈ Aeronave Skyfall',
  },
  {
    badge: 'Guia da Base 8 de 8 • Afinidade & Próximo Turno',
    badgeClass: 'badge-emerald',
    icon: '🤝',
    title: 'Afinidade, Combos & Escalação do Turno',
    lead: 'Os laços construídos entre os heróis se transformam em combos táticos reais em campo e em novas dinâmicas sociais.',
    highlights: [
      {
        title: 'Afinidade Universal & Sinergias',
        detail:
          'Sempre que heróis atuam juntos em missões ou interagem bem no Break, a afinidade da dupla sobe. A partir de 35–40 pontos, duplas ativam Sinergias (bônus em % de chance OU em atributos) que evoluem em 3 níveis!',
        accent: 'var(--accent-emerald)',
      },
      {
        title: 'Relações Multidimensionais & Romance',
        detail:
          'Amizade, confiança, respeito, rivalidade e atração evoluem separadamente. Na aba Fichas você também pode abrir o mapa completo de Afinidade & Combos da equipe.',
        accent: 'var(--accent-violet)',
      },
      {
        title: '▶ Escalar & Iniciar Próximo Turno',
        detail:
          'Quando terminar seus ajustes na Base VICA, clique no botão verde no topo para escolher quais heróis entram na escala ativa do próximo turno!',
        accent: 'var(--accent-cyan)',
      },
    ],
    proTip:
      'Heróis que ficam de fora da escala descansam na base (e ganham XP passivo se você tiver a Arena de Treinamento Off-Turno!).',
  },
];

interface TutorialModalProps {
  mode: TutorialMode;
  isFirstTime?: boolean;
  shiftNumber: number;
  allowModeSwitch?: boolean;
  onJumpToIntermissionTab?: (tab: IntermissionTab) => void;
  onClose: () => void;
}

export function TutorialModal({
  mode,
  isFirstTime = false,
  shiftNumber,
  allowModeSwitch = false,
  onJumpToIntermissionTab,
  onClose,
}: TutorialModalProps) {
  const [activeMode, setActiveMode] = useState<TutorialMode>(mode);
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    setActiveMode(mode);
    setStepIndex(0);
  }, [mode]);

  const steps = activeMode === 'shift' ? SHIFT_TUTORIAL_STEPS : INTERMISSION_TUTORIAL_STEPS;
  const current = steps[Math.min(stepIndex, steps.length - 1)];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  const finishLabel =
    activeMode === 'shift'
      ? isFirstTime
        ? `▶ ASSUMIR CONSOLE — INICIAR TURNO ${String(shiftNumber).padStart(2, '0')}`
        : '✓ FECHAR GUIA DO TURNO'
      : isFirstTime
        ? '✓ ENTENDI — EXPLORAR A BASE VICA'
        : '✓ FECHAR GUIA DA BASE';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-modal-title"
    >
      <div className="modal-card" style={{ maxWidth: 680 }}>
        {/* Cabeçalho do Tutorial */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="vica-crest" aria-hidden="true" style={{ fontSize: '1.15rem' }}>
              {current.icon}
            </div>
            <div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className={`badge ${current.badgeClass}`}>{current.badge}</span>
                <span className="badge badge-muted">
                  {activeMode === 'shift' ? 'Tutorial de Turno' : 'Tutorial Pós-Turno • Base VICA'}
                </span>
              </div>
              <h2 id="tutorial-modal-title" className="modal-title" style={{ marginTop: 4 }}>
                {current.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            title="Pular tutorial e voltar ao jogo"
          >
            {isFirstTime ? 'Pular tutorial ✕' : '✕ Fechar'}
          </button>
        </div>

        {/* Alternador entre Guia de Turno e Guia Pós-Turno quando aberto manualmente */}
        {allowModeSwitch && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${activeMode === 'shift' ? 'btn-active' : ''}`}
              onClick={() => {
                setActiveMode('shift');
                setStepIndex(0);
              }}
            >
              📡 Como Jogar o Turno (6 passos)
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeMode === 'intermission' ? 'btn-active' : ''}`}
              onClick={() => {
                setActiveMode('intermission');
                setStepIndex(0);
              }}
            >
              🏛 Guia Pós-Turno / Base VICA (8 passos)
            </button>
          </div>
        )}

        {/* Barra de progresso clicável */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${steps.length}, 1fr)`,
            gap: 5,
          }}
          role="tablist"
          aria-label="Passos do tutorial"
        >
          {steps.map((st, idx) => (
            <button
              key={st.title}
              type="button"
              role="tab"
              aria-selected={idx === stepIndex}
              onClick={() => setStepIndex(idx)}
              title={`${idx + 1}. ${st.title}`}
              style={{
                height: 7,
                borderRadius: 999,
                border: 'none',
                cursor: 'pointer',
                padding: 0,
                background:
                  idx === stepIndex
                    ? 'var(--accent-cyan)'
                    : idx < stepIndex
                      ? 'rgba(16, 185, 129, 0.7)'
                      : 'rgba(148, 163, 184, 0.25)',
                transition: 'background 0.2s ease',
              }}
            />
          ))}
        </div>

        {/* Descrição principal */}
        <p
          style={{
            margin: 0,
            fontSize: '0.88rem',
            color: 'var(--text-primary)',
            lineHeight: 1.55,
          }}
        >
          {current.lead}
        </p>

        {/* Cartões explicativos do passo */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: 10,
            fontSize: '0.8rem',
          }}
        >
          {current.highlights.map((item) => (
            <div
              key={item.title}
              className="ability-mini"
              style={{ borderLeftColor: item.accent, lineHeight: 1.45 }}
            >
              <strong style={{ display: 'block', marginBottom: 4 }}>{item.title}</strong>
              <span style={{ color: 'var(--text-secondary)' }}>{item.detail}</span>
            </div>
          ))}
        </div>

        {/* Dica prática */}
        <div
          style={{
            padding: '9px 12px',
            borderRadius: 8,
            background: 'rgba(56, 189, 248, 0.09)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            fontSize: '0.79rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.45,
          }}
        >
          <strong style={{ color: 'var(--accent-cyan)' }}>💡 Dica de Operador:</strong>{' '}
          {current.proTip}
        </div>

        {/* Rodapé de navegação */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginTop: 2,
          }}
        >
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={isFirst}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            >
              ← Anterior
            </button>
            {activeMode === 'intermission' &&
              current.intermissionTargetTab &&
              onJumpToIntermissionTab && (
                <button
                  type="button"
                  className="btn btn-sm btn-amber"
                  onClick={() => {
                    onJumpToIntermissionTab(current.intermissionTargetTab!);
                    onClose();
                  }}
                >
                  {current.intermissionTargetLabel ?? 'Abrir esta aba →'}
                </button>
              )}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="mono text-muted" style={{ fontSize: '0.74rem' }}>
              {stepIndex + 1} / {steps.length}
            </span>
            {!isLast ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
              >
                Próximo →
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={onClose}>
                {finishLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
