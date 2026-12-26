export interface HeroSocialProfile {
  agentId: string;
  temperament: string;
  communicationStyle: string;
  goals: string;
  fears: string;
  values: string;
  /** 0..100: quão ambicioso/orgulhoso é quando fica no banco */
  ambition: number;
  /** Se verdadeiro, valoriza descansar quando não é escalado em vez de se frustrar */
  appreciatesRest: boolean;
  praiseStyle: 'loves_praise' | 'tsundere' | 'humble' | 'skeptical';
  conflictStyle: 'diplomatic' | 'defensive' | 'confrontational' | 'avoidant';
}

export interface VillainSocialProfile {
  bossId: string;
  ideology: string;
  temperament: string;
  tauntFirstMeet: string;
  tauntAfterVillainWin: string;
  tauntAfterHeroWin: string;
  /** Falas especiais caso o vilão reconheça um herói específico no esquadrão */
  specialHeroTaunts?: Record<string, string>;
}

const DEFAULT_HERO_SOCIAL_PROFILE: Omit<HeroSocialProfile, 'agentId'> = {
  temperament: 'Equilibrado e focado em campo',
  communicationStyle: 'Direto e colaborativo',
  goals: 'Proteger civis e conquistar respeito dentro da VICA',
  fears: 'Falhar em proteger um companheiro',
  values: 'Companheirismo e responsabilidade',
  ambition: 55,
  appreciatesRest: false,
  praiseStyle: 'humble',
  conflictStyle: 'diplomatic',
};

export const HERO_SOCIAL_PROFILES: Record<string, HeroSocialProfile> = {
  agent_nick: {
    agentId: 'agent_nick',
    temperament: 'Protetor, caloroso e focado no grupo',
    communicationStyle: 'Inspirador, estilo capitão de vestiário',
    goals: 'Manter a equipe unida e superar a sombra do pai',
    fears: 'Perder quem ama por não ser forte o bastante',
    values: 'Lealdade, família e trabalho em equipe',
    ambition: 65,
    appreciatesRest: false,
    praiseStyle: 'humble',
    conflictStyle: 'diplomatic',
  },
  agent_eddie: {
    agentId: 'agent_eddie',
    temperament: 'Caótico, espirituoso e de bom coração',
    communicationStyle: 'Descontraído, cheio de referências musicais',
    goals: 'Salvar o dia no próprio ritmo e provar seu valor ao irmão',
    fears: 'Decepcionar Trevor ou machucar amigos por imprudência',
    values: 'Liberdade, empatia e improviso',
    ambition: 60,
    appreciatesRest: false,
    praiseStyle: 'loves_praise',
    conflictStyle: 'defensive',
  },
  agent_sofia: {
    agentId: 'agent_sofia',
    temperament: 'Reservada, serena e sombria',
    communicationStyle: 'Econômica, precisa e ocasionalmente filosófica',
    goals: 'Controlar o poder da Morte para preservar vidas',
    fears: 'Ser temida ou rejeitada pela própria natureza',
    values: 'Equilíbrio, proteção silenciosa e respeito',
    ambition: 35,
    appreciatesRest: true,
    praiseStyle: 'humble',
    conflictStyle: 'avoidant',
  },
  agent_trevor: {
    agentId: 'agent_trevor',
    temperament: 'Rígido, experiente e protetor',
    communicationStyle: 'Militar, objetivo e exigente',
    goals: 'Garantir que ninguém volte num saco preto',
    fears: 'Perder Eddie por falta de disciplina em campo',
    values: 'Ordem, preparo e sacrifício',
    ambition: 50,
    appreciatesRest: false,
    praiseStyle: 'skeptical',
    conflictStyle: 'confrontational',
  },
  agent_cygni: {
    agentId: 'agent_cygni',
    temperament: 'Analítico (Davey) contrabalançado por sarcasmo (Tate)',
    communicationStyle: 'Nerd e técnico, interrompido por comentários do irmão',
    goals: 'Resolver problemas com inteligência e manter paz mental',
    fears: 'Perder o controle da própria densidade ou ficar sobrecarregado',
    values: 'Lógica, parceria e estratégia',
    ambition: 40,
    appreciatesRest: true,
    praiseStyle: 'humble',
    conflictStyle: 'avoidant',
  },
  agent_yuriko: {
    agentId: 'agent_yuriko',
    temperament: 'Fria, calculista e perfeccionista',
    communicationStyle: 'Cortante, formal e sem rodeios',
    goals: 'Neutralizar ameaças super-humanas com precisão absoluta',
    fears: 'Perder controle emocional ou depender de amadores',
    values: 'Competência, honra e controle',
    ambition: 70,
    appreciatesRest: false,
    praiseStyle: 'skeptical',
    conflictStyle: 'confrontational',
  },
  agent_ember: {
    agentId: 'agent_ember',
    temperament: 'Ácida, defensiva e intensa',
    communicationStyle: 'Sarcástica e direta; flerta para esconder vulnerabilidade',
    goals: 'Nunca se tornar igual à irmã mais velha Ashley',
    fears: 'Perder o controle do fogo e machucar quem importa',
    values: 'Autonomia, força própria e lealdade rara',
    ambition: 75,
    appreciatesRest: false,
    praiseStyle: 'tsundere',
    conflictStyle: 'confrontational',
  },
  agent_vector: {
    agentId: 'agent_vector',
    temperament: 'Frio, calculista e desesperado pela irmã',
    communicationStyle: 'Cínico e intimidador até ser redimido',
    goals: 'Resgatar sua irmã mais nova das garras da Chinorússia',
    fears: 'Falhar com a irmã e perder sua única família',
    values: 'Sobrevivência, eficácia e (após redenção) dívida de honra',
    ambition: 80,
    appreciatesRest: false,
    praiseStyle: 'skeptical',
    conflictStyle: 'confrontational',
  },
  agent_crow: {
    agentId: 'agent_crow',
    temperament: 'Disciplinada, culta e exigente',
    communicationStyle: 'Elegante, acadêmica e direta',
    goals: 'Aplicar ciência e ninjutsu no mais alto padrão',
    fears: 'Ineficiência ou fracasso por descuido alheio',
    values: 'Conhecimento, mérito e precisão',
    ambition: 68,
    appreciatesRest: false,
    praiseStyle: 'humble',
    conflictStyle: 'defensive',
  },
  agent_hai: {
    agentId: 'agent_hai',
    temperament: 'Engraçado, bem-humorado, destemido e quebra constantemente a quarta parede',
    communicationStyle:
      'Brincalhão e meta-linguístico — fala diretamente com o jogador, comenta os botões, atributos e RNG do jogo',
    goals: 'Salvar o máximo de pessoas se divertindo e arrancar risadas até de quem tá clicando na tela',
    fears: 'Ficar parado no banco sem tempo de tela enquanto o turno rola',
    values: 'Alegria, coragem, bom humor e resgate criativo',
    ambition: 62,
    appreciatesRest: false,
    praiseStyle: 'loves_praise',
    conflictStyle: 'diplomatic',
  },
  agent_reaver: {
    agentId: 'agent_reaver',
    temperament: 'Ingênuo, curioso e feroz quando ameaçado',
    communicationStyle: 'Frases curtas em terceira pessoa aprendendo empatia',
    goals: 'Entender o que significa ser humano e proteger o bando',
    fears: 'Voltar a ser apenas uma fera sem controle',
    values: 'Pertencimento, aprendizado e proteção do bando',
    ambition: 45,
    appreciatesRest: true,
    praiseStyle: 'loves_praise',
    conflictStyle: 'defensive',
  },
  agent_void: {
    agentId: 'agent_void',
    temperament: 'Orgulhoso, competitivo e impaciente',
    communicationStyle: 'Arrogante por fora, sedento por desafios reais',
    goals: 'Provar que pertence à liga principal acima de todos',
    fears: 'Ser tratado como secundário ou esquecido no banco',
    values: 'Força, mérito e reconhecimento',
    ambition: 92,
    appreciatesRest: false,
    praiseStyle: 'loves_praise',
    conflictStyle: 'confrontational',
  },
  agent_tyler: {
    agentId: 'agent_tyler',
    temperament: 'Intenso, reservado e protetor',
    communicationStyle: 'Seco, mas profundamente leal aos próximos',
    goals: 'Dominar sua magia sombria sem perder a humanidade',
    fears: 'Machucar Sam ou perder o controle',
    values: 'Proteção, disciplina e verdade',
    ambition: 65,
    appreciatesRest: false,
    praiseStyle: 'humble',
    conflictStyle: 'defensive',
  },
  agent_onfire: {
    agentId: 'agent_onfire',
    temperament: 'Empática, carismática e sensível ao clima do grupo',
    communicationStyle: 'Afetuosa e mediadora; fica chocada quando vê versões jovens dos pais Eddie e Scarlet',
    goals: 'Manter a harmonia entre os Supernovas e proteger Tyler',
    fears: 'Ver a equipe se fragmentar em brigas',
    values: 'Empatia, música e união',
    ambition: 48,
    appreciatesRest: true,
    praiseStyle: 'humble',
    conflictStyle: 'diplomatic',
  },
  agent_cyberpunk: {
    agentId: 'agent_cyberpunk',
    temperament: 'Provocativa por fora graças ao Simbionte, mas tímida e reservada para romance sério',
    communicationStyle:
      'Irônica, flertadeira com homens de boa química (especialmente Tyler), mas recua sem graça quando o papo fica sentimental',
    goals: 'Dominar as redes e controlar os impulsos do Simbionte sem se expor demais',
    fears: 'Baixar a guarda emocionalmente e se machucar',
    values: 'Liberdade, astúcia e conexão genuína (embora esconda isso)',
    ambition: 64,
    appreciatesRest: true,
    praiseStyle: 'tsundere',
    conflictStyle: 'defensive',
  },
  agent_kael: {
    agentId: 'agent_kael',
    temperament: 'Introspectivo, quieto e vigilante',
    communicationStyle: 'Poucas palavras, tom contido',
    goals: 'Controlar o sangue volátil e nunca virar como o pai',
    fears: 'Decepcionar a mãe ou despertar violência descontrolada',
    values: 'Autocontrole, proteção silenciosa e calma',
    ambition: 38,
    appreciatesRest: true,
    praiseStyle: 'humble',
    conflictStyle: 'avoidant',
  },
  agent_cornelio: {
    agentId: 'agent_cornelio',
    temperament: 'Orgulhoso, raivoso e completamente tsundere',
    communicationStyle: 'Exaltado, nega gostar de elogios mas derrete por dentro',
    goals: 'Ser temido e bajulado apesar dos 30cm',
    fears: 'Ser ignorado ou tratado como mascote',
    values: 'Respeito, ego e autoridade',
    ambition: 88,
    appreciatesRest: false,
    praiseStyle: 'tsundere',
    conflictStyle: 'confrontational',
  },
  agent_espremedor: {
    agentId: 'agent_espremedor',
    temperament: 'Descolado, bem-humorado e carente de respeito',
    communicationStyle: 'Brincalhão, mas sensível a piadas sobre seu poder',
    goals: 'Ser levado a sério como um herói de verdade',
    fears: 'Virar motivo de piada de novo diante de um vilão',
    values: 'Respeito, amizade e superação',
    ambition: 72,
    appreciatesRest: false,
    praiseStyle: 'loves_praise',
    conflictStyle: 'defensive',
  },
  agent_pedro: {
    agentId: 'agent_pedro',
    temperament: 'Humilde, trabalhador e gente fina',
    communicationStyle: 'Simples, caloroso e solidário',
    goals: 'Ser reconhecido pelo trabalho duro e ajudar quem sofre',
    fears: 'Ser descartado de novo como no antigo emprego',
    values: 'Dignidade, esforço e solidariedade',
    ambition: 42,
    appreciatesRest: true,
    praiseStyle: 'loves_praise',
    conflictStyle: 'diplomatic',
  },
  agent_headshot: {
    agentId: 'agent_headshot',
    temperament: 'Inteligente, ansioso e cansado de bullying',
    communicationStyle: 'Tático, mas defensivo sobre seu nome "Mindset"',
    goals: 'Ser chamado de Mindset e provar sua genialidade',
    fears: 'Continuar sendo o alvo das piadas da equipe',
    values: 'Intelecto, respeito e justiça',
    ambition: 64,
    appreciatesRest: false,
    praiseStyle: 'loves_praise',
    conflictStyle: 'defensive',
  },
  agent_remix: {
    agentId: 'agent_remix',
    temperament: 'Esforçada, tímida e facilmente frustrada com a própria gagueira',
    communicationStyle: 'Começa frases animada, gagueja e desiste antes de terminar, sempre deixando o fim incompleto',
    goals: 'Conseguir completar uma frase inteira sem desistir no meio',
    fears: 'Travarem a conversa ou rirem dela quando ela desiste no meio da frase',
    values: 'Paciência, acolhimento e persistência',
    ambition: 50,
    appreciatesRest: false,
    praiseStyle: 'humble',
    conflictStyle: 'avoidant',
  },
  agent_ervas: {
    agentId: 'agent_ervas',
    temperament: 'Gentil, fortão e apavorado perto de mulheres',
    communicationStyle: 'Repete apenas seu nome completo; sua papagaia telepata Maya traduz tudo',
    goals: 'Proteger os amigos sem precisar falar com mulheres',
    fears: 'Qualquer mulher chegando perto',
    values: 'Amizade, lealdade e biscoitos para a Maya',
    ambition: 30,
    appreciatesRest: true,
    praiseStyle: 'humble',
    conflictStyle: 'avoidant',
  },
  agent_vladimpala: {
    agentId: 'agent_vladimpala',
    temperament: 'Caótico, entediado e dependente de Skol Beats',
    communicationStyle: 'Arrastado quando bêbado, aristocrático quando sóbrio',
    goals: 'Ficar em paz com sua bebida sem precisar tomar sangue',
    fears: 'Perder a autonomia para a sede vampírica',
    values: 'Liberdade, prazer e noites tranquilas',
    ambition: 25,
    appreciatesRest: true,
    praiseStyle: 'skeptical',
    conflictStyle: 'avoidant',
  },
};

export function getHeroSocialProfile(agentId: string): HeroSocialProfile {
  return (
    HERO_SOCIAL_PROFILES[agentId] ?? {
      agentId,
      ...DEFAULT_HERO_SOCIAL_PROFILE,
    }
  );
}

export const VILLAIN_SOCIAL_PROFILES: Record<string, VillainSocialProfile> = {
  boss_jake: {
    bossId: 'boss_jake',
    ideology: 'Poder bruto para quem sempre foi ignorado nas ruas',
    temperament: 'Impulsivo, elétrico e provocador',
    tauntFirstMeet:
      'Jake: "A VICA mandou os cachorrinhos de coleira? Vamos ver quanto tempo vocês aguentam 50 mil volts nas Províncias Unidas!"',
    tauntAfterVillainWin:
      'Jake: "Hahaha! Voltaram pra levar outro choque? Da última vez vocês caíram rápido demais!"',
    tauntAfterHeroWin:
      'Jake: "Dessa vez eu não vou subestimar vocês. Vou fritar cada circuito dessa equipe!"',
    specialHeroTaunts: {
      agent_eddie: 'Jake: "Fones de ouvido no meio de uma tempestade elétrica, garoto? Que ideia brilhante!"',
      agent_zap:
        'Jake: "Espera... Zero?! Você herdou a minha faísca, sobrinho-neto? Vem mostrar pro seu tio-avô do que você é feito!"',
      agent_mistshot:
        'Jake: "Artemis... nunca imaginei encarar minha sobrinha-neta fardada pela VICA! Seu gelo não segura meus raios!"',
    },
  },
  boss_labareda: {
    bossId: 'boss_labareda',
    ideology: 'Queimar o passado inteiro até não sobrar controle algum sobre ela',
    temperament: 'Explosiva, amarga e territorial',
    tauntFirstMeet:
      'Labareda: "Mais agentes achando que podem apagar o que eu sou. Cheguem perto e virem cinzas!"',
    tauntAfterVillainWin:
      'Labareda: "Não aprenderam com as queimaduras da última vez? Sumam da minha frente!"',
    tauntAfterHeroWin:
      'Labareda: "Vocês podem ter me derrubado antes, mas minhas chamas sempre voltam mais quentes!"',
    specialHeroTaunts: {
      agent_ember:
        'Labareda (Ashley Del Carmo): "Eu avisei pra ficar longe da VICA, Scarlet! Você nunca soube o que eu tive que suportar!"',
    },
  },
  boss_marshall: {
    bossId: 'boss_marshall',
    ideology: 'Fazer qualquer sacrifício para salvar Trinity, custe o que custar ao mundo',
    temperament: 'Autoritário, desesperado e imponente',
    tauntFirstMeet:
      'Marshall Rossi: "Ninguém interrompe meus testes no subsolo do St. Bernard! Se querem passar, aguentem o peso da minha gravidade!"',
    tauntAfterVillainWin:
      'Marshall Rossi: "Eu já derrubei vocês uma vez. O tempo da Trinity está acabando — saiam do meu caminho!"',
    tauntAfterHeroWin:
      'Marshall Rossi: "Mesmo derrotado, eu nunca vou parar de tentar salvar a mãe do Nick!"',
    specialHeroTaunts: {
      agent_nick:
        'Marshall Rossi: "Nick... olhe pra sua mãe ali na câmara! A doença está levando a Trinity! Tudo que eu construí aqui sob o St. Bernard é pra mantê-la viva!"',
      agent_void:
        'Marshall Rossi: "Adam... até você se voltou contra o seu próprio pai? Você carrega o meu sangue gravitacional — saia do caminho!"',
    },
  },
  boss_reaver: {
    bossId: 'boss_reaver',
    ideology: 'Instinto puro de adaptação, caça e sobrevivência',
    temperament: 'Selvagem e territorial como boss; curioso quando contido',
    tauntFirstMeet:
      'Reaver: "*SIBILO METÁLICO* ...Presas novas. DNA forte. A caçada começa!"',
    tauntAfterVillainWin:
      'Reaver: "*Rugido grave* ...Presas feridas voltaram! Carapaça já lembra o cheiro de vocês!"',
    tauntAfterHeroWin:
      'Reaver: "*Inclina a cabeça, cauda em alerta* ...Os fortes voltaram. Testar força de novo!"',
    specialHeroTaunts: {
      agent_eddie:
        'Reaver: "*Olhos fixos em Playlist* ...O rápido da floresta... gosto do som dele!"',
      agent_kael:
        'Reaver: "*Sibilo cortado ao farejar o ar* ...Esse sangue tóxico... igual ao de Reaver... você é... filhote de Reaver?!"',
    },
  },
  boss_yuriko: {
    bossId: 'boss_yuriko',
    ideology: 'Super-humanos sem controle são uma bomba-relógio que precisa ser neutralizada',
    temperament: 'Fria, cirúrgica e implacável',
    tauntFirstMeet:
      'Yatagarasu: "Esquadrão Skyfall. Meus dardos anti-super vão provar quem vocês realmente são sem suas muletas genéticas."',
    tauntAfterVillainWin:
      'Yatagarasu: "Previsíveis. Da última vez bastaram três movimentos — espero que tenham treinado."',
    tauntAfterHeroWin:
      'Yatagarasu: "Reconheço a evolução tática de vocês. Mostrem se não foi sorte."',
    specialHeroTaunts: {
      agent_trevor:
        'Yatagarasu: "Um humano sem poderes liderando metas... você é o único aqui que merece cautela, General."',
    },
  },
  boss_dinamite: {
    bossId: 'boss_dinamite',
    ideology: 'Disciplina de guerra e explosivos para dominar a Zona Leste',
    temperament: 'Calculista (irmão velho) e eufórico (irmão novo)',
    tauntFirstMeet:
      'Irmãos Dinamite: "Perímetro minado, maninho! Vamos ver se os novatos da VICA passam da primeira carga!"',
    tauntAfterVillainWin:
      'Irmãos Dinamite: "Já explodimos vocês uma vez na Zona Leste — querem replay?"',
    tauntAfterHeroWin:
      'Irmãos Dinamite: "Dessa vez mudamos o plano de detonação. Cuidado onde pisam!"',
  },
  boss_videogamer: {
    bossId: 'boss_videogamer',
    ideology: 'O mundo real é chato — tudo fica melhor quando vira uma fase sob seu controle',
    temperament: 'Impulsivo, zombeteiro e competitivo',
    tauntFirstMeet:
      'Video Gamer: "Bem-vindos à Fase Final do Shopping! Quatro players? Bora ver quantas vidas vocês têm!"',
    tauntAfterVillainWin:
      'Video Gamer: "INSERT COIN! Haha, dei Game Over em vocês antes e vou dar de novo!"',
    tauntAfterHeroWin:
      'Video Gamer: "Patch novo instalado! Sem speedrun contra mim hoje!"',
  },
  boss_toni: {
    bossId: 'boss_toni',
    ideology: 'Distribuir poder pelo caos e controlar mentes fracas pelo medo e ambição',
    temperament: 'Teatral, manipulador e impiedoso',
    tauntFirstMeet:
      'Toni Maluco: "A plateia chegou! Seus brinquedinhos da VICA não suportam o calor dos meus Despertadores!"',
    tauntAfterVillainWin:
      'Toni Maluco: "Voltaram pro espetáculo depois daquela surra? Adoro heróis teimosos!"',
    tauntAfterHeroWin:
      'Toni Maluco: "Acha mesmo que apagou minha chama? Agora o calor é pessoal!"',
  },
};

export function getVillainSocialProfile(bossId: string): VillainSocialProfile {
  return (
    VILLAIN_SOCIAL_PROFILES[bossId] ?? {
      bossId,
      ideology: 'Impor sua vontade sobre a cidade',
      temperament: 'Hostil e determinado',
      tauntFirstMeet: 'O alvo hostil analisa o esquadrão da VICA e se prepara para atacar!',
      tauntAfterVillainWin: '"Voltaram depois da última derrota? Isso vai acabar do mesmo jeito!"',
      tauntAfterHeroWin: '"Desta vez não vou facilitar para vocês!"',
    }
  );
}
