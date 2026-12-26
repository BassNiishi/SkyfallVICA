import type { AgentState, ShiftChatterEntry } from '../game/models/types';
import { getPairAffinity } from '../game/systems/ProgressionService';

export interface HeroDialogueOption {
  id: string;
  label: string;
  response: string;
  satisfactionDelta: number;
  /** Se presente, aumenta afinidade universal entre este herói e este colega REAL da equipe */
  partnerAgentId?: string;
  partnerCodename?: string;
  affinityBonus?: number;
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
    preferredPartners: ['agent_trevor', 'agent_cyberpunk', 'agent_headshot', 'agent_nick'],
    partnerLines: {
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
    preferredPartners: ['agent_void', 'agent_onfire', 'agent_frostbite', 'agent_nick'],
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
      'O-oi, o-o-operador! Eu t-tava t-treinando a r-respiração pra s-soltar uma f-frase... a-ah, esquece, deixa pra lá...',
    soloOptionLabel: '"Sem pressa, Carmen. Respira no seu ritmo — sua voz já ajuda muito a equipe."',
    soloOptionResponse:
      'O-obrigada! C-com você... s-sem pressão... eu c-consigo quase t-termi... *suspira e sorri tímida* ...enfim, valeu!',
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
};

/**
 * Gera o diálogo entre turnos de um herói levando em conta QUEM REALMENTE ESTÁ NA EQUIPE ATUAL!
 * Nunca referencia (nem gera afinidade com) heróis ausentes como Touchdown se não estiverem no elenco.
 */
export function getHeroDialogue(
  agentId: string,
  codename: string,
  currentRoster: readonly AgentState[] = [],
  shiftNumber = 1,
  pairAffinities: Record<string, number> = {},
  storyFlags?: { trinityDeceased?: boolean; generalDeparted?: boolean },
): HeroDialoguePrompt {
  const profile = HERO_PROFILES[agentId];
  const selfAgent = currentRoster.find((a) => a.id === agentId);
  // E.R.V.A.S. recusa conversar com mulheres; e mulheres não são emparelhadas com ele
  const teammates = currentRoster.filter((a) => {
    if (a.id === agentId) return false;
    if (selfAgent?.refusesWomen && a.gender === 'female') return false;
    if (a.refusesWomen && selfAgent?.gender === 'female') return false;
    return true;
  });

  let chosenPartner: AgentState | undefined;
  if (teammates.length > 0) {
    if (profile?.preferredPartners) {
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

  // Reação dinâmica do Eddie (Playlist) aos avanços da Scarlet (Ember) conforme afinidade!
  let partnerLabelOverride: string | undefined;
  let partnerResponseOverride: string | undefined;
  if (agentId === 'agent_eddie' && chosenPartner?.id === 'agent_ember') {
    const aff = getPairAffinity(pairAffinities, 'agent_eddie', 'agent_ember');
    if (aff >= 45) {
      partnerLabelOverride = '"Parece que você finalmente entrou no ritmo dos flertes da Ember, Eddie..."';
      partnerResponseOverride =
        'Haha, agora o jogo virou! Se ela quer brincar com fogo, eu devolvo na mesma frequência — vou convidar ela pra sair depois do turno!';
    }
  }
  if (agentId === 'agent_vector') {
    const vec = currentRoster.find((a) => a.id === 'agent_vector');
    if (vec?.spyRedeemed) {
      return {
        agentId,
        greeting:
          'Minha irmã está segura graças a vocês. Esquece o espião — de agora em diante, meus vetores lutam 100% pela VICA.',
        options: [
          {
            id: `${agentId}_opt_solo`,
            label: '"Bem-vindo de verdade à equipe, Lee. Agora ninguém segura a gente."',
            response: 'Não vou desperdiçar essa segunda chance. Pode mandar os alvos mais difíceis pra mim.',
            satisfactionDelta: 14,
          },
          ...(chosenPartner
            ? [
                {
                  id: `${agentId}_opt_pair_${chosenPartner.id}`,
                  label: `"Sincroniza suas rotas de alta velocidade com ${chosenPartner.codename}."`,
                  response: `Fechado. Com ${chosenPartner.codename} cobrindo a retaguarda, ninguém escapa.`,
                  satisfactionDelta: 9,
                  partnerAgentId: chosenPartner.id,
                  partnerCodename: chosenPartner.codename,
                  affinityBonus: 12,
                },
              ]
            : []),
        ],
      };
    }
  }

  if (agentId === 'agent_nick' && storyFlags?.trinityDeceased) {
    return {
      agentId,
      greeting:
        '*Segura a foto da mãe com os olhos vermelhos* "O laboratório no subsolo do St. Bernard... eu cheguei tarde demais. A Trinity se foi, operador. E foi tudo por causa da obsessão do meu pai..."',
      options: [
        {
          id: `${agentId}_opt_solo`,
          label: '"Sinto muito pela Trinity, Nick. Você não precisa carregar essa dor sozinho — a equipe está com você."',
          response:
            '*Respira fundo, segurando as lágrimas* "...Obrigado. Minha mãe sempre dizia que o verdadeiro capitão protege quem sobrou. Não vou deixar a equipe cair."',
          satisfactionDelta: 14,
        },
        ...(chosenPartner
          ? [
              {
                id: `${agentId}_opt_pair_${chosenPartner.id}`,
                label: `"Passa um tempo com ${chosenPartner.codename} hoje — não se isole nesse luto."`,
                response: `Você tem razão... ${chosenPartner.codename} sempre me entende. Vou conversar com eles.`,
                satisfactionDelta: 10,
                partnerAgentId: chosenPartner.id,
                partnerCodename: chosenPartner.codename,
                affinityBonus: 12,
              },
            ]
          : []),
      ],
    };
  }

  if (agentId === 'agent_eddie' && storyFlags?.generalDeparted) {
    return {
      agentId,
      greeting:
        '*Sem os fones no ouvido, encarando a cadeira vazia do Trevor* "Eu... eu passei do ponto naquela missão, operador. O Trevor foi embora por minha culpa..."',
      options: [
        {
          id: `${agentId}_opt_solo`,
          label: '"Vocês dois estavam no limite antes dessa crise, Eddie. Honre o que o General ensinou lá fora."',
          response:
            '*Coloca os fones devagar, determinado* "...Certo. Vou provar pro Trevor que consigo segurar a linha mesmo sem ele aqui."',
          satisfactionDelta: 12,
        },
        ...(chosenPartner
          ? [
              {
                id: `${agentId}_opt_pair_${chosenPartner.id}`,
                label: `"Apoie-se em ${chosenPartner.codename} neste turno — o time precisa continuar unido."`,
                response: `Fechado. Eu e ${chosenPartner.codename} vamos segurar essa bronca juntos.`,
                satisfactionDelta: 9,
                partnerAgentId: chosenPartner.id,
                partnerCodename: chosenPartner.codename,
                affinityBonus: 12,
              },
            ]
          : []),
      ],
    };
  }

  const soloOption: HeroDialogueOption = {
    id: `${agentId}_opt_solo`,
    label:
      profile?.soloOptionLabel ??
      `"Ótimo trabalho em campo, ${codename}. A VICA conta com você."`,
    response:
      profile?.soloOptionResponse ??
      'Valeu pelo reconhecimento, operador! Vou dar o meu melhor no próximo turno.',
    satisfactionDelta: profile?.soloSatDelta ?? 12,
  };

  const options: HeroDialogueOption[] = [soloOption];

  if (chosenPartner) {
    const customPair = profile?.partnerLines?.[chosenPartner.id];
    options.push({
      id: `${agentId}_opt_pair_${chosenPartner.id}`,
      label:
        partnerLabelOverride ??
        customPair?.label ??
        `"Treina uma jogada combinada com ${chosenPartner.codename} — vocês dois juntos fortalecem o time!"`,
      response:
        partnerResponseOverride ??
        customPair?.response ??
        `Boa ideia! Trabalhar mais de perto com ${chosenPartner.codename} vai nos deixar ainda mais sincronizados lá fora.`,
      satisfactionDelta: 8,
      partnerAgentId: chosenPartner.id,
      partnerCodename: chosenPartner.codename,
      affinityBonus: 12,
    });
  } else {
    options.push({
      id: `${agentId}_opt_focus`,
      label: '"Revisa os relatórios de missão para entrar ainda mais afiado amanhã."',
      response: 'Pode deixar comigo. Estarei pronto quando o alarme tocar.',
      satisfactionDelta: 10,
    });
  }

  return {
    agentId,
    greeting:
      profile?.greeting ??
      `Operador! ${codename} reportando da Base VICA. Pronto para revisar o próximo turno.`,
    options,
  };
}

/**
 * Gera falas e interações vivas durante o turno (rádio de campo, flertes Ember/Playlist,
 * papagaia do E.R.V.A.S., Cornélio tsundere, passeios pelo mapa e provocações do espião Vector!).
 */
export function generateShiftChatter(
  agents: readonly AgentState[],
  pairAffinities: Record<string, number>,
  clockMs: number,
  trigger:
    | { type: 'dispatch'; agentIds: string[]; callTitle: string }
    | { type: 'wander'; agent: AgentState; reason: string }
    | { type: 'spy_sabotage'; agent: AgentState; text: string }
    | { type: 'ambient'; randomFn: () => number },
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

  if (trigger.type === 'spy_sabotage') {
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

  if (trigger.type === 'dispatch') {
    const team = trigger.agentIds
      .map((aid) => agents.find((a) => a.id === aid))
      .filter((a): a is AgentState => Boolean(a));
    if (team.length === 0) return null;

    // Interação especial: Ember + Playlist despachados juntos!
    const eddie = team.find((a) => a.id === 'agent_eddie');
    const ember = team.find((a) => a.id === 'agent_ember');
    if (eddie && ember) {
      const aff = getPairAffinity(pairAffinities, 'agent_eddie', 'agent_ember');
      if (aff >= 45) {
        return {
          id,
          timestampMs: clockMs,
          agentId: eddie.id,
          codename: 'Playlist ⇄ Ember',
          accentColor: '#f97316',
          text: 'Ember: "Vai aguentar meu calor hoje, gatinho?" — Playlist: "Só se você dançar no meu ritmo depois do turno, Scarlet ;)"',
          kind: 'flirt',
        };
      }
      return {
        id,
        timestampMs: clockMs,
        agentId: ember.id,
        codename: 'Ember ⇄ Playlist',
        accentColor: '#f97316',
        text: 'Ember: "Tenta não babar enquanto eu esquento as coisas, Eddie." — Playlist: "E-ei!! Foca na ocorrência! *fica vermelho debaixo do fone*"',
        kind: 'flirt',
      };
    }

    const lead = team[0];
    const quickLines: Record<string, string> = {
      agent_ervas: 'E.R.V.A.S.: "Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Maya: "Ele disse que vai segurar a frente — só torce pra não ter vilã mulher!"',
      agent_cornelio: '"Não pensem que estou fazendo isso por vocês, seus heróis ridículos! Abertura de caminho pros meus 30cm!"',
      agent_espremedor: '"Beleza, hora de mostrar pra todo mundo que dedões gigantes também impõem respeito!"',
      agent_remix: '"P-pode d-deixar c-comigo, c-central! Eu tô i-indo... a-ah, enfim, tô indo!"',
      agent_focototal: '"Olhos na mira! ...Ok, um olho na mira e o outro vigiando o flanco!"',
      agent_hai: '"Oba, playground novo! Deixa o peso pesado comigo!"',
      agent_ember: '*apaga o cigarro* "Bora resolver logo isso antes que eu perca o fôlego."',
      agent_vector: lead.spyRedeemed
        ? '"Vetores alinhados. Chego lá antes de piscarem."'
        : '"Tsc... indo pra ocorrência. Não prometo seguir o protocolo de vocês."',
      agent_crow: '"Compostos da tabela periódica prontos. Iniciando incursão."',
      agent_kael: '"...A caminho. Vou manter distância curta e resolver rápido."',
      agent_reaver: '"Reaver vai ajudar humanos! Sem morder civis desta vez!"',
      agent_vladimpala: lead.isSoberForShift
        ? '"Sóbrio e letal. Vamos acabar com isso rápido."'
        : '"*Hic!* Tô indo, tô indo... alguém segura minha Skol Beats!"',
    };
    const line =
      quickLines[lead.id] ?? `"${lead.codename} a caminho de ${trigger.callTitle}!"`;
    return {
      id,
      timestampMs: clockMs,
      agentId: lead.id,
      codename: lead.codename,
      accentColor: lead.portraitPlaceholder.accentColor,
      text: line,
      kind: 'dispatch',
    };
  }

  // Ambient banter entre heróis disponíveis na base durante o turno!
  const avail = agents.filter((a) => a.availabilityStatus === 'available');
  if (avail.length === 0) return null;

  const hasEddie = avail.some((a) => a.id === 'agent_eddie');
  const hasEmber = avail.some((a) => a.id === 'agent_ember');
  if (hasEddie && hasEmber && trigger.randomFn() < 0.35) {
    const aff = getPairAffinity(pairAffinities, 'agent_eddie', 'agent_ember');
    return {
      id,
      timestampMs: clockMs,
      agentId: 'agent_ember',
      codename: 'Ember ⇄ Playlist',
      accentColor: '#f97316',
      text:
        aff >= 45
          ? 'Ember: "Tô esperando meu show particular, Eddie." — Playlist: "Reserva a primeira fila, Scarlet!"'
          : 'Ember: "Esse fone combina com você, gracinha." — Playlist: "A-ah, valeu?! *quase derruba o café*"',
      kind: 'flirt',
    };
  }

  const speaker = avail[Math.min(avail.length - 1, Math.floor(trigger.randomFn() * avail.length))];
  const ambientPool: Record<string, string> = {
    agent_cygni: 'Davey: "Monitorando os sensores..." — Tate: "Manda a gente logo, tô entediado aqui dentro!"',
    agent_sofia: '"O véu está quieto por enquanto... mas nunca dura muito."',
    agent_trevor: '"Mantenham os comunicadores abertos. Quero disciplina neste turno."',
    agent_nick: '"Se alguém precisar de cobertura, me chama no rádio!"',
    agent_eddie: '"Ajustando a playlist tática no fone... manda a próxima, chefia!"',
    agent_ervas: 'E.R.V.A.S.: "Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Maya: "Ele tá com fome e pediu biscoito!"',
    agent_cornelio: '"Hmph! Ninguém elogia meus 30cm de pura autoridade nesta base..."',
    agent_espremedor: '"Tô alongando os dedões aqui — ninguém vai rir de mim hoje."',
    agent_remix: '"A-a-aquecendo a v-voz p-pro c-caso de... ah, deixa..."',
    agent_focototal: '"Juro que acertei o alvo de dardos... quer dizer, a parede do lado."',
    agent_hai: '"Alguém quer apostar quantas toneladas eu consigo levantar hoje?"',
    agent_ember: '*tosse após tragar* "Que tédio... manda alguma briga boa logo."',
    agent_kael: '"...Tudo calmo demais. Melhor ficar atento."',
    agent_crow: '"Catalogando ligas metálicas de resposta rápida no laboratório."',
    agent_reaver: '"Reaver aprendeu a usar a cadeira sem quebrar hoje!"',
    agent_pedro: '"Se precisar rebocar alguma parede destruída, tô de prontidão, patrão!"',
    agent_headshot: '"Pela décima vez: meu codinome no rádio é MINDSET!"',
  };
  const text = ambientPool[speaker.id];
  if (!text) return null;

  return {
    id,
    timestampMs: clockMs,
    agentId: speaker.id,
    codename: speaker.codename,
    accentColor: speaker.portraitPlaceholder.accentColor,
    text,
    kind: 'banter',
  };
}
