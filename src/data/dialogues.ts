import type {
  AgentState,
  MissionReport,
  ShiftChatterEntry,
  SocialIntelligenceState,
} from '../game/models/types';
import { getPairAffinity, getPairAffinityKey } from '../game/systems/ProgressionService';
import {
  computeRomanceStage,
  evaluateRomanceEligibility,
  getExclusivePartnerId,
  getRomanceRejectionLine,
  isExclusiveRomancePair,
} from '../game/systems/RomanceService';
import { getHeroSocialProfile } from './socialProfiles';
import { ALL_VICA_HEROES } from './heroes';
import { g, pairGroup, type HeroGenderLike } from '../game/systems/social/PronounHelper';
import { formatRemixIncompleteSpeech } from '../game/systems/social/UtteranceRealizer';

export type DialogueReactionTone = 'positive' | 'neutral' | 'negative';

export interface HeroDialogueOption {
  id: string;
  label: string;
  response: string;
  satisfactionDelta: number;
  /** Tom real da reação (NÃO mostrado antes da escolha — usado apenas após responder!) */
  reactionTone: DialogueReactionTone;
  trustDelta?: number;
  respectDelta?: number;
  /** Se presente, altera afinidade universal entre este herói e este colega REAL da equipe */
  partnerAgentId?: string;
  partnerCodename?: string;
  affinityBonus?: number;
  /** Se presente, avança atração/romance (respeitando exclusividade de Eddie⇄Scarlet e Yuriko⇄Touchdown!) */
  romanceAttractionDelta?: number;
}

export interface HeroDialogueContext {
  trinityDeceased?: boolean;
  generalDeparted?: boolean;
  recentReports?: readonly MissionReport[];
  social?: SocialIntelligenceState;
}

export interface HeroDialoguePrompt {
  agentId: string;
  greeting: string;
  options: readonly HeroDialogueOption[];
}

interface HeroSoloProfile {
  greeting: string;
  soloOptionLabel: string;
  soloOptionResponse: string;
  soloSatDelta: number;
  /** Parceiros preferenciais (só usados se o parceiro ESTIVER no elenco atual!) */
  preferredPartners: string[];
  partnerLines?: Record<string, { label: string; response: string }>;
}

const HERO_PROFILES: Record<string, HeroSoloProfile> = {
  agent_eddie: {
    greeting:
      'E aí, chefia! Tava calibrando meus fones aqui — a batida do último turno foi insana. Qual é a boa pra amanhã?',
    soloOptionLabel: '"Você mandou muito bem lá fora, Eddie. Sua velocidade salvou o dia."',
    soloOptionResponse:
      'Haha, valeu! Saber que a central confia no meu ritmo me dá gás pra correr o dobro amanhã!',
    soloSatDelta: 12,
    preferredPartners: ['agent_ember', 'agent_trevor', 'agent_nick', 'agent_frostbite', 'agent_cygni'],
    partnerLines: {
      agent_ember: {
        label: '"A Scarlet andou te provocando de novo no corredor, Eddie..."',
        response:
          'Q-que?! Ela faz isso só pra me desconcentrar! ...Mas admito que o sorriso ácido dela tem um certo charme.',
      },
      agent_trevor: {
        label: '"Tenta coordenar mais o rádio com o Trevor antes de sair improvisando."',
        response:
          'Justo, justo... meu irmão fica todo tenso quando eu sumo na frente. Vou ouvir o General de perto!',
      },
      agent_nick: {
        label: '"Treina umas entradas combinadas com o Touchdown no pátio hoje."',
        response:
          'Fechou! Quando eu e o Nick acertamos o tempo da batida, ninguém segura a gente!',
      },
      agent_frostbite: {
        label: '"Você e o Frostbite têm um ritmo absurdo juntos — alinhem o trajeto aéreo!"',
        response:
          'O garoto das teias de gelo acompanha minha velocidade fácil! Vai ser um show!',
      },
    },
  },
  agent_nick: {
    greeting:
      'Operador! Estava revisando as jogadas do turno. Quanto mais eu conheço o estilo de quem está no vestiário, melhor consigo cobrir as brechas em campo.',
    soloOptionLabel: '"Descansa também, capitão. Você não precisa carregar tudo sozinho."',
    soloOptionResponse:
      'Obrigado por lembrar disso. Às vezes esqueço que até o capitão precisa respirar entre um turno e outro.',
    soloSatDelta: 13,
    preferredPartners: ['agent_eddie', 'agent_trevor', 'agent_reaver', 'agent_sofia', 'agent_cygni'],
    partnerLines: {
      agent_reaver: {
        label: '"Passa um tempo com o Reaver explicando trabalho em equipe — ele confia em você."',
        response:
          'Pode deixar! Ele é assustador por fora, mas tem um coração curioso. Vou ensinar ele a ser parte do time.',
      },
      agent_trevor: {
        label: '"Revisa o plano tático com o General — vocês dois seguram a moral da base."',
        response:
          'Sempre aprendo muito com o Trevor. Com a experiência dele e meu ritmo, o esquadrão sobe de nível!',
      },
    },
  },
  agent_yuriko: {
    greeting:
      'Estou sintetizando mais doses do composto anti-super. Se houver relatórios de novos meta-humanos hostis, prefiro saber antes do próximo turno.',
    soloOptionLabel: '"Sua precisão tem sido impecável. Vou priorizar alvos meta-humanos pra você."',
    soloOptionResponse:
      'Decisão eficiente. Quando a VICA me coloca no alvo certo, ninguém sai ferido à toa.',
    soloSatDelta: 12,
    preferredPartners: ['agent_sofia', 'agent_trevor', 'agent_nick'],
    partnerLines: {
      agent_sofia: {
        label: '"Alinha os pontos cegos com a Shinigami — vocês duas são letais juntas."',
        response:
          'Sofia não desperdiça movimentos. Operar ao lado dela reduz riscos desnecessários.',
      },
      agent_trevor: {
        label: '"Analisa o dossiê tático com o General antes de sairmos."',
        response:
          'Ele compensa a falta de poderes com disciplina. Respeito isso.',
      },
      agent_nick: {
        label: '"O Touchdown pediu umas dicas de postura e reflexo, se você tiver tempo."',
        response:
          '...Ele aprende rápido, tenho que admitir. Posso mostrar o básico de neutralização pra ele.',
      },
    },
  },
  agent_sofia: {
    greeting:
      'O silêncio da base entre os turnos é estranho... mas prefiro isso ao caos das ruas. A magia da morte fica mais calma quando não preciso usá-la sem parar.',
    soloOptionLabel: '"Você não é só uma arma da VICA, Sofia. Estamos aqui pra apoiar você."',
    soloOptionResponse:
      '...Obrigada. Pouca gente na fundação olha além do título de Cavaleiro da Morte. Isso importa.',
    soloSatDelta: 14,
    preferredPartners: ['agent_tyler', 'agent_reaver', 'agent_yuriko', 'agent_nick'],
    partnerLines: {
      agent_tyler: {
        label: '"Conversa com o Tyler sobre o desgaste da Magia Negra — ele só escuta você."',
        response:
          'Ele é teimoso, mas tem potencial. Vou garantir que a magia não cobre um preço alto demais dele.',
      },
      agent_reaver: {
        label: '"Dá uma olhada no Reaver — você entende o peso de controlar uma natureza temida."',
        response:
          'Ele não é mau... só é jovem demais para a própria força. Posso ensiná-lo a respirar antes de atacar.',
      },
    },
  },
  agent_trevor: {
    greeting:
      'Operador. Conferi o estoque de apetrechos e os relatórios táticos. Disciplina de campo se constrói justamente aqui nos intervalos.',
    soloOptionLabel: '"Sua experiência no comando tem mantido a equipe inteira viva, General."',
    soloOptionResponse:
      'Agradeço o reconhecimento. Não preciso de superpoderes quando tenho boa inteligência e um operador atento.',
    soloSatDelta: 12,
    preferredPartners: ['agent_eddie', 'agent_cygni', 'agent_nick', 'agent_yuriko'],
    partnerLines: {
      agent_eddie: {
        label: '"Puxa o Eddie pra revisar as rotas de fuga — ele te escuta mais do que admite."',
        response:
          'Meu irmão é elétrico, mas tem bom coração. Vou segurar a coleira tática dele amanhã.',
      },
      agent_cygni: {
        label: '"Cruza os mapas de vulnerabilidade com o Cygni (e o Tate)."',
        response:
          'Davey tem cabeça afiada — e até os comentários do irmão dele ajudam a achar ângulos que eu não via.',
      },
    },
  },
  agent_cygni: {
    greeting:
      'Davey: "Tô otimizando os scripts de monitoramento aqui..." — Tate (na cabeça): "Fala pro operador que atravessar parede foi irado hoje!"',
    soloOptionLabel: '"A perspicácia do Davey com o segundo ponto de vista do Tate faz toda diferença."',
    soloOptionResponse:
      'Davey: "Valeu, operador!" — Tate: "Viu? Eu disse que eu era metade do cérebro dessa operação!"',
    soloSatDelta: 13,
    preferredPartners: ['agent_echolight', 'agent_trevor', 'agent_cyberpunk', 'agent_headshot', 'agent_nick'],
    partnerLines: {
      agent_echolight: {
        label: '"Vai trocar uma ideia com o Gabriel (Echolight) — vocês têm uma sintonia de família."',
        response:
          'Davey: "O Gabriel é incrível, me dá um orgulho danado!" — Tate: "Só lembrando que o pai adotivo é o Davey, eu sou só o tio radical!"',
      },
      agent_cyberpunk: {
        label: '"Troca scripts de rede com a Cyberpunk — vocês dois quebram qualquer sistema."',
        response:
          'Davey: "Ela é assustadoramente boa!" — Tate: "Só cuidado pra ela não hackear tua cafeteira!"',
      },
      agent_headshot: {
        label: '"Monta um modelo estatístico com o Mindset — vocês pensam na mesma frequência."',
        response:
          'Davey: "Finalmente alguém que gosta de planilhas táticas!" — Tate: "Dupla nerd suprema!"',
      },
    },
  },
  agent_tyler: {
    greeting:
      'Estou afiando a lâmina e checando minhas reservas de mana. Não preciso de conversa fiada — só diga qual é o próximo alvo.',
    soloOptionLabel: '"Você está provando que não precisa de mutação pra ser letal, Tyler."',
    soloOptionResponse:
      '...Hmph. Magia negra cobra caro, mas resolve o problema. Pode me mandar pras missões mais pesadas.',
    soloSatDelta: 12,
    preferredPartners: ['agent_onfire', 'agent_sofia', 'agent_cyberpunk', 'agent_antonella'],
    partnerLines: {
      agent_onfire: {
        label: '"Dá uma passada pra ver a Sam — ela fica bem mais tranquila quando fala com você."',
        response:
          '...Certo. A Sam sempre se preocupa demais comigo. Vou checar se ela está bem.',
      },
      agent_cyberpunk: {
        label: '"A Cyberpunk separou uns atalhos digitais pra sua próxima incursão."',
        response:
          'Ela é irritante pra caramba... mas admite que o suporte dela funciona. Vou falar com ela.',
      },
    },
  },
  agent_onfire: {
    greeting:
      'Oi, operador! Coloquei meu abafador pra descansar um pouco e afinei o violino. Como o pessoal está depois do último turno?',
    soloOptionLabel: '"Seu hiperfoco com o violino protegeu muita gente hoje, Sam!"',
    soloOptionResponse:
      'Que alívio! Eu fico com medo de perder o controle às vezes, mas ouvir isso me acalma muito.',
    soloSatDelta: 14,
    preferredPartners: ['agent_tyler', 'agent_antonella', 'agent_echolight'],
    partnerLines: {
      agent_tyler: {
        label: '"Toca uma música calma perto do Tyler hoje — ajuda ele a baixar a guarda."',
        response:
          'Vou sim! Ele finge que não liga, mas sempre relaxa os ombros quando ouve o violino.',
      },
      agent_antonella: {
        label: '"Você e a Antonella levantam o astral de todo mundo — façam um dueto de ensaio!"',
        response:
          'Adorei a ideia! A Antonella me faz sentir super acolhida aqui na base.',
      },
    },
  },
  agent_antonella: {
    greeting:
      'Cheguei da rua agora — o asfalto hoje tava ótimo pra moldar grafeno! Como tá a repercussão da nossa operação lá fora?',
    soloOptionLabel: '"Você brilhou em campo, Antonella. Presença impecável e zero medo!"',
    soloOptionResponse:
      'Amores, a gente entrega justiça E entrega palco! Ninguém cala quem nasceu pra brilhar.',
    soloSatDelta: 13,
    preferredPartners: ['agent_onfire', 'agent_cyberpunk', 'agent_void', 'agent_tyler'],
    partnerLines: {
      agent_void: {
        label: '"Ajuda o Void a canalizar esse ego todo em trabalho de equipe."',
        response:
          'Deixa comigo! Eu sei exatamente como puxar a orelha do Adam sem ferir o orgulho dele.',
      },
      agent_cyberpunk: {
        label: '"Planeja a próxima entrada triunfal com a Cyberpunk nos telões."',
        response:
          'Arte e anarquia! Ela invade os outdoors e eu domino a rua — combinação perfeita!',
      },
    },
  },
  agent_cyberpunk: {
    greeting:
      '[Avatar pisca no monitor] "Sentiu saudade, chefe burocrata? Invadi a cafeteria da VICA só por tédio. O que tem de interessante?"',
    soloOptionLabel: '"Sem suas invasões remotas a gente estaria no escuro. Manda ver do seu jeito."',
    soloOptionResponse:
      '"Ótimo, gosto quando a hierarquia reconhece quem manda nos servidores. Até amanhã, docinho."',
    soloSatDelta: 12,
    preferredPartners: ['agent_tyler', 'agent_antonella', 'agent_cygni', 'agent_headshot'],
    partnerLines: {
      agent_tyler: {
        label: '"Pega leve provocando o Tyler no comunicador — ele quase derreteu o fone."',
        response:
          '"Hihi, mas ele fica tão engraçadinho bravo! Tá bom, vou mandar uns mapas VIP só pra ele."',
      },
    },
  },
  agent_void: {
    greeting:
      'Espero que no próximo dia você me mande pra ameaças de verdade. Não vim até aqui pra ficar na sombra de ninguém.',
    soloOptionLabel: '"Você não é sombra de ninguém, Adam. Sua gravicinese decide crises pesadas."',
    soloOptionResponse:
      'Heh. Pelo menos alguém nessa fundação enxerga o óbvio. Pode mandar o que vier amanhã!',
    soloSatDelta: 13,
    preferredPartners: ['agent_echolight', 'agent_antonella', 'agent_sofia'],
    partnerLines: {
      agent_echolight: {
        label: '"Você e o Echolight funcionam como veteranos de liga principal — treinem juntos."',
        response:
          'Ele é um dos poucos aqui que aguenta meu ritmo sem reclamar. Fechado.',
      },
    },
  },
  agent_echolight: {
    greeting:
      'Fala, operador! Dei uma polida nos anéis de energia e preparei café pro pessoal. Tudo alinhado pro próximo dia?',
    soloOptionLabel: '"Você é o pilar desse time, Echolight. Sua versatilidade cobre qualquer buraco."',
    soloOptionResponse:
      'Haha, obrigado! Faço questão de ajudar todo mundo no esquadrão.',
    soloSatDelta: 12,
    preferredPartners: ['agent_cygni', 'agent_void', 'agent_onfire', 'agent_frostbite', 'agent_nick'],
    partnerLines: {
      agent_cygni: {
        label: '"Aproveita o intervalo pra conversar com o Davey — é bom ter família por perto na base."',
        response:
          'Haha, com certeza! O Davey sempre foi o melhor pai adotivo que eu poderia pedir... e o Tate já me ameaçou caso eu chame ele de pai também!',
      },
    },
  },
  agent_headshot: {
    greeting:
      'Por favor... você pode colocar no sistema oficial que meu nome é MINDSET? O pessoal não para de me chamar de Headshot...',
    soloOptionLabel: '"Combinado, Mindset. Você é o cérebro da equipe e a VICA precisa do seu QI."',
    soloOptionResponse:
      'Sério?! Ninguém nunca me chama de Mindset! Agora sim vou mostrar o que eu consigo planejar!',
    soloSatDelta: 15,
    preferredPartners: ['agent_pedro', 'agent_cygni', 'agent_cyberpunk', 'agent_trevor'],
    partnerLines: {
      agent_pedro: {
        label: '"O Pedro Pedreiro é o único que te chama de Mindset — troquem ideias pra próxima!"',
        response:
          'O Pedro é gente boa demais! Quando a gente planeja junto, até esse time caótico funciona!',
      },
    },
  },
  agent_latex: {
    greeting:
      'Fala, chefia! Tava aqui me esticando... sabe como é, flexibilidade é tudo nessa vida, hehe. A imprensa ainda tá pegando no meu pé?',
    soloOptionLabel: '"Segura as piadas perto das câmeras, Rogério — mas seu poder elástico ajuda muito."',
    soloOptionResponse:
      'Ô, beleza! Vou tentar ser "classificação livre" no próximo turno... mas não prometo nada, haha!',
    soloSatDelta: 12,
    preferredPartners: ['agent_pedro', 'agent_vladimpala', 'agent_zumbi'],
  },
  agent_pedro: {
    greeting:
      'Opa, patrão! Trouxe minha colher de pedreiro e um cafezinho passado na hora. A gente trabalha duro e quase ninguém agradece, né?',
    soloOptionLabel: '"Eu reconheço seu esforço, Pedro. Sem você segurando as pontas a equipe desmorona."',
    soloOptionResponse:
      'Poxa, valeu mesmo! Ouvir um obrigado sincero tira metade da dor nas costas. Tamo junto!',
    soloSatDelta: 15,
    preferredPartners: ['agent_headshot', 'agent_latex', 'agent_onfire', 'agent_nick'],
    partnerLines: {
      agent_headshot: {
        label: '"Dá uma força pro Mindset hoje — ele valoriza muito o respeito que você tem por ele."',
        response:
          'O garoto é um gênio, patrão! Sempre chamo ele de Mindset e vou ajudar nos planos dele.',
      },
    },
  },
  agent_vladimpala: {
    greeting:
      '*Hic!* Aêêê operador... tem uma Skol Beats gelada aí? Não vem com aquela bolsa de sangue nojenta não, pelamor...',
    soloOptionLabel: '"Controla a bebida um pouquinho, Vlad — a gente precisa das suas asas no próximo turno."',
    soloOptionResponse:
      '*Hic!* Relaxa, chefia... eu voo em zigue-zague mas chego lá! Só não quebra minha lata...',
    soloSatDelta: 11,
    preferredPartners: ['agent_zumbi', 'agent_latex', 'agent_sofia'],
  },
  agent_zumbi: {
    greeting:
      'Uuurgh... *tropeça num cabo, acerta sem querer um botão e conserta o ar-condicionado quebrado da base* ...Braaains?',
    soloOptionLabel: '"Não faço ideia de como você fez isso, Michel, mas ótimo trabalho!"',
    soloOptionResponse:
      '*Faz joinha torto enquanto uma moeda rara cai misteriosamente no bolso dele* Uuurgh! ✓',
    soloSatDelta: 14,
    preferredPartners: ['agent_vladimpala', 'agent_pedro', 'agent_headshot'],
  },
  agent_frostbite: {
    greeting:
      'E aí, operador! Tava calibrando meus lançadores de teia de gelo — balancei entre três arranha-céus hoje e quase cheguei atrasado na faculdade!',
    soloOptionLabel: '"Com grandes poderes criogênicos vem grande responsabilidade, Carlos. Mandou bem!"',
    soloOptionResponse:
      'Haha, adorei essa! Pode deixar que eu mantenho as ruas congeladas no ponto certo!',
    soloSatDelta: 13,
    preferredPartners: ['agent_mistshot', 'agent_eddie', 'agent_tyler', 'agent_zap'],
    partnerLines: {
      agent_mistshot: {
        label: '"Combina suas teias de gelo com a mira da Mist Shot — vocês congelam qualquer alvo!"',
        response:
          'Eu prendo os caras na parede de gelo e a Artemis finaliza! Dupla criogênica perfeita!',
      },
      agent_eddie: {
        label: '"Faz uma ronda rápida com o Playlist — acrobacia + som vai intimidar geral."',
        response:
          'O Eddie é muito divertido! A gente já apostou corrida pelos telhados!',
      },
    },
  },
  agent_mistshot: {
    greeting:
      'Revisei as linhas de tiro do último turno como uma partida de xadrez. Podemos melhorar nossa eficiência em dois lances.',
    soloOptionLabel: '"Sua leitura fria do campo está impecável, Artemis."',
    soloOptionResponse:
      'Obrigada. Precisão vence força bruta quando o tabuleiro está bem montado.',
    soloSatDelta: 12,
    preferredPartners: ['agent_frostbite', 'agent_trevor', 'agent_yuriko'],
  },
  agent_zap: {
    greeting:
      'EAECHEFE! Já dei três voltas no quarteirão de skate, tomei dois energéticos e tô pronto pra MAIS UM TURNO! Bora?!',
    soloOptionLabel: '"Segura essa energia pro momento certo, Zero — sua velocidade ajuda demais!"',
    soloOptionResponse:
      'BORA! Ninguém corre mais rápido que um relâmpago sobre rodinhas!',
    soloSatDelta: 12,
    preferredPartners: ['agent_eddie', 'agent_frostbite', 'agent_echolight'],
  },
  agent_reaver: {
    greeting:
      'Reaver... não comeu os móveis hoje. *inclina a cabeça com a cauda laminada recolhida* ...Humanos gostam quando eu bato nos vilões, não nos amigos. Certo?',
    soloOptionLabel: '"Isso mesmo, Reaver! Você está aprendendo muito rápido a se controlar e ser um herói."',
    soloOptionResponse:
      '*Carapaça relaxa com um som grave satisfeito* Herói... Reaver gosta dessa palavra. Reaver protege humanos da base.',
    soloSatDelta: 15,
    preferredPartners: ['agent_nick', 'agent_sofia', 'agent_pedro', 'agent_onfire'],
    partnerLines: {
      agent_nick: {
        label: '"Fica perto do Touchdown hoje — ele vai te mostrar mais coisas sobre ser humano."',
        response:
          'Nick é forte... e gentil. Ele dividiu um sanduíche com Reaver. Reaver protege Nick!',
      },
      agent_sofia: {
        label: '"Conversa com a Shinigami Girl — ela sabe como controlar instintos poderosos."',
        response:
          'Sofia não tem medo das garras de Reaver. Ela ensina Reaver a esperar antes de caçar.',
      },
      agent_pedro: {
        label: '"Ajuda o Pedro Pedreiro a carregar o cimento — é um ótimo exercício de autocontrole."',
        response:
          'Pedro chama Reaver de "companheiro". Reaver gosta de carregar sacos pesados pro Pedro!',
      },
    },
  },
  agent_cornelio: {
    greeting:
      'NÃO olhe pra baixo quando falar comigo! Só porque tenho 30 centímetros não significa que eu não possa esmagar seu ego! ...E eu odeio heróis!',
    soloOptionLabel: '"Você tem a presença de um gigante, Cornélio. Ninguém aqui ousa subestimar você."',
    soloOptionResponse:
      'H-hmph! B-bajulando o chefe agora?! Não que eu goste disso... t-talvez você não seja o pior operador de todos, seu idiota!',
    soloSatDelta: 15,
    preferredPartners: ['agent_espremedor', 'agent_headshot', 'agent_ervas'],
  },
  agent_espremedor: {
    greeting:
      'Fala, operador! Relaxa, não vou estralar os dedões perto do teclado... Mas sério, algum dia o pessoal vai me levar a sério lá fora, né?',
    soloOptionLabel: '"Eu te levo a sério, Jeremy. Seu poder já tirou muita gente de enrascada."',
    soloOptionResponse:
      'Sério mesmo?! Valeu demais! Chega de ser piada de vilão — vou mostrar do que o Espremedor é capaz!',
    soloSatDelta: 14,
    preferredPartners: ['agent_cornelio', 'agent_remix', 'agent_pedro'],
  },
  agent_remix: {
    greeting:
      'O-oi, o-o-operador! Eu t-tava t-treinando a r-respiração pra c-conseguir s-soltar uma f-fra...',
    soloOptionLabel: '"Sem pressa, Carmen. Respira no seu ritmo — sua voz já ajuda muito a equipe."',
    soloOptionResponse:
      'O-obrigada! C-com você... s-sem pressão... eu q-quase c-consigo t-termi...',
    soloSatDelta: 14,
    preferredPartners: ['agent_espremedor', 'agent_eddie', 'agent_onfire'],
  },
  agent_ervas: {
    greeting:
      'Ernesto: "Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Maya (no ombro): "Ele disse que o café da base estava ótimo e pediu pra ficar bem longe de qualquer mulher no corredor hoje!"',
    soloOptionLabel: '"Ótimo trabalho, Ernesto — e obrigado pela tradução impecável, Maya!"',
    soloOptionResponse:
      'Ernesto: "Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Maya: "Ele ficou todo feliz e disse que vai proteger os rapazes da equipe!"',
    soloSatDelta: 14,
    preferredPartners: ['agent_headshot', 'agent_pedro', 'agent_cornelio', 'agent_espremedor'],
  },
  agent_focototal: {
    greeting:
      'Tô olhando bem nos seus olhos, operador... espera, você tá na esquerda ou na direita? Ah, tanto faz — juro que hoje eu acerto o alvo!',
    soloOptionLabel: '"Quando seus dois olhos alinham ninguém para você, Luke. Confiamos no seu potencial."',
    soloOptionResponse:
      'Haha, valeu! Só me avisa onde ficam os aliados pra eu não desintegrar o carro errado!',
    soloSatDelta: 13,
    preferredPartners: ['agent_zumbi', 'agent_headshot', 'agent_espremedor'],
  },
  agent_hai: {
    greeting:
      'Aí sim, operador! Tava brincando de deixar aquele caminhão de 8 toneladas flutuando com um dedo. Qual vai ser o playground do próximo turno?',
    soloOptionLabel: '"Sua leveza salva vidas no meio do caos, Hai. Continua se divertindo e protegendo geral!"',
    soloOptionResponse:
      'Pode deixar comigo! Quanto maior o desastre, mais divertido fica tirar todo mundo de lá inteiro!',
    soloSatDelta: 13,
    preferredPartners: ['agent_nick', 'agent_eddie', 'agent_ember'],
  },
  agent_ember: {
    greeting:
      '*Solta fumaça do cigarro e tosse seco* "Olha, não vem me dar sermão sobre o pulmão. Você não sabe pelo que já passei... Só diz onde tá o próximo problema."',
    soloOptionLabel: '"Você não precisa provar nada pra ninguém, Scarlet — você não é igual à sua irmã."',
    soloOptionResponse:
      '*Olhar suaviza por um segundo antes de voltar à postura ácida* "...Valeu. Eu não posso ser igual a ela. Nunca."',
    soloSatDelta: 15,
    preferredPartners: ['agent_eddie', 'agent_sofia', 'agent_hai', 'agent_crow'],
    partnerLines: {
      agent_eddie: {
        label: '"Vai lá provocar o Playlist — aposto que ele vai gaguejar de vergonha de novo."',
        response:
          '*Sorriso ácido* "Adoro ver o Eddie todo sem graça debaixo daqueles fones... Pode deixar que eu cuido dele."',
      },
    },
  },
  agent_vector: {
    greeting:
      'Olha só, o operador burocrata... *gira uma moeda alterando o vetor no ar* ...Não se acostume comigo aqui. Eu tenho minhas próprias prioridades.',
    soloOptionLabel: '"Sei que você está escondendo algo, Lee — mas se precisar de ajuda pra proteger alguém, a VICA escuta."',
    soloOptionResponse:
      '*Fica sério por meio segundo* "...Não se meta nos meus assuntos. Cumpra sua parte e talvez eu não destrua seu turno."',
    soloSatDelta: 8,
    preferredPartners: ['agent_trevor', 'agent_crow', 'agent_sofia'],
  },
  agent_crow: {
    greeting:
      'Sintetizei novas ligas de titânio e tungstênio para o próximo expediente. A eficiência dessa equipe precisa acompanhar o padrão europeu.',
    soloOptionLabel: '"Seu domínio da tabela periódica e sua disciplina elevam o nível da VICA, Nay."',
    soloOptionResponse:
      'Agradeço a observação precisa. Preparação intelectual e disciplina ninja vencem qualquer improviso.',
    soloSatDelta: 12,
    preferredPartners: ['agent_yuriko', 'agent_trevor', 'agent_cygni', 'agent_ember'],
  },
  agent_kael: {
    greeting:
      '...Tudo limpo. *limpa uma gota escura do antebraço em silêncio* ...Não precisei exagerar hoje. Minha mãe ficaria aliviada.',
    soloOptionLabel: '"Você tem controle sobre quem você escolhe ser, Kael. Você não é o seu pai."',
    soloOptionResponse:
      '*Baixa o olhar, menos tenso* "...Obrigado. Eu só quero manter esse sangue sob controle e fazer o certo."',
    soloSatDelta: 15,
    preferredPartners: ['agent_tyler', 'agent_onfire', 'agent_antonella'],
  },
  agent_ruptura: {
    greeting:
      '*Segura os próprios braços trêmulos enquanto a energia pulsa devagar* "Eu... eu não quebrei nada no corredor hoje, né? Obrigado por não desistirem de mim depois do hospital..."',
    soloOptionLabel: '"Você não é um monstro, Lucas. Respira fundo — você está seguro aqui com a gente."',
    soloOptionResponse:
      '*Sorri tímido, a energia instável se acalmando* "...Valeu, operador. Eu prometo me esforçar pra controlar isso e proteger as pessoas."',
    soloSatDelta: 15,
    preferredPartners: ['agent_onfire', 'agent_antonella', 'agent_frostbite', 'agent_kael'],
  },
  agent_singularidade: {
    greeting:
      '*Ajusta as placas branco-azuladas da armadura com um sorriso simpático* "Calibrei os módulos de campo e revisei a telemetria do último turno! Sem superpoderes, a gente compensa com ciência e cautela, não é?"',
    soloOptionLabel: '"Sua mente brilhante e preparação mudam o jogo inteiro, Dr. White. Bem-vindo aos Supernovas."',
    soloOptionResponse:
      'Haha, fico honrado, operador! Se puder ajudar esses jovens a voltar pra casa inteiros, cada noite estudando valeu a pena.',
    soloSatDelta: 13,
    preferredPartners: ['agent_cyberpunk', 'agent_echolight', 'agent_antonella', 'agent_frostbite'],
  },
  agent_wildcard: {
    greeting:
      '*Ajusta a máscara azul e dourada com um certo acanhamento, tocando a fivela de DNA do cinto* "O-oi, operador... desculpa se eu fiquei quieto no debriefing. Eu só... tava checando se os civis da última ocorrência ficaram mesmo bem."',
    soloOptionLabel: '"Não precisa ser a cópia do seu pai, Nathan. A empatia que você tem lá fora já é a sua própria marca."',
    soloOptionResponse:
      '*Solta o ar devagar, menos tenso* "...Obrigado por dizer isso sem cobrar nada. Eu despertei tarde, sei que ainda tenho muito a evoluir — mas quando eu coloco esse uniforme, nenhum vilão encosta nos civis."',
    soloSatDelta: 14,
    preferredPartners: ['agent_spectra', 'agent_void', 'agent_tyler', 'agent_onfire', 'agent_nick'],
  },
  agent_spectra: {
    greeting:
      '*Faz uma moeda flutuar girando acima da palma da mão com um sorriso animado* "Opa, operador! Relaxa que eu mantive o bloqueio da leitura mental ligado — prometo que não bisbilhotei seus pensamentos! Pronta pra próxima patrulha!"',
    soloOptionLabel: '"A disciplina que o Tio Trevor te passou combinada com a sua telecinese segura até os piores chefes, Yukari!"',
    soloOptionResponse:
      'Haha, valeu demais!! Se o Tio Trevor ouvir isso vai ficar todo orgulhoso disfarçando atrás dos óculos escuros! Manda o próximo chefão que eu travo ele no ar!',
    soloSatDelta: 14,
    preferredPartners: ['agent_wildcard', 'agent_trevor', 'agent_void', 'agent_antonella', 'agent_onfire'],
  },
};

/**
 * Gera o diálogo entre turnos de um herói levando em conta QUEM REALMENTE ESTÁ NA EQUIPE ATUAL!
 * Nunca referencia (nem gera afinidade com) heróis ausentes como Touchdown se não estiverem no elenco.
 */
function formatHeroSpeech(agentId: string, text: string, mayaTranslation?: string): string {
  if (agentId === 'agent_ervas') {
    return `Ernesto Raimundo Venceslau Armando da Silva. — 🦜 Maya: "${mayaTranslation ?? text}"`;
  }
  if (agentId === 'agent_remix') {
    return formatRemixIncompleteSpeech(text);
  }
  return text;
}

function deterministicShuffle4<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = Math.abs(seed) + 17;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function getHeroDialogue(
  agentId: string,
  codename: string,
  currentRoster: readonly AgentState[] = [],
  shiftNumber = 1,
  pairAffinities: Record<string, number> = {},
  storyFlags?: HeroDialogueContext,
): HeroDialoguePrompt {
  const profile = HERO_PROFILES[agentId];
  const socialProfile = getHeroSocialProfile(agentId);
  const selfAgent = currentRoster.find((a) => a.id === agentId);
  const selfHeroDef = ALL_VICA_HEROES.find((h) => h.id === agentId);
  const selfHero: HeroGenderLike = selfAgent ?? selfHeroDef ?? { id: agentId, gender: 'male' };
  const emo = storyFlags?.social?.emotions?.[agentId];
  const moodCtx = { mood: emo?.mood, seed: shiftNumber };
  const recentReports = storyFlags?.recentReports ?? [];
  const heroReports = recentReports.filter((r) =>
    r.agentEntries.some((entry) => entry.agentId === agentId),
  );
  const lastHeroReport = heroReports[0];
  const wasInjuredRecently =
    (selfAgent?.injuryLevel ?? 0) > 0 ||
    Boolean(lastHeroReport?.agentEntries.find((e) => e.agentId === agentId && e.injuryApplied));
  const hadRecentFailure = Boolean(lastHeroReport && lastHeroReport.outcome !== 'resolved');
  const hadRecentWin = Boolean(lastHeroReport && lastHeroReport.outcome === 'resolved');
  const wasBenched = (emo?.benchedStreak ?? 0) >= 1;

  // E.R.V.A.S. recusa conversar com mulheres; e mulheres não são emparelhadas com ele
  const teammates = currentRoster.filter((a) => {
    if (a.id === agentId) return false;
    if (selfAgent?.refusesWomen && a.gender === 'female') return false;
    if (a.refusesWomen && selfAgent?.gender === 'female') return false;
    return true;
  });

  const noBounds = Boolean(storyFlags?.social?.noRomanceBounds);
  // Se houver par romântico exclusivo na equipe (e NOBOUNDS não estiver ativo), priorizar com frequência natural
  const exclPartnerId = noBounds ? null : getExclusivePartnerId(agentId);
  const exclPartnerInRoster = exclPartnerId
    ? teammates.find((t) => t.id === exclPartnerId)
    : undefined;

  let chosenPartner: AgentState | undefined;
  if (teammates.length > 0) {
    if (exclPartnerInRoster && shiftNumber % 2 === 1) {
      chosenPartner = exclPartnerInRoster;
    } else if (profile?.preferredPartners) {
      const presentPreferred = profile.preferredPartners
        .map((id) => teammates.find((t) => t.id === id))
        .filter((t): t is AgentState => Boolean(t));
      if (presentPreferred.length > 0) {
        chosenPartner = presentPreferred[(shiftNumber - 1) % presentPreferred.length];
      }
    }
    if (!chosenPartner) {
      chosenPartner = teammates[(shiftNumber - 1) % teammates.length];
    }
  }

  // 1) Saudação REATIVA aos acontecimentos reais do turno e da história!
  let greeting =
    profile?.greeting ??
    `Operador! ${codename} reportando da Base VICA. ${g(selfHero, 'Pronto', 'Pronta', moodCtx)} para revisar o próximo turno.`;

  if (agentId === 'agent_nick' && storyFlags?.trinityDeceased) {
    greeting =
      '*Segura a foto da mãe com os olhos vermelhos* "O laboratório no subsolo do St. Bernard... a Trinity se foi, operador. E foi tudo por causa da obsessão do meu pai..."';
  } else if (agentId === 'agent_eddie' && storyFlags?.generalDeparted) {
    greeting =
      '*Sem os fones no ouvido, encarando a cadeira vazia do Trevor* "Eu passei do ponto naquela missão, operador. O Trevor foi embora por minha culpa..."';
  } else if (agentId === 'agent_vector' && selfAgent?.spyRedeemed) {
    greeting =
      'Minha irmã está segura graças a vocês. Esquece o espião — de agora em diante, meus vetores lutam 100% pela VICA.';
  } else if (agentId === 'agent_hai') {
    greeting = wasInjuredRecently
      ? 'Ai, ai, tomei uns pontos no último turno! Ei, operador — ou melhor, VOCÊ aí clicando no mouse — dá uma curada em mim antes que minha barra de moral vire meme!'
      : hadRecentWin && lastHeroReport
        ? `Mandei bem demais em "${lastHeroReport.callTitle}", né?! Inclusive, adorei que agora tem 4 opções aqui sem spoiler verde embaixo — finalmente um desafio pro jogador!`
        : hadRecentFailure && lastHeroReport
          ? `Pô, "${lastHeroReport.callTitle}" deu ruim na rolagem! Se eu pudesse zerar a massa do RNG eu zerava agora mesmo. Qual é a boa?`
          : 'Fala, chefe! Tava olhando a ficha aqui — sabia que eu sou oficialmente Hai Nguyen, o Dumbell? Clica com carinho numa dessas 4 opções aí embaixo!';
  } else if (wasInjuredRecently) {
    greeting = formatHeroSpeech(
      agentId,
      lastHeroReport
        ? `*Pressionando o curativo* "Ainda estou sentindo o impacto de '${lastHeroReport.callTitle}'. Preciso saber se você vai me poupar ou me mandar direto pro fogo de novo."`
        : '*Pressionando o curativo* "Esse último turno cobrou caro no meu corpo. O que você tem a dizer, operador?"',
      'Ele tá todo dolorido do último turno e quer saber se você se importa!',
    );
  } else if (hadRecentFailure && lastHeroReport) {
    greeting = formatHeroSpeech(
      agentId,
      `"Ainda estou remoendo o que deu errado em '${lastHeroReport.callTitle}'. Não gosto de voltar pra base de mãos vazias."`,
      `Ele tá chateado até agora por causa de '${lastHeroReport.callTitle}'!`,
    );
  } else if (wasBenched && !socialProfile.appreciatesRest && socialProfile.ambition >= 60) {
    greeting = formatHeroSpeech(
      agentId,
      `"Fiquei assistindo o Turno ${String(shiftNumber).padStart(2, '0')} inteiro do banco, operador. Vai me explicar por que me deixou de fora?"`,
      'Ele ficou bem incomodado por ficar no banco no último turno!',
    );
  } else if (hadRecentWin && lastHeroReport) {
    greeting = formatHeroSpeech(
      agentId,
      `"Depois do resultado em '${lastHeroReport.callTitle}', o clima no vestiário subiu bastante. Como vamos encarar o próximo turno?"`,
      `Ele tá todo animado depois da vitória em '${lastHeroReport.callTitle}'!`,
    );
  }

  // 2) Construir SEMPRE 4 OPÇÕES distintas avaliadas pela personalidade REAL do herói!
  const isSkepticalOrStrict =
    socialProfile.praiseStyle === 'skeptical' ||
    agentId === 'agent_yuriko' ||
    agentId === 'agent_trevor' ||
    agentId === 'agent_vector';
  const isTsundere = socialProfile.praiseStyle === 'tsundere';
  const isConfrontational = socialProfile.conflictStyle === 'confrontational';
  const isWarmReceptive = !isSkepticalOrStrict;

  // OPÇÃO 1: Empática / Reconhecimento caloroso
  const opt1Positive =
    isWarmReceptive ||
    wasInjuredRecently ||
    hadRecentFailure ||
    Boolean(storyFlags?.trinityDeceased && agentId === 'agent_nick');
  const opt1Label = wasInjuredRecently
    ? `"Primeiro cuida desse ferimento, ${codename}. Você vale muito mais pra mim ${g(selfHero, 'inteiro', 'inteira', { mood: emo?.mood, situation: 'serious' })} do que forçando o limite."`
    : hadRecentFailure && lastHeroReport
      ? `"Não carrega '${lastHeroReport.callTitle}' nas costas ${g(selfHero, 'sozinho', 'sozinha', { mood: emo?.mood, situation: 'serious' })}. A decisão final da escala foi minha."`
      : profile?.soloOptionLabel ??
        `"Você tem feito uma diferença real nesta equipe, ${codename}. Quero que saiba que eu confio em você."`;

  const opt1Response = opt1Positive
    ? isTsundere
      ? formatHeroSpeech(
          agentId,
          agentId === 'agent_cornelio'
            ? 'H-hmph! Não ache que elogios baratos amolecem meus 30cm de autoridade... mas continue falando assim!'
            : 'Tsc... não precisa ficar fazendo discurso bonito. Mas... valeu por notar.',
          'Ele tentou disfarçar, mas amou o apoio!',
        )
      : agentId === 'agent_hai'
        ? 'Opa, resposta coração quentinho detectada! +1000 pontos de carisma pro jogador! Valeu mesmo, chefe!'
        : formatHeroSpeech(
            agentId,
            profile?.soloOptionResponse ??
              `${g(selfHero, 'Obrigado', 'Obrigada', moodCtx)} por falar isso de verdade, operador. Faz diferença saber que você enxerga a gente além dos números.`,
            'Ele ficou super emocionado com o seu apoio!',
          )
    : formatHeroSpeech(
        agentId,
        'Elogios emocionais não resolvem ameaças em campo, operador. Prefiro fatos e preparo objetivo.',
        'Ele achou o papo meio meloso demais...',
      );

  const optionEmpathy: HeroDialogueOption = {
    id: `${agentId}_opt_empathy`,
    label: opt1Label,
    response: opt1Response,
    satisfactionDelta: opt1Positive ? 11 : -2,
    trustDelta: opt1Positive ? 9 : 0,
    respectDelta: opt1Positive ? 4 : -3,
    reactionTone: opt1Positive ? 'positive' : 'neutral',
  };

  // OPÇÃO 2: Tática / Direta e Profissional (heróis frios/estratégicos ADORAM; caóticos/carentes ficam neutros!)
  const opt2Positive =
    isSkepticalOrStrict ||
    agentId === 'agent_crow' ||
    agentId === 'agent_cygni' ||
    agentId === 'agent_headshot' ||
    agentId === 'agent_tyler' ||
    agentId === 'agent_sofia';
  const opt2Label =
    hadRecentWin && lastHeroReport
      ? `"A execução em '${lastHeroReport.callTitle}' foi limpa. Vamos revisar os números para otimizar o próximo turno."`
      : `"Sem rodeios: revise seu equipamento e me diga exatamente em qual tipo de crise você rende melhor."`;

  const opt2Response = opt2Positive
    ? formatHeroSpeech(
        agentId,
        agentId === 'agent_yuriko'
          ? 'Objetividade eficiente. Quando você opera com esse foco, sei que meu trabalho em campo não será desperdiçado.'
          : agentId === 'agent_trevor'
            ? 'É assim que um comando de verdade fala. Disciplina e clareza salvam vidas.'
            : 'Finalmente alguém focado em resultados concretos. Vou preparar os ajustes imediatamente.',
        'Ele curtiu demais seu foco tático!',
      )
    : agentId === 'agent_hai'
      ? 'Nossa, modo planilha corporativa ativado! Tá bom, tá bom, vou alongar e fingir que sou sério... por uns 5 segundos!'
      : formatHeroSpeech(
          agentId,
          'Certo... bem direto ao ponto, né? Vou dar uma olhada nos relatórios antes do próximo alarme.',
          'Ele achou meio seco, mas concordou em se preparar.',
        );

  const optionTactical: HeroDialogueOption = {
    id: `${agentId}_opt_tactical`,
    label: opt2Label,
    response: opt2Response,
    satisfactionDelta: opt2Positive ? 11 : 2,
    trustDelta: opt2Positive ? 6 : 1,
    respectDelta: opt2Positive ? 10 : 3,
    reactionTone: opt2Positive ? 'positive' : 'neutral',
  };

  // OPÇÃO 3: Vínculo de Dupla / Romance (sempre respeitando elenco real e EXCLUSIVIDADE Eddie⇄Scarlet e Yuriko⇄Touchdown!)
  let optionPartner: HeroDialogueOption;
  if (chosenPartner) {
    const pairKey = getPairAffinityKey(agentId, chosenPartner.id);
    const pairRel = storyFlags?.social?.heroPairs?.[pairKey];
    const currentAff = getPairAffinity(pairAffinities, agentId, chosenPartner.id);
    const romElig = selfAgent
      ? evaluateRomanceEligibility(selfAgent, chosenPartner, noBounds)
      : { eligible: false, exclusive: false, reason: 'background_incompatible' as const };
    const romStage = selfAgent
      ? computeRomanceStage(selfAgent, chosenPartner, pairRel, currentAff, noBounds)
      : 'none';
    const customPair = profile?.partnerLines?.[chosenPartner.id];

    if (isExclusiveRomancePair(agentId, chosenPartner.id)) {
      if (agentId === 'agent_eddie' && chosenPartner.id === 'agent_ember') {
        const dating = romStage === 'dating';
        const spark = romStage === 'spark' || currentAff >= 35;
        optionPartner = {
          id: `${agentId}_opt_pair_${chosenPartner.id}`,
          label: dating
            ? '"Você e a Scarlet nem tentam mais disfarçar o sorriso quando voltam juntos de missão, né Eddie?"'
            : spark
              ? '"Parece que você finalmente começou a responder aos flertes da Scarlet na mesma altura, Eddie..."'
              : '"A Scarlet andou te provocando de novo no corredor, Eddie — vai deixar ela ganhar essa?"',
          response: dating
            ? 'Haha, nem adianta esconder de você, chefia! A Scarlet é a única pessoa capaz de acelerar meu coração mais rápido que meus fones.'
            : spark
              ? 'Haha, agora o jogo virou! Se ela quer brincar com fogo, eu devolvo na mesma frequência — vou chamar ela pra um café depois do turno!'
              : 'Q-que?! Ela faz isso só pra me desconcentrar! ...Mas admito que o sorriso ácido dela tem um certo charme.',
          satisfactionDelta: 10,
          trustDelta: 6,
          respectDelta: 2,
          reactionTone: 'positive',
          partnerAgentId: chosenPartner.id,
          partnerCodename: chosenPartner.codename,
          affinityBonus: 12,
          romanceAttractionDelta: 16,
        };
      } else if (agentId === 'agent_ember' && chosenPartner.id === 'agent_eddie') {
        const dating = romStage === 'dating';
        optionPartner = {
          id: `${agentId}_opt_pair_${chosenPartner.id}`,
          label: dating
            ? '"O Eddie não para de sorrir desde que vocês assumiram. Fico feliz por vocês dois, Scarlet."'
            : '"Você pega pesado com todo mundo, mas o Eddie sempre arranca um sorriso seu no corredor."',
          response: dating
            ? '*dá uma tragada tentando disfarçar o sorriso* "Aquele idiota barulhento me tira do sério... mas é o meu idiota agora. E ninguém mexe nele."'
            : '*revira os olhos, corando de leve* "Ele só é menos insuportável que o resto dos homens daqui. ...Talvez eu convide ele pra treinar depois."',
          satisfactionDelta: 10,
          trustDelta: 6,
          respectDelta: 3,
          reactionTone: 'positive',
          partnerAgentId: chosenPartner.id,
          partnerCodename: chosenPartner.codename,
          affinityBonus: 12,
          romanceAttractionDelta: 16,
        };
      } else if (agentId === 'agent_yuriko' && chosenPartner.id === 'agent_nick') {
        const dating = romStage === 'dating';
        const spark = romStage === 'spark' || currentAff >= 35;
        optionPartner = {
          id: `${agentId}_opt_pair_${chosenPartner.id}`,
          label: dating
            ? '"Você e o Nick formam o equilíbrio perfeito aqui dentro. Fico tranquilo sabendo que ele tem você por perto."'
            : spark
              ? '"Percebi que você só abaixa a guarda de verdade quando o Touchdown está por perto, Yuriko."'
              : '"O Touchdown pediu umas dicas de postura e reflexo, se você tiver tempo."',
          response: dating
            ? '*suaviza o olhar por um instante* "...O Nick me lembrou que nem todo vínculo é uma fraqueza. Eu o protegerei com tudo o que tenho."'
            : spark
              ? '*pausa breve, desviando o olhar* "...Ele é teimoso e caloroso demais para o próprio bem. Mas confio nele como em ninguém mais aqui."'
              : '...Ele aprende rápido, tenho que admitir. Posso mostrar o básico de neutralização pra ele.',
          satisfactionDelta: 10,
          trustDelta: 7,
          respectDelta: 5,
          reactionTone: 'positive',
          partnerAgentId: chosenPartner.id,
          partnerCodename: chosenPartner.codename,
          affinityBonus: 12,
          romanceAttractionDelta: 16,
        };
      } else {
        const dating = romStage === 'dating';
        const spark = romStage === 'spark' || currentAff >= 35;
        optionPartner = {
          id: `${agentId}_opt_pair_${chosenPartner.id}`,
          label: dating
            ? '"A Yuriko nunca confiou em ninguém como confia em você, Nick. Vocês dois se fazem bem."'
            : spark
              ? '"Você sempre dá um jeito de arrancar respeito até da Yatagarasu — tem algo a mais aí, capitão?"'
              : '"Passa no tatame com a Yuriko — vocês dois têm uma cobertura de campo impressionante."',
          response: dating
            ? '*sorri sincero* "Estar com a Yuriko me dá forças até nos dias mais sombrios. Não troco ela por nada neste mundo."'
            : spark
              ? '*coça a nuca meio sem graça* "Ela parece durona por fora, mas tem uma honra absurda... não consigo tirar ela da cabeça, operador."'
              : 'Boa ideia! Treinar com a Yuriko me obriga a ficar 100% afiado — e gosto demais da companhia dela.',
          satisfactionDelta: 11,
          trustDelta: 7,
          respectDelta: 4,
          reactionTone: 'positive',
          partnerAgentId: chosenPartner.id,
          partnerCodename: chosenPartner.codename,
          affinityBonus: 12,
          romanceAttractionDelta: 16,
        };
      }
    } else if (romElig.eligible && currentAff >= 30 && shiftNumber % 2 === 0) {
      optionPartner = {
        id: `${agentId}_opt_pair_${chosenPartner.id}`,
        label: `"Você e ${chosenPartner.codename} estão cada vez mais ${pairGroup(selfHero, chosenPartner, 'próximos', 'próximas', { situation: 'romantic' }, { situation: 'romantic' })} fora das missões — já pensou em chamar pra sair?"`,
        response: formatHeroSpeech(
          agentId,
          `"...Olha o operador bancando o cupido! Mas confesso que passar tempo com ${chosenPartner.codename} tem sido a melhor parte da base."`,
          `Ele ficou todo corado quando você falou de ${chosenPartner.codename}!`,
        ),
        satisfactionDelta: 9,
        trustDelta: 5,
        respectDelta: 1,
        reactionTone: 'positive',
        partnerAgentId: chosenPartner.id,
        partnerCodename: chosenPartner.codename,
        affinityBonus: 11,
        romanceAttractionDelta: 14,
      };
    } else {
      optionPartner = {
        id: `${agentId}_opt_pair_${chosenPartner.id}`,
        label:
          customPair?.label ??
          `"Treina uma jogada combinada com ${chosenPartner.codename} — vocês ${pairGroup(selfHero, chosenPartner, 'dois juntos', 'duas juntas', moodCtx)} fortalecem o time."`,
        response: formatHeroSpeech(
          agentId,
          customPair?.response ??
            `Boa ideia! Trabalhar mais de perto com ${chosenPartner.codename} vai melhorar nossa leitura em campo.`,
          `Ele topou na hora treinar junto com ${chosenPartner.codename}!`,
        ),
        satisfactionDelta: 8,
        trustDelta: 4,
        respectDelta: 4,
        reactionTone: 'positive',
        partnerAgentId: chosenPartner.id,
        partnerCodename: chosenPartner.codename,
        affinityBonus: 11,
      };
    }
  } else {
    optionPartner = {
      id: `${agentId}_opt_focus`,
      label: '"Tira um tempo na área comum pra conversar com o restante da base antes do próximo turno."',
      response: formatHeroSpeech(
        agentId,
        'Justo. Conhecer melhor quem luta ao meu lado nunca é tempo perdido.',
        'Ele concordou em socializar mais na base!',
      ),
      satisfactionDelta: 7,
      trustDelta: 4,
      respectDelta: 2,
      reactionTone: 'positive',
    };
  }

  // OPÇÃO 4: Pressão Dura / Provocação ou Sugestão Inadequada (NEGATIVA para a maioria; ou rejeição de exclusividade!)
  let optionHarsh: HeroDialogueOption;
  const nonExclTeammate = exclPartnerId && teammates.find((t) => t.id !== exclPartnerId);

  if (exclPartnerId && nonExclTeammate && selfAgent && shiftNumber % 2 === 0) {
      optionHarsh = {
        id: `${agentId}_opt_wrong_ship`,
        label: `"Por que você não tenta se aproximar romanticamente de ${nonExclTeammate.codename}? Acho que vocês dariam um bom casal."`,
        response: getRomanceRejectionLine(selfAgent, nonExclTeammate.codename, nonExclTeammate.gender),
        satisfactionDelta: -6,
        trustDelta: -5,
        respectDelta: -4,
        reactionTone: 'negative',
      };
  } else {
    const toleratesPressure = agentId === 'agent_trevor' || agentId === 'agent_void';
    const harshLabel =
      hadRecentFailure && lastHeroReport
        ? `"Esse tropeço em '${lastHeroReport.callTitle}' não pode se repetir. Preciso de bem mais de você."`
        : wasBenched
          ? `"Você ficou no banco porque outros estavam rendendo mais. Prove no próximo turno que merece a vaga."`
          : `"Sinceramente, acho que você está ${g(selfHero, 'acomodado', 'acomodada', { mood: emo?.mood, situation: 'tense' })} demais nesta base. Quero ver muito mais entrega."`;

    const harshResponse = toleratesPressure
      ? agentId === 'agent_void'
        ? 'Heh! Finalmente um desafio à minha altura. Me coloca na pior crise do próximo turno e observa quem manda.'
        : 'Cobrança dura, mas justa. Ninguém aqui pode se dar ao luxo de relaxar.'
      : isConfrontational
        ? formatHeroSpeech(
            agentId,
            '"Olha como fala comigo, operador. Eu arrisco a pele lá fora enquanto você clica em botões aí dentro."',
            'Ele ficou furioso com essa cobrança pesada!',
          )
        : agentId === 'agent_hai'
          ? 'Ui! Essa doeu até na minha barra de satisfação! Calma aí, chefe — aposto que você clicou nessa só pra testar a rota negativa, né?!'
          : formatHeroSpeech(
              agentId,
              '"...Entendi o recado. Se é só cobrança que você tem pra mim hoje, vou voltar pro meu canto."',
              'Ele murchou na hora... não gostou nada desse jeito duro.',
            );

    optionHarsh = {
      id: `${agentId}_opt_harsh`,
      label: harshLabel,
      response: harshResponse,
      satisfactionDelta: toleratesPressure ? 2 : isConfrontational ? -9 : -6,
      trustDelta: toleratesPressure ? 2 : -7,
      respectDelta: toleratesPressure ? 5 : -4,
      reactionTone: toleratesPressure ? 'neutral' : 'negative',
    };
  }

  // Embaralhar deterministicamente as 4 opções para o jogador interpretar a personalidade!
  let seed = shiftNumber * 31;
  for (let i = 0; i < agentId.length; i++) {
    seed += agentId.charCodeAt(i) * (i + 1);
  }
  const orderedOptions = deterministicShuffle4(
    [optionEmpathy, optionTactical, optionPartner, optionHarsh],
    seed,
  );

  return {
    agentId,
    greeting,
    options: orderedOptions,
  };
}

/**
 * Gera registros de rádio para eventos especiais do turno (passeio por insubordinação e sabotagem de espião).
 * (As antigas falas pré-programadas aleatórias foram removidas em favor do Rádio de Campo em Tempo Real!)
 */
export function generateShiftChatter(
  _agents: readonly AgentState[],
  _pairAffinities: Record<string, number>,
  clockMs: number,
  trigger:
    | { type: 'wander'; agent: AgentState; reason: string }
    | { type: 'spy_sabotage'; agent: AgentState; text: string },
): ShiftChatterEntry | null {
  const id = `chat_${clockMs}_${Math.floor(Math.random() * 10000)}`;

  if (trigger.type === 'wander') {
    return {
      id,
      timestampMs: clockMs,
      agentId: trigger.agent.id,
      codename: trigger.agent.codename,
      accentColor: trigger.agent.portraitPlaceholder.accentColor,
      text: trigger.reason,
      kind: 'wander',
    };
  }

  return {
    id,
    timestampMs: clockMs,
    agentId: trigger.agent.id,
    codename: trigger.agent.codename,
    accentColor: trigger.agent.portraitPlaceholder.accentColor,
    text: trigger.text,
    kind: 'spy',
  };
}
