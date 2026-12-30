import type {
  AgentState,
  HeroPairRelation,
  RomanceStage,
} from '../models/types';
import {
  computeRomanceStage,
  evaluateRomanceEligibility,
  getCanonicalFamilyBond,
  getRomanceRejectionLine,
} from './RomanceService';
import { g } from './social/PronounHelper';

export type PairDialogueContext = 'radio' | 'dispatch' | 'break';

export interface PairDialogueLine {
  speakerId: string;
  speakerName: string;
  accentColor: string;
  text: string;
}

export interface PairDialogueResult {
  title: string;
  badge: string;
  kind: 'romance' | 'flirt' | 'social' | 'banter' | 'conflict';
  lines: PairDialogueLine[];
}

interface HeroVoicePack {
  datingOpen: (partner: string, target: AgentState) => string;
  datingReply: (partner: string, target: AgentState) => string;
  sparkOpen: (partner: string, target: AgentState) => string;
  sparkReply: (partner: string, target: AgentState) => string;
  friendOpen: (partner: string, target: AgentState) => string;
  friendReply: (partner: string, target: AgentState) => string;
  rivalOpen: (partner: string, target: AgentState) => string;
  rivalReply: (partner: string, target: AgentState) => string;
  dispatchDating: (partner: string, call: string, target: AgentState) => string;
  dispatchSpark: (partner: string, call: string, target: AgentState) => string;
}

const VOICE_PACKS: Record<string, HeroVoicePack> = {
  agent_eddie: {
    datingOpen: (p) => `"Ei ${p}, montei uma playlist secreta só pra gente escutar quando o turno fechar — promete que não vai rir do nome das faixas?"`,
    datingReply: (p) => `"Haha, comigo você nunca precisa baixar o volume, ${p}. Do seu lado até o pior turno parece show principal."`,
    sparkOpen: (p) => `"O-opa, ${p}... tava ajustando meus fones aqui e acabei perdendo o compasso olhando pra você. Quer dividir um café depois?"`,
    sparkReply: (p) => `"E-ei, para de me olhar desse jeito, ${p}, que eu erro a frequência sonora! *fica vermelho atrás do fone*"`,
    friendOpen: (p) => `"Aê ${p}! Com você fechando o flanco hoje eu até coloquei a batida mais animada no fone — parceria 10/10!"`,
    friendReply: (p) => `"Tamo junto demais, ${p}! Se o operador botar a gente na mesma rota de novo, é vitória na certa."`,
    rivalOpen: (p) => `"Olha, ${p}, eu tento levar na esportiva, mas você tá fora de ritmo comigo desde o último turno!"`,
    rivalReply: (p) => `"Relaxa aí, ${p} — se você parar de atravessar minha batida, a gente fecha o serviço sem drama."`,
    dispatchDating: (p, c) => `"Fica na minha frequência em ${c}, ${p} — hoje eu cubro cada passo seu ;)"`,
    dispatchSpark: (p, c) => `"Aposto um café que a gente fecha ${c} em tempo recorde, ${p}!"`,
  },
  agent_nick: {
    datingOpen: (p) => `"Sei que a rotina da VICA é pesada, ${p}, mas saber que eu volto pra base com você muda tudo pra mim."`,
    datingReply: (p) => `"Eu sempre vou estar lá pra segurar a linha por você, ${p}. Capitão não larga quem ama."`,
    sparkOpen: (p) => `"Ei ${p}... eu percebi que fico bem mais confiante quando tô escalado contigo. Será que a gente podia conversar sem rádio depois?"`,
    sparkReply: (p) => `"Haha, você me deixou sem jeito agora, ${p}... mas fico feliz demais de ouvir isso."`,
    friendOpen: (p) => `"Você mandou muito bem ultimamente, ${p}! É uma honra dividir o vestiário e o campo com alguém tão confiável."`,
    friendReply: (p, t) => `"Com ${g(t, 'um parceiro', 'uma parceira')} como você no time, ${p}, eu confio de olhos fechados em qualquer jogada!"`,
    rivalOpen: (p, t) => `"${p}, eu tento ser paciente como capitão, mas você precisa começar a jogar pelo time e não só por si ${g(t, 'mesmo', 'mesma', { situation: 'tense' })}."`,
    rivalReply: (p) => `"Se você quer me provar errado, ${p}, faz isso resolvendo ocorrência — não discutindo no corredor."`,
    dispatchDating: (p, c) => `"Cubro cada centímetro das suas costas em ${c}, ${p}. Vamos voltar inteiros."`,
    dispatchSpark: (p, c, t) => `"Vamos resolver ${c} lado a lado, ${p} — não se arrisca ${g(t, 'sozinho', 'sozinha', { situation: 'combat' })}, hein!"`,
  },
  agent_sofia: {
    datingOpen: (p) => `"...A morte costuma me cercar de silêncio frio, ${p}. Mas quando você fica perto, o mundo volta a ter calor."`,
    datingReply: (p) => `*sorri discretamente sob a máscara* "...Não vou deixar nada te ferir, ${p}. Nem que eu tenha que barganhar com as sombras."`,
    sparkOpen: (p) => `"...Você não recua quando sente minha aura, ${p}. Isso... significa mais do que consigo colocar em palavras."`,
    sparkReply: (p) => `"...Obrigada por falar comigo sem medo, ${p}. Talvez... possamos ficar um pouco mais aqui em silêncio."`,
    friendOpen: (p) => `"...Sua presença equilibra a equipe, ${p}. Se cair em campo, eu estarei lá para fechar suas feridas."`,
    friendReply: (p) => `"...Confio na sua palavra, ${p}. Poucos aqui merecem esse crédito."`,
    rivalOpen: (p) => `"...Você faz barulho demais para quem ainda não entende o peso real da morte, ${p}."`,
    rivalReply: (p) => `"...Guarde essa arrogância, ${p}. No fim, todos precisam de alguém que os salve."`,
    dispatchDating: (p, c) => `"...Fique perto da minha sombra em ${c}, ${p}. Ninguém vai tocar em você."`,
    dispatchSpark: (p, c) => `"...Vamos a ${c}, ${p}. Eu protejo seu flanco."`,
  },
  agent_yuriko: {
    datingOpen: (p) => `"...Treinei a vida inteira para nunca ter pontos fracos, ${p}. Você é a única exceção que eu aceito."`,
    datingReply: (p, t) => `*abaixa a máscara por um segundo* "...Fique ${g(t, 'vivo', 'viva', { situation: 'romantic' })}, ${p}. Não me obrigue a perder o controle por sua causa."`,
    sparkOpen: (p) => `"...Sua leitura tática tem melhorado, ${p}. ...Se quiser treinar movimentação silenciosa comigo depois do turno, eu libero minha agenda."`,
    sparkReply: (p) => `*desvia o olhar por uma fração de segundo* "...Não interprete errado, ${p}. Eu apenas... respeito sua presença."`,
    friendOpen: (p) => `"Você é eficiente e não atrapalha minha linha de ataque, ${p}. Na minha avaliação, isso é o mais alto elogio."`,
    friendReply: (p) => `"Bom trabalho, ${p}. Quando o time executa com essa precisão, a missão acaba rápido."`,
    rivalOpen: (p) => `"Sua falta de disciplina põe toda a operação em risco, ${p}. Corrija isso antes do próximo turno."`,
    rivalReply: (p) => `"Não confunda minha calma com tolerância, ${p}. Fique fora do meu caminho."`,
    dispatchDating: (p, c) => `"...Eu neutralizo qualquer ameaça em ${c} antes que encostem em você, ${p}."`,
    dispatchSpark: (p, c) => `"...Mantenha-se perto da minha linha em ${c}, ${p}. Não se arrisque à toa."`,
  },
  agent_trevor: {
    datingOpen: (p) => `"Tiro os óculos escuros pra poucos, ${p}. Depois de tantos anos de serviço, não achei que encontraria alguém que me fizesse baixar a guarda assim."`,
    datingReply: (p) => `"Protocolo nenhum me ensinou a lidar com o que sinto por você, ${p} — mas pode apostar que eu cuido da gente com o mesmo rigor."`,
    sparkOpen: (p) => `"Você tem mais fibra do que metade dos recrutas que já treinei, ${p}. ...Aceitaria um café fora do expediente militar?"`,
    sparkReply: (p) => `"Hmph... você sabe exatamente como quebrar minha postura séria, ${p}. Conversamos depois do debriefing."`,
    friendOpen: (p) => `"Excelente conduta em campo, ${p}. Com agentes desse nível, a VICA dorme tranquila."`,
    friendReply: (p) => `"Afirmativo, ${p}. É um alívio operar ao lado de alguém que entende cadeia de comando e lealdade."`,
    rivalOpen: (p) => `"Você age por impulso e ignora o básico de segurança, ${p}. No exército você não durava uma semana!"`,
    rivalReply: (p) => `"Chega de desculpas, ${p}. Quando aprender disciplina, voltamos a conversar."`,
    dispatchDating: (p, c) => `"Formação fechada em ${c}, ${p}. Quero você de volta à base sem um arranhão — isso é uma ordem pessoal."`,
    dispatchSpark: (p, c, t) => `"Atenção em ${c}, ${p}. Fique na minha cobertura — vou garantir que saia ${g(t, 'ileso', 'ilesa', { situation: 'combat' })}."`,
  },
  agent_cygni: {
    datingOpen: (p) => `Davey: "Ei ${p}, nem precisei rodar algoritmo pra saber que eu sou completamente caidinho por você..." — Tate: "Finalmente ele falou sem gaguejar!"`,
    datingReply: (p) => `Davey: "Você me faz sentir leve como fase fantasma, ${p}!" — Tate: "Que brega, Davey! Mas eu aprovo o casal 100%!"`,
    sparkOpen: (p) => `Davey: "O-oi ${p}, eu preparei uns dados do setor e... bem, queria saber se você quer jogar alguma coisa comigo depois?" — Tate: "Ele tá nervosão, ajuda o meu irmão aí, ${p}!"`,
    sparkReply: (p) => `Davey: "S-sério?! Fico super feliz, ${p}!" — Tate: "Aí sim! Já posso ir escolhendo a trilha romântica aqui na cabeça dele!"`,
    friendOpen: (p) => `Davey: "Nossa sintonia tática subiu absurdamente, ${p}!" — Tate: "É isso aí, melhor dupla de campo e de videogame da VICA!"`,
    friendReply: (p) => `Davey: "Valeu demais pela confiança, ${p}!" — Tate: "Quando quiser atravessar uma parede juntos, só chamar!"`,
    rivalOpen: (p) => `Davey: "Os números não mentem, ${p} — sua abordagem tá gerando atrito à toa!" — Tate: "É, baixa essa bola aí que a gente viu tudo!"`,
    rivalReply: (p) => `Davey: "Não vou aumentar minha densidade só pra aguentar seu mau humor, ${p}." — Tate: "Fala mesmo, Davey!"`,
    dispatchDating: (p, c) => `Davey: "Deixa que eu seguro o impacto pesado em ${c} por você, ${p}!" — Tate: "Olha o romance no meio da crise!"`,
    dispatchSpark: (p, c) => `Davey: "Tô colado em você em ${c}, ${p}!" — Tate: "Vai que é sua, irmãozinho!"`,
  },
  agent_ember: {
    datingOpen: (p) => `*apaga o cigarro com um sorriso de canto* "Não se acostuma, ${p}, mas você é a única pessoa nessa base que consegue derreter esse meu mau humor."`,
    datingReply: (p) => `"Tsc... fala baixo que eu ainda tenho reputação de durona, ${p}. *segura sua mão de leve* Mas sim, eu tô completamente na sua."`,
    sparkOpen: (p) => `"Olha só, ${p}... até que você aguenta bem o meu calor sem choramingar. Quer dar uma volta fora dessa base depois?"`,
    sparkReply: (p, t) => `"Hmph, ${g(t, 'corajoso', 'corajosa', { situation: 'romantic' })} você dando em cima de mim assim, ${p}... sorte sua que eu gostei."`,
    friendOpen: (p) => `"Não vou fazer discurso meloso, ${p}, mas você ganhou meu respeito de verdade. Baita parceria."`,
    friendReply: (p) => `"Se alguém mexer com você lá fora, ${p}, eu aumento a temperatura do quarteirão inteiro."`,
    rivalOpen: (p) => `"Você não sabe pelo que eu já passei pra ficar me dando lição de moral, ${p}. Sai da minha frente antes que eu esquente."`,
    rivalReply: (p) => `"Poupa seu fôlego, ${p}. Não tenho paciência pra gente metida a certinha."`,
    dispatchDating: (p, c) => `"Cola em mim em ${c}, ${p} — ninguém encosta no que é meu."`,
    dispatchSpark: (p, c) => `"Vamos ver se você acompanha minha temperatura em ${c}, ${p} ;)"`,
  },
  agent_hai: {
    datingOpen: (p) => `"Ei ${p}, eu posso zerar o peso de um prédio inteiro, mas perto de você meu coração fica pesando dez toneladas! (E ei, jogador, olha que casal lindo você montou!)"`,
    datingReply: (p) => `"Haha, eu prometo não quebrar a quarta parede durante o nosso jantar hoje, ${p} — só o peso da gravidade mesmo!"`,
    sparkOpen: (p) => `"Ô ${p}, será que o roteirista liberou rota romântica pra gente? Porque eu tô super a fim de descobrir depois do turno!"`,
    sparkReply: (p) => `"Opa!! Senti a barra de afinidade piscando rosa aqui, ${p}! Me chama pra um café depois que o relógio parar!"`,
    friendOpen: (p) => `"Aê ${p}! Com a gente jogando junto nesse nível, nem o boss final segura o nosso combo!"`,
    friendReply: (p) => `"Parceria de ouro, ${p}! Se a gente continuar assim, o jogador vai dar print na nossa ficha!"`,
    rivalOpen: (p) => `"Ih ${p}, tá levando o jogo sério demais! Relaxa um pouco antes que a barra de ressentimento estoure!"`,
    rivalReply: (p) => `"Calma lá, ${p}, não precisa deixar o clima pesado — já basta eu manipulando a massa das coisas por aqui!"`,
    dispatchDating: (p, c) => `"Bora brilhar em ${c}, amor! ${p}, eu deixo os obstáculos leves que nem pena pra você!"`,
    dispatchSpark: (p, c) => `"Eu e ${p} em ${c}?! O chat vai à loucura — deixa que eu te dou cobertura!"`,
  },
  agent_crow: {
    datingOpen: (p) => `*entrega um pequeno cristal recém-sintetizado* "Calculei a estrutura molecular perfeita para combinar com você, ${p}. É o meu jeito de dizer que te amo."`,
    datingReply: (p) => `*cora levemente, mantendo a postura elegante* "Com você por perto, ${p}, até a minha disciplina europeia perde a rigidez."`,
    sparkOpen: (p, t) => `"${p}... sintetizei um chá especial no laboratório. Se não estiver ${g(t, 'ocupado', 'ocupada', { situation: 'romantic' })} depois do turno, eu... gostaria da sua companhia."`,
    sparkReply: (p, t) => `*ajeita a gola do uniforme, discretamente corada* "Você é muito ${g(t, 'direto', 'direta', { situation: 'romantic' })}, ${p}... mas não vou negar que gostei."`,
    friendOpen: (p) => `"Nossa coordenação química em campo atingiu excelência, ${p}. É raro encontrar tamanha confiabilidade."`,
    friendReply: (p) => `"Obrigada pela precisão, ${p}. Sempre posso contar com a sua cobertura."`,
    rivalOpen: (p) => `"Sua abordagem é caótica e desperdiça recursos, ${p}. Precisamos de método, não improviso."`,
    rivalReply: (p) => `"Discordo completamente da sua postura, ${p}. Mantenha a distância até organizar suas ideias."`,
    dispatchDating: (p, c, t) => `"Sintetizo qualquer escudo que você precisar em ${c}, ${p}. Fique ${g(t, 'seguro', 'segura', { situation: 'combat' })} comigo."`,
    dispatchSpark: (p, c) => `"Estarei monitorando cada elemento ao seu redor em ${c}, ${p}."`,
  },
  agent_vector: {
    datingOpen: (p) => `"Já atravessei meio continente sem confiar em uma única alma, ${p}. Você foi a única pessoa que conseguiu acompanhar meus vetores e ficar."`,
    datingReply: (p) => `*sorriso raro e sincero* "Se alguém tentar te machucar, ${p}, eu inverto a física inteira contra eles."`,
    sparkOpen: (p) => `"Engraçado... eu costumava fugir de todo mundo, ${p}, mas com você eu diminuo a velocidade de propósito."`,
    sparkReply: (p) => `"Tsc... não espalha na base, ${p}, mas você conseguiu desarmar minha guarda melhor que qualquer agente."`,
    friendOpen: (p) => `"Você não me julgou pelo meu passado, ${p}. Eu não esqueço quem estende a mão de verdade."`,
    friendReply: (p) => `"Boa coordenação, ${p}. Em alta velocidade, só confio em quem pensa rápido como você."`,
    rivalOpen: (p) => `"Sai do meu vetor, ${p}. Se você me atrasar de novo, eu te deixo comendo poeira."`,
    rivalReply: (p) => `"Não testa minha paciência, ${p}. Eu não tenho tempo pra teatro de herói."`,
    dispatchDating: (p, c) => `"Vou abrir caminho em velocidade máxima em ${c} só pra você passar limpo, ${p}."`,
    dispatchSpark: (p, c) => `"Tenta acompanhar meu ritmo em ${c}, ${p} — prometo esperar por você."`,
  },
  agent_reaver: {
    datingOpen: (p) => `*abaixa as garras e encosta a testa de leve* "Reaver não entendia o que humanos chamam de amor... até ${p}. Coração de Reaver bate forte só por ${p}."`,
    datingReply: (p) => `"Reaver protege ${p} acima de tudo no planeta! Nenhuma presa ou monstro encosta em ${p}!"`,
    sparkOpen: (p) => `"${p} tem cheiro bom... cheiro de paz. Reaver gosta de sentar perto de ${p} e aprender a ser humano."`,
    sparkReply: (p) => `*cauda balança animada* "Sério que ${p} gosta de Reaver?! Reaver vai se comportar muito bem hoje!"`,
    friendOpen: (p) => `"${p} é do bando de Reaver! Reaver confia em ${p} para caçar ameaças juntos!"`,
    friendReply: (p) => `"Reaver aprendeu muito observando ${p}! Bando forte nunca cai!"`,
    rivalOpen: (p) => `"Grrr... ${p} cheira a provocação! Reaver tenta se controlar, mas ${p} testa a carapaça de Reaver!"`,
    rivalReply: (p) => `"Reaver não vai morder ${p} porque o Operador mandou... mas Reaver está de olho!"`,
    dispatchDating: (p, c) => `"Reaver vai na frente em ${c} para nada arranhar ${p}!"`,
    dispatchSpark: (p, c) => `"Reaver fica pertinho de ${p} em ${c}!"`,
  },
  agent_tyler: {
    datingOpen: (p) => `"...Eu sempre achei que minha magia negra só servia pra afastar todo mundo, ${p}. Obrigado por não fugir — eu te protejo com a minha vida."`,
    datingReply: (p) => `*abaixa a espada e suaviza o olhar* "...Fica perto de mim, ${p}. Você é a única coisa de verdade que eu tenho aqui."`,
    sparkOpen: (p) => `"...Ei, ${p}. Você não fala besteira como os outros. ...Se quiser treinar ou só ficar em silêncio depois do turno, tô por aqui."`,
    sparkReply: (p) => `"...Tsc. Não sorri assim que eu perco a concentração, ${p}."`,
    friendOpen: (p) => `"...Você segura a ponta sem reclamar, ${p}. Respeito quem luta de verdade."`,
    friendReply: (p) => `"...Boa cobertura, ${p}. Com você na retaguarda eu consigo ir com tudo."`,
    rivalOpen: (p) => `"Para de entrar na minha linha de corte, ${p}. Não preciso de babá nem de sermão."`,
    rivalReply: (p) => `"Fala menos e luta mais, ${p}. Você só atrapalha quando abre a boca."`,
    dispatchDating: (p, c) => `"...Fica atrás da minha lâmina em ${c}, ${p}. Eu não deixo nada chegar perto."`,
    dispatchSpark: (p, c) => `"...Vamos logo pra ${c}, ${p}. Não vacila lá fora."`,
  },
  agent_onfire: {
    datingOpen: (p) => `"Compus uma melodia nova no violino pensando em você, ${p}... quando a gente tá junto, minhas chamas ficam quentinhas em vez de queimar!"`,
    datingReply: (p) => `"Ai, ${p}, você sempre sabe exatamente o que dizer pra me fazer sorrir! Amo lutar ao seu lado."`,
    sparkOpen: (p) => `"Ei ${p}, adorei o jeito que você me deu apoio hoje! Quer ouvir eu tocar um pouco no terraço depois do turno?"`,
    sparkReply: (p) => `"Hehe, fiquei até sem graça agora, ${p}! Claro que eu topo sair depois!"`,
    friendOpen: (p) => `"Nossa equipe fica muito mais leve com você aqui, ${p}! Obrigada por ser tão incrível!"`,
    friendReply: (p) => `"Sempre que precisar de apoio ou de uma música pra animar, ${p}, pode contar comigo!"`,
    rivalOpen: (p) => `"Olha, ${p}, eu tento manter a paz, mas você tá pegando pesado demais com todo mundo!"`,
    rivalReply: (p) => `"Não adianta gritar comigo, ${p} — a gente precisa conversar com respeito!"`,
    dispatchDating: (p, c) => `"Vou iluminar todo o caminho pra você em ${c}, ${p}! Vamos arrasar juntos!"`,
    dispatchSpark: (p, c) => `"Oba, eu e ${p} em ${c}! Vamos fazer um dueto inesquecível!"`,
  },
  agent_antonella: {
    datingOpen: (p) => `"Meu bem, os holofotes podem brilhar o quanto quiserem, mas o único aplauso que eu quero hoje é o seu, ${p}!"`,
    datingReply: (p) => `"Aiii, ${p}, você transforma até a base da VICA num tapete vermelho! Vem cá, meu par perfeito!"`,
    sparkOpen: (p) => `"Olha só que charme, ${p}... a gente tem uma química de palco absurda! Que tal um jantar VIP depois do turno?"`,
    sparkReply: (p) => `"Haha, sabia que você não resistiria ao meu brilho, ${p}! Vamos ver onde esse clima vai dar ;)"`,
    friendOpen: (p) => `"Arrasamos demais juntos, ${p}! Dupla de milhões — o público ia amar ver a gente em ação!"`,
    friendReply: (p) => `"Adoro trabalhar com quem tem presença, ${p}! Seguimos brilhando!"`,
    rivalOpen: (p) => `"Com licença, ${p}, mas você tá roubando minha luz e ainda fazendo feio no processo!"`,
    rivalReply: (p) => `"Afff, quanta falta de elegância, ${p}. Melhore!"`,
    dispatchDating: (p, c) => `"Vamos dar um show juntos em ${c}, meu amor! ${p}, deixa o drama comigo!"`,
    dispatchSpark: (p, c) => `"Eu e ${p} dividindo o palco em ${c}? Prometo não ofuscar você... muito!"`,
  },
  agent_cyberpunk: {
    datingOpen: (p) => `[Avatar sorri corado no monitor] "Ei ${p}... desliguei o modo troll e a ironia toda. Eu... realmente gosto muito de você de verdade, sabia?"`,
    datingReply: (p) => `"N-não fala tão carinhoso assim que meu firewall emocional trava inteiro, ${p}! *coração pixelado na tela*"`,
    sparkOpen: (p) => `"Hihi, ${p}~ Não sei o que acontece, mas toda vez que você passa na câmera eu perco a pose... que tal um chat privado?"`,
    sparkReply: (p) => `"E-ei!! Eu tava só provocando, não esperava você corresponder tão sério, ${p}! *avatar se esconde atrás do monitor*"`,
    friendOpen: (p) => `"Já te dei acesso admin nos meus servidores, ${p} — parabéns, você é oficialmente VIP da Cyberpunk!"`,
    friendReply: (p) => `"Haha, parceria hacker 100%, ${p}! Qualquer câmera ou porta trancada, é só me chamar!"`,
    rivalOpen: (p) => `"Vou vazar seus momentos mais vergonhosos do treino no telão da base se continuar me enchendo, ${p}!"`,
    rivalReply: (p, t) => `"Tsc, que ${g(t, 'cara chato', 'garota chata', { situation: 'tense' })}! ${g(t, 'Bloqueado', 'Bloqueada', { situation: 'tense' })} no meu chat por 5 minutos, ${p}!"`,
    dispatchDating: (p, c) => `"Já hackeei todas as rotas de ${c} pra você passar sem perigo, ${p} ❤️"`,
    dispatchSpark: (p, c) => `"Tô de olho em você pelas câmeras de ${c}, ${p}~ Faz bonito pra mim!"`,
  },
  agent_void: {
    datingOpen: (p) => `"Eu nunca me ajoelho pra ninguém, ${p} — mas por você eu dobro a gravidade inteira sem pensar duas vezes."`,
    datingReply: (p) => `"Hmph... admite que escolheu o melhor da fundação, ${p}. *sorri de canto, mais suave* Fica perto de mim."`,
    sparkOpen: (p) => `"Interessante... ${p}, você é uma das poucas pessoas aqui com coragem pra me encarar de igual pra igual. Gosto disso."`,
    sparkReply: (p) => `"Não ache que me impressiona fácil, ${p}... mas hoje você chegou bem perto."`,
    friendOpen: (p) => `"Você não atrapalha e ainda acompanha o meu nível, ${p}. Reconheço força quando vejo."`,
    friendReply: (p) => `"Justo, ${p}. Se o resto da equipe tivesse a sua competência, a VICA nem precisava de tanto turno."`,
    rivalOpen: (p) => `"Você ainda acha que consegue competir comigo, ${p}? Não me faça rir — a gravidade sempre vence."`,
    rivalReply: (p) => `"Sai da minha sombra, ${p}. Você só fala alto porque nunca enfrentou meu poder de verdade."`,
    dispatchDating: (p, c) => `"Eu esmago qualquer ameaça em ${c} antes que chegue perto de você, ${p}."`,
    dispatchSpark: (p, c) => `"Fique ao meu lado em ${c}, ${p} — vou te mostrar como se domina um campo de batalha."`,
  },
  agent_echolight: {
    datingOpen: (p) => `"Meus anéis de energia sempre responderam à clareza da minha mente, ${p} — e hoje eles brilham mais forte toda vez que você está por perto."`,
    datingReply: (p) => `"Obrigado por ser o meu porto seguro fora do campo, ${p}. Vamos cuidar um do outro."`,
    sparkOpen: (p) => `"${p}, admiro muito a sua calma sob pressão. Gostaria de dividir um momento tranquilo longe dos alarmes hoje?"`,
    sparkReply: (p) => `"Fico realmente lisonjeado, ${p}. Sua presença traz uma luz diferente para esta base."`,
    friendOpen: (p) => `"Excelente sincronia, ${p}. Nossa equipe funciona em harmonia quando lideramos juntos."`,
    friendReply: (p) => `"Sempre um prazer atuar ao seu lado, ${p}. Confiança total."`,
    rivalOpen: (p) => `"Precisamos de equilíbrio, ${p}, não de decisões imprudentes que colocam civis em perigo."`,
    rivalReply: (p) => `"Mantenha a compostura, ${p}. Esse conflito não ajuda ninguém."`,
    dispatchDating: (p, c) => `"Meus escudos de luz cobrem você primeiro em ${c}, ${p}. Sempre."`,
    dispatchSpark: (p, c) => `"Vamos iluminar ${c} juntos, ${p} — estou no seu flanco."`,
  },
  agent_frostbite: {
    datingOpen: (p) => `"Pode parecer gelado por fora por causa dos poderes, ${p}, mas meu coração derreteu todinho por você faz tempo!"`,
    datingReply: (p) => `"Hehe, te pego no ar com uma teia de gelo se você cair, ${p} — e ainda ganho um beijo depois, combinado?"`,
    sparkOpen: (p) => `"Ei ${p}, tô balançando aqui entre os prédios pensando em você... quer tomar um sorvete depois do turno? (Sim, eu sei, irônico!)"`,
    sparkReply: (p) => `"Opa! Quase escorreguei no meu próprio gelo ouvindo isso, ${p}! Tô dentro!"`,
    friendOpen: (p) => `"Aê ${p}, baita dupla! A gente se move tão bem junto que parece filme de ação!"`,
    friendReply: (p) => `"Valeu, ${p}! Pode deixar que minhas teias de gelo sempre seguram seu lado!"`,
    rivalOpen: (p, t) => `"Calma aí, ${p}, esfria essa cabeça! Você tá ${g(t, 'estressado', 'estressada', { situation: 'tense' })} demais pra trabalhar em equipe!"`,
    rivalReply: (p) => `"Beleza, ${p}, se quer clima congelado, deixa comigo que nisso eu sou especialista."`,
    dispatchDating: (p, c) => `"Vou abrir uma pista de gelo expressa pra nós dois em ${c}, ${p}!"`,
    dispatchSpark: (p, c) => `"Segura firme, ${p}, que em ${c} eu te carrego nas teias de gelo se precisar!"`,
  },
  agent_mistshot: {
    datingOpen: (p) => `"Minha mira nunca treme em combate, ${p}... só quando você sorri pra mim desse jeito."`,
    datingReply: (p) => `"Você sempre tem minha cobertura de longa distância, ${p} — e meu coração também."`,
    sparkOpen: (p) => `"Fiquei observando seu ritmo pela luneta hoje, ${p}... impressionante. Que tal conversar de perto depois do turno?"`,
    sparkReply: (p) => `"Haha, acertou bem no alvo agora, ${p}. A gente se vê no intervalo."`,
    friendOpen: (p) => `"Fica fácil acertar cada disparo quando você abre o campo desse jeito, ${p}."`,
    friendReply: (p) => `"Precisão impecável, ${p}. Melhor dupla de cobertura da VICA."`,
    rivalOpen: (p) => `"Você entrou bem na minha linha de tiro de novo, ${p}! Presta atenção!"`,
    rivalReply: (p) => `"Não vou perder minha calma por sua causa, ${p}, mas mantenha distância."`,
    dispatchDating: (p, c) => `"Tô com a mira cravada em quem ousar chegar perto de você em ${c}, ${p}."`,
    dispatchSpark: (p, c) => `"Pode avançar em ${c}, ${p} — eu te cubro daqui de cima."`,
  },
  agent_zap: {
    datingOpen: (p) => `"CARAMBA, ${p}!! Só de chegar perto de você já dá choque estático no meu cabelo — eu gosto demais de você!!"`,
    datingReply: (p) => `"Haha, prometo controlar a voltagem quando te der um abraço, ${p}! Melhor casal da VICA!"`,
    sparkOpen: (p) => `"Ei ${p}!! Sabe que toda vez que a gente faz missão junto eu fico elétrico o turno inteiro, né? Quer lanchar comigo depois?!"`,
    sparkReply: (p) => `"SÉRIO?! Caramba, eu tô tão animado que quase fritei meu comunicador, ${p}!"`,
    friendOpen: (p) => `"AÊ ${p}!! A gente é rápido demais junto — ninguém segura nossa energia!"`,
    friendReply: (p) => `"Bora, ${p}!! Alta voltagem e amizade 100%!"`,
    rivalOpen: (p, t) => `"Ei ${p}, para de cortar meu barato! Você é ${g(t, 'lerdo', 'lerda', { situation: 'tense' })} demais pro meu ritmo!"`,
    rivalReply: (p, t) => `"Aff, que ${g(t, 'chato', 'chata', { situation: 'tense' })} você, ${p}! Me deixa fazer do meu jeito!"`,
    dispatchDating: (p, c) => `"Vou dar um choque em todo mundo em ${c} pra você nem suar, ${p}!"`,
    dispatchSpark: (p, c) => `"Corrida até ${c}, ${p}?! Quem chegar por último paga o lanche!"`,
  },
  agent_kael: {
    datingOpen: (p) => `"...Eu sempre tive medo do meu próprio sangue e do que eu poderia virar, ${p}. Você me provou que eu não sou um monstro."`,
    datingReply: (p) => `"...Fica comigo, ${p}. Perto de você eu finalmente sinto que pertenço a algum lugar."`,
    sparkOpen: (p) => `"...Não sou bom com muitas palavras, ${p}. Mas... gosto quando você fica por perto na base."`,
    sparkReply: (p) => `"...Você tem certeza de que quer se aproximar de alguém como eu, ${p}? ...Obrigado."`,
    friendOpen: (p) => `"...Você não me trata como uma ameaça, ${p}. Eu agradeço por isso."`,
    friendReply: (p) => `"...Pode contar com o meu escudo de sangue quando precisar, ${p}."`,
    rivalOpen: (p) => `"...Não me compare com o meu pai e não entre no meu caminho, ${p}."`,
    rivalReply: (p) => `"...Eu não pedi a sua opinião, ${p}. Me deixa em paz."`,
    dispatchDating: (p, c) => `"...Vou erguer uma barreira de sangue pra te proteger em ${c}, ${p}."`,
    dispatchSpark: (p, c) => `"...Fique perto de mim em ${c}, ${p}. Eu cuido da frente."`,
  },
  agent_latex: {
    datingOpen: (p) => `"Olha só, ${p}, prometo segurar as piadas de duplo sentido por cinco minutos só pra dizer que eu sou gamadão em você de verdade!"`,
    datingReply: (p) => `"Hehe, consigo me esticar até o outro lado da base só pra te dar um abraço apertado, ${p} ;)"`,
    sparkOpen: (p) => `"Ui ${p}, que flexibilidade de química é essa entre a gente? Se quiser esticar essa conversa depois do turno..."`,
    sparkReply: (p) => `"Opa, gostei da ousadia, ${p}! Finalmente alguém aqui que não faz cara feia pro meu charme!"`,
    friendOpen: (p) => `"Valeu por não me julgar pelas piadas, ${p}! Você é gente boníssima!"`,
    friendReply: (p) => `"É nóis, ${p}! Quando o bicho pegar, eu me estico todo pra te salvar!"`,
    rivalOpen: (p, t) => `"Afff, ${p}, que ${g(t, 'cara mais travado', 'pessoa mais travada', { situation: 'tense' })}! Precisa relaxar esses músculos aí!"`,
    rivalReply: (p) => `"Nem vem com moralismo barato pro meu lado, ${p}!"`,
    dispatchDating: (p, c) => `"Vou envolver o perigo todo em ${c} antes que chegue perto do meu bem, ${p}!"`,
    dispatchSpark: (p, c) => `"Eu e ${p} em ${c}? Vai ser bem... elástico! Haha!"`,
  },
  agent_pedro: {
    datingOpen: (p) => `"Olha, ${p}, a vida de trabalhador nunca foi fácil, mas desde que a gente começou a namorar, até o cimento seca mais bonito! Eu cuido de você!"`,
    datingReply: (p) => `"Se você sentir qualquer dor em campo, ${p}, pode jogar pra mim que eu aguento no peito por você!"`,
    sparkOpen: (p) => `"Ô ${p}, trouxe um cafezinho passado na hora pra você... sei que eu não tenho poder chique, mas gosto muito da sua companhia!"`,
    sparkReply: (p) => `"Puxa vida, ${p}, fico até sem jeito! Gente fina demais você!"`,
    friendOpen: (p) => `"É bom demais trabalhar com alguém que reconhece o suor da gente, ${p}! Tamo junto!"`,
    friendReply: (p) => `"Valeu mesmo, ${p}! Qualquer parede que cair lá fora, eu seco o cimento na hora pra nós!"`,
    rivalOpen: (p) => `"Poxa, ${p}, você trata a gente que nem patrão folgado! Assim não dá!"`,
    rivalReply: (p) => `"Eu posso ser humilde, ${p}, mas mereço respeito igual todo trabalhador!"`,
    dispatchDating: (p, c, t) => `"Fica ${g(t, 'tranquilo', 'tranquila', { situation: 'combat' })} em ${c}, ${p} — eu seguro a barra e a dor por nós dois!"`,
    dispatchSpark: (p, c) => `"Bora pra ${c}, ${p}! Vou dar o meu melhor pra te impressionar!"`,
  },
  agent_zumbi: {
    datingOpen: (p) => `*tropeça num cabo solto, derruba uma caixa que acidentalmente revela um buquê de flores perfeitas direto nas mãos de ${p}* "...Uhh... ❤️"`,
    datingReply: (p) => `*faz um joinha torto e um coração perfeito se forma sozinho na fumaça do café* "...Grrr... (gosto de ${p})!"`,
    sparkOpen: (p) => `*tenta acenar pra ${p}, esbarra numa máquina de refrigerante que cospe exatamente a bebida favorita de ${p}* "...Heh?"`,
    sparkReply: (p) => `*pisca um olho de cada vez e sorri meio torto pra ${p}* "...Mmm!"`,
    friendOpen: (p) => `*bate na mão de ${p} sem querer e aciona o interruptor que conserta a cafeteira da base* "...Uhh!"`,
    friendReply: (p) => `*aponta pra ${p} com os dois polegares pra cima enquanto uma moeda cai de pé na mesa* "...Brr!"`,
    rivalOpen: (p) => `*resmunga olhando pra ${p} e um vaso despenca quase raspando no pé de ${p} por puro acaso* "...Grrr!"`,
    rivalReply: (p) => `*dá de ombros pra ${p} enquanto o alarme de incêndio dispara só em cima de ${p}* "...Meh."`,
    dispatchDating: (p, c) => `*caminha pra ${c} segurando a mão de ${p} enquanto todos os semáforos abrem verde* "...Uhh ❤️"`,
    dispatchSpark: (p, c) => `*segue ${p} até ${c} e um táxi para exatamente na porta* "...Mmm!"`,
  },
  agent_vladimpala: {
    datingOpen: (p) => `"Por séculos eu bebi pra esquecer o tédio da imortalidade, ${p}... mas por você eu até tomo sangue direitinho pra ficar sóbrio e lembrar de cada segundo nosso."`,
    datingReply: (p) => `"Olha só, larguei a Skol Beats na mesa só pra te dar atenção, ${p}. Você me domou de vez."`,
    sparkOpen: (p) => `"Ei ${p}, quer dividir uma taça — calma, suco pra você — comigo no telhado? Tem algo em você que me deixa até sóbrio..."`,
    sparkReply: (p) => `"Haha, gostei do seu estilo, ${p}! Talvez essa tal de VICA não seja tão ruim assim."`,
    friendOpen: (p) => `"Um brinde a nós, ${p}! Você aguenta minhas loucuras sem me expulsar da base!"`,
    friendReply: (p) => `"Se alguém mexer contigo, ${p}, eu solto um enxame de morcegos na cabeça do sujeito!"`,
    rivalOpen: (p) => `"*Hic!* Sai do meu pé, ${p}! Já basta o operador me vigiando, não preciso de você enchendo o saco!"`,
    rivalReply: (p) => `"Vai arranjar o que fazer e larga minha Skol Beats em paz, ${p}!"`,
    dispatchDating: (p, c) => `"Vou voar na frente em ${c} pra limpar o caminho pra você, meu amor ${p}!"`,
    dispatchSpark: (p, c) => `"Bora pra ${c}, ${p} — prometo não me perder no bar no meio do caminho!"`,
  },
  agent_headshot: {
    datingOpen: (p) => `"Você é a única pessoa nessa equipe que me chama de Mindset de verdade e ouve o que eu digo, ${p}... eu realmente amo estar com você."`,
    datingReply: (p) => `"Calculei 14 cenários para o nosso futuro, ${p}, e em todos eles a gente continua juntos!"`,
    sparkOpen: (p) => `"Ei ${p}... obrigado por não fazer bullying comigo como o resto do time. Quer revisar uns planos comigo — tipo, um encontro?"`,
    sparkReply: (p) => `"S-sério?! Meu QI acabou de travar de felicidade, ${p}!"`,
    friendOpen: (p) => `"Finalmente alguém com neurônios que valoriza estratégia, ${p}! Valeu pela parceria!"`,
    friendReply: (p) => `"Com você executando meus planos, ${p}, a gente parece até equipe de elite!"`,
    rivalOpen: (p) => `"Pela milésima vez, é MINDSET, não Headshot — e para de rir das minhas ideias, ${p}!"`,
    rivalReply: (p) => `"Eu tô rodeado de gente cabeça-dura... principalmente você, ${p}!"`,
    dispatchDating: (p, c) => `"Já calculei a rota 100% segura pra você em ${c}, ${p}!"`,
    dispatchSpark: (p, c) => `"Confia no Mindset em ${c}, ${p} — vou garantir nosso sucesso!"`,
  },
  agent_cornelio: {
    datingOpen: (p) => `"H-hmph! Não é porque eu aceitei namorar você que eu perdi minha imponência de 30 centímetros, ${p}! ...Mas pode continuar me elogiando e me carregando no ombro..."`,
    datingReply: (p, t) => `"C-cala a boca, ${p}! Claro que eu gosto de você, ${g(t, 'seu gigante bobo', 'sua gigante boba', { situation: 'romantic' })}... só não conta pro resto da base!"`,
    sparkOpen: (p) => `"Ei, ${p}! Eu odeio heróis... mas você é ligeiramente menos insuportável que os outros. N-não que eu esteja te convidando pra nada!"`,
    sparkReply: (p) => `"H-hmph! S-se você insiste tanto em passar tempo comigo, ${p}, eu concedo essa honra!"`,
    friendOpen: (p) => `"Não ache que somos melhores amigos, ${p}! Eu só... reconheço que você não tropeça em mim!"`,
    friendReply: (p) => `"Hmph, nada mal pra alguém acima de 30cm, ${p}. Continue me bajulando!"`,
    rivalOpen: (p) => `"Olhe para baixo quando falar comigo, ${p}!! Um dia ainda acho um jeito de dominar sua mente!"`,
    rivalReply: (p) => `"Heróis metidos como você, ${p}, são exatamente o motivo de eu odiar essa profissão!"`,
    dispatchDating: (p, c) => `"Subo no seu ombro pra comandar ${c}, ${p} — e ninguém encosta no meu par!"`,
    dispatchSpark: (p, c) => `"Não pense que vou em ${c} por sua causa, ${p}... só tô garantindo que você não erre!"`,
  },
  agent_espremedor: {
    datingOpen: (p) => `"Você é a primeira pessoa que me levou a sério de verdade sem rir dos meus dedões, ${p}... eu sou o cara mais sortudo dessa agência!"`,
    datingReply: (p) => `"Haha, prometo espremer qualquer vilão que mexer com você como se fosse um cravo, ${p}!"`,
    sparkOpen: (p) => `"Ô ${p}, eu faço piada o tempo todo, mas contigo eu quero falar sério: você acha que a gente combina?"`,
    sparkReply: (p) => `"Caramba, ${p}, tu me deixou felizão agora! Bora sair depois do turno!"`,
    friendOpen: (p) => `"Valeu por me tratar como herói de verdade, ${p}! Tamo junto até o fim!"`,
    friendReply: (p) => `"É isso aí, ${p}! A gente ainda vai calar a boca de todo mundo que riu de mim!"`,
    rivalOpen: (p) => `"Tá rindo do meu poder de novo, ${p}?! Eu tô cansado de virar piada!"`,
    rivalReply: (p) => `"Um dia tu vai me levar a sério, ${p}, querendo ou não!"`,
    dispatchDating: (p, c) => `"Vou dar o meu melhor em ${c} por nós dois, ${p}! Modo herói sério ativado!"`,
    dispatchSpark: (p, c) => `"Fica olhando eu mandar bem em ${c}, ${p}!"`,
  },
  agent_remix: {
    datingOpen: (p) => `"V-você s-sempre e-espera eu t-tentar f-falar sem r-rir, ${p}... e-eu t-te a..."`,
    datingReply: (p) => `"O-obrigada por t-ter p-paciência c-comigo, ${p}... p-perto de v-você eu quase n-nem..."`,
    sparkOpen: (p) => `"E-ei ${p}... v-você q-queria t-tomar um c-café c-comigo d-depo..."`,
    sparkReply: (p) => `"S-sério m-mesmo, ${p}?! E-eu f-fico t-tão f-fel..."`,
    friendOpen: (p, t) => `"V-valeu por s-sempre m-me o-ouvir, ${p}... v-você é ${g(t, 'o m-melhor p-parce', 'a m-melhor p-parce')}..."`,
    friendReply: (p) => `"T-tamo j-junto, ${p}! C-com v-você a g-gente c-conseg..."`,
    rivalOpen: (p) => `"P-para de m-me a-apressar, ${p}, q-quando eu t-tô t-tentando f-fal..."`,
    rivalReply: (p) => `"V-você n-não t-tem p-paciência n-nenhuma, ${p}, e-eu j-já..."`,
    dispatchDating: (p, c) => `"V-vou t-te c-cobrir em ${c}, ${p}, n-não s-se preo..."`,
    dispatchSpark: (p, c) => `"B-bora pra ${c}, ${p}! E-eu v-vou g-garantir q-que..."`,
  },
  agent_ervas: {
    datingOpen: (p) => `"Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Maya: "Owww! Ele tá dizendo que o coração gigante dele bate todinho por você, ${p}!"`,
    datingReply: (p) => `"Ernesto Raimundo Venceslau Armando da Silva!" — 🦜 Maya: "Ele corou até as orelhas e disse que vai proteger você pra sempre, ${p}!"`,
    sparkOpen: (p) => `"Ernesto Raimundo Venceslau Armando da Silva..." — 🦜 Maya: "Psst, ${p}! Ele tá tímido mas pediu pra perguntar se você quer dividir uns biscoitos com ele depois!"`,
    sparkReply: (p) => `"Ernesto Raimundo Venceslau Armando da Silva!" — 🦜 Maya: "Ele deu um sorrisão enorme — acho que rolou clima mesmo, ${p}!"`,
    friendOpen: (p, t) => `"Ernesto Raimundo Venceslau Armando da Silva!" — 🦜 Maya: "Ele disse que você é ${g(t, 'o melhor amigo', 'a melhor amiga')} dele nessa base inteira, ${p}!"`,
    friendReply: (p) => `"Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Maya: "Ele fez joinha e falou que sempre vai segurar o pesado pra você, ${p}!"`,
    rivalOpen: (p) => `"Ernesto Raimundo Venceslau Armando da Silva!!" — 🦜 Maya: "Ih, ${p}, ele ficou bem bravo com você agora!"`,
    rivalReply: (p) => `"Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Maya: "Ele cruzou os braços e disse que não quer papo com você hoje, ${p}!"`,
    dispatchDating: (p, c) => `"Ernesto Raimundo Venceslau Armando da Silva!" — 🦜 Maya: "Ele vai na frente em ${c} protegendo o amor dele, ${p}!"`,
    dispatchSpark: (p, c) => `"Ernesto Raimundo Venceslau Armando da Silva!" — 🦜 Maya: "Ele tá todo animado de ir pra ${c} com você, ${p}!"`,
  },
  agent_focototal: {
    datingOpen: (p) => `"Juro que quando eu olho pra você, ${p}, meus dois olhos quase alinham sozinhos — calma que eu fecho um pra não te desintegrar de amor!"`,
    datingReply: (p) => `"Haha, você é o único foco que eu nunca perco, ${p}! (Ok, às vezes o olho esquerdo olha pro teto, mas o coração tá 100% em você!)"`,
    sparkOpen: (p) => `"Ei ${p}, tô olhando bem pra você — quer dizer, com o olho direito — pra perguntar se rola um café depois do turno!"`,
    sparkReply: (p) => `"Opa! Quase alinhei os dois olhos de emoção agora, ${p}! Cuidado com o teto!"`,
    friendOpen: (p) => `"Valeu por me ajudar a mirar no alvo certo, ${p}! Você salva o dia sempre!"`,
    friendReply: (p) => `"Tamo junto, ${p}! Eu fico de olho na frente... e na lateral ao mesmo tempo!"`,
    rivalOpen: (p) => `"Para de fazer piada de vesgo comigo, ${p}! Um dia meus olhos alinham na sua direção sem querer!"`,
    rivalReply: (p) => `"Tô de olho em você, ${p}! ...Bom, pelo menos um deles tá!"`,
    dispatchDating: (p, c) => `"Pode deixar que eu tô vigiando ${c} e você ao mesmo tempo, ${p}!"`,
    dispatchSpark: (p, c) => `"Vamos pra ${c}, ${p} — prometo mirar só nos vilões!"`,
  },
  agent_ruptura: {
    datingOpen: (p) => `"Quando eu acordei no HR achava que ninguém nunca mais ia olhar pra mim sem medo, ${p}... obrigado por ver quem eu sou por dentro."`,
    datingReply: (p) => `"Eu prometo controlar cada faísca minha perto de você, ${p}. Você me faz sentir humano de novo."`,
    sparkOpen: (p) => `"Ei ${p}... desculpa incomodar, mas ficar perto de você acalma a dor da mutação. Posso sentar aqui?"`,
    sparkReply: (p) => `"S-sério que você não tem medo de mim, ${p}? Isso... significa o mundo pra mim."`,
    friendOpen: (p) => `"Valeu por ter paciência comigo nos treinos, ${p}. Tô aprendendo a não quebrar tudo!"`,
    friendReply: (p) => `"Tô contigo, ${p}! Não vou deixar ninguém machucar a equipe."`,
    rivalOpen: (p) => `"Eu sei que sou inexperiente, ${p}, mas não me trata como um monstro sem cérebro!"`,
    rivalReply: (p) => `"Tô tentando melhorar todo dia, ${p}... me dá pelo menos uma chance."`,
    dispatchDating: (p, c) => `"Eu seguro o impacto em ${c} por você, ${p} — nada vai te tocar!"`,
    dispatchSpark: (p, c) => `"Tô bem atrás de você em ${c}, ${p}! Pode contar comigo!"`,
  },
  agent_singularidade: {
    datingOpen: (p) => `"Já viajei por dezenas de centros de inteligência pelo mundo, ${p}, mas nenhuma descoberta científica chega perto de ter encontrado você."`,
    datingReply: (p) => `"Sorriso sincero atrás do visor branco: 'Cuidar de você é o único cálculo que eu faço com o coração, ${p}.'"`,
    sparkOpen: (p) => `"Com licença, ${p} — preparei um chá especial no laboratório e adoraria ouvir sobre o seu dia, se tiver um tempinho."`,
    sparkReply: (p) => `"Haha, fiquei genuinamente encantado agora, ${p}! Conversar contigo sempre clareia minha mente."`,
    friendOpen: (p) => `"Excelente trabalho hoje, ${p}! Ajustei uns sensores extras na minha armadura pensando em dar cobertura pro seu estilo."`,
    friendReply: (p) => `"Sempre um prazer operar ao seu lado, ${p}! Preparo e boa companhia vencem qualquer crise."`,
    rivalOpen: (p) => `"Com todo o respeito, ${p}, a imprudência pode custar caro para quem não tem poderes — vamos repensar essa tática."`,
    rivalReply: (p) => `"Entendo seu ponto, ${p}, mas prefiro confiar em física e cautela do que em impulsos."`,
    dispatchDating: (p, c) => `"Meus sensores já mapearam todas as rotas seguras de ${c} para você, ${p}."`,
    dispatchSpark: (p, c) => `"Vamos para ${c} juntos, ${p} — trouxe equipamento de sobra pra nós dois!"`,
  },
  agent_wildcard: {
    datingOpen: (p) => `*mexe nervoso na fivela de DNA do cinto, corando sob a máscara* "Eu sei que eu travo um pouco pra falar fora de missão, ${p}... mas com você eu não preciso copiar ninguém pra me sentir inteiro."`,
    datingReply: (p) => `"Você é a única pessoa que me deixa sem jeito e ao mesmo tempo completamente calmo, ${p}."`,
    sparkOpen: (p) => `"Ah, oi ${p}... eu sei que sou meio tímido na base, mas... queria saber se você topa tomar um café depois que o turno fechar."`,
    sparkReply: (p) => `*desvia o olhar, claramente feliz* "S-sério?! Fico bem mais tranquilo ouvindo isso, ${p}..."`,
    friendOpen: (p) => `"Valeu por não ficar me comparando com ninguém hoje, ${p}. Lutar do seu lado faz eu confiar mais no meu próprio cinto."`,
    friendReply: (p) => `"Pode contar com a minha cobertura, ${p}. Quando o uniforme tá no corpo, eu não vacilo."`,
    rivalOpen: (p) => `"Olha, ${p}, eu não ligo pra competição de ego — mas se você botar civis em risco de novo, a gente vai se desentender sério."`,
    rivalReply: (p) => `"...Eu posso ser quieto na copa, ${p}, mas em campo eu não engulo imprudência."`,
    dispatchDating: (p, c) => `"Fica perto de mim em ${c}, ${p}. Meu cinto já tá sincronizado pra proteger você."`,
    dispatchSpark: (p, c) => `"Vamos resolver ${c} juntos, ${p} — eu seguro os vilões e a gente tira todo mundo a salvo."`,
  },
  agent_spectra: {
    datingOpen: (p) => `*abre um sorriso largo enquanto levita uma pequena flor até você* "Não precisei ler sua mente pra saber que eu sou completamente apaixonada por você, ${p}!"`,
    datingReply: (p) => `"Haha, comigo você tem escolta telecinética VIP 24 horas por dia, ${p}!"`,
    sparkOpen: (p) => `"Ei ${p}! Prometo manter a leitura mental desligada, então você vai ter que me dizer em voz alta: quer sair comigo depois do turno?"`,
    sparkReply: (p) => `"Oba!! Sabia que a nossa química ia além de campo tático, ${p}!"`,
    friendOpen: (p) => `"Manda ver, ${p}! Com a gente cobrindo os ângulos desse jeito, nem esquadrão especial de polícia faria melhor!"`,
    friendReply: (p) => `"Tamo junto demais, ${p}! Se um chefão aparecer, deixa que eu travo ele no ar pra você finalizar!"`,
    rivalOpen: (p) => `"Ei ${p}, eu tento manter o astral leve, mas o Tio Trevor me ensinou a não tolerar falta de disciplina em operação!"`,
    rivalReply: (p) => `"Pode fazer careta, ${p} — não preciso ler pensamentos pra saber que você sabe que eu tô certa!"`,
    dispatchDating: (p, c) => `"Campo telecinético travado em você em ${c}, ${p} — nenhum arranhão permitido hoje!"`,
    dispatchSpark: (p, c) => `"Bora dominar ${c}, ${p}! Eu seguro o perímetro no ar e você avança comigo!"`,
  },
};

function getVoice(hero: AgentState): HeroVoicePack {
  return (
    VOICE_PACKS[hero.id] ?? {
      datingOpen: (p) => `"Estar com você muda todo o peso desse trabalho, ${p}."`,
      datingReply: (p) => `"Sempre ao seu lado, ${p} — dentro e fora de campo."`,
      sparkOpen: (p) => `"Trabalhar contigo tem um clima diferente, ${p}... vamos conversar depois do turno?"`,
      sparkReply: (p) => `"Gostei da ideia, ${p}. Te encontro depois do expediente."`,
      friendOpen: (p) => `"Nossa sintonia em equipe está excelente, ${p}!"`,
      friendReply: (p) => `"Pode contar sempre comigo, ${p}."`,
      rivalOpen: (p) => `"Precisamos acertar nossas diferenças, ${p} — você está passando do limite."`,
      rivalReply: (p) => `"Não vou recuar da minha posição, ${p}."`,
      dispatchDating: (p, c) => `"Vamos cuidar um do outro em ${c}, ${p}."`,
      dispatchSpark: (p, c) => `"Fica perto de mim em ${c}, ${p}."`,
    }
  );
}

function mkLine(hero: AgentState, text: string): PairDialogueLine {
  return {
    speakerId: hero.id,
    speakerName: hero.codename,
    accentColor: hero.portraitPlaceholder.accentColor,
    text,
  };
}

function isPair(a: AgentState, b: AgentState, id1: string, id2: string): boolean {
  return (a.id === id1 && b.id === id2) || (a.id === id2 && b.id === id1);
}

function orderPair(a: AgentState, b: AgentState, firstId: string): [AgentState, AgentState] {
  return a.id === firstId ? [a, b] : [b, a];
}

/**
 * Constrói uma conversa autêntica e personalizada entre DOIS heróis quaisquer,
 * usada tanto no gameplay real (Rádio de Campo, Despacho, Break Social)
 * quanto no Testador de Relacionamentos (código secreto CUPID)!
 */
export function buildPairConversation(
  heroA: AgentState,
  heroB: AgentState,
  options: {
    relation?: HeroPairRelation;
    affinityPoints: number;
    romanceStage?: RomanceStage;
    noBounds?: boolean;
    context: PairDialogueContext;
    callTitle?: string;
    variationIndex?: number;
    forceRejectionPreview?: boolean;
  },
): PairDialogueResult {
  const noBounds = Boolean(options.noBounds);
  const stage: RomanceStage =
    options.romanceStage ??
    computeRomanceStage(heroA, heroB, options.relation, options.affinityPoints, noBounds);
  const v = Math.abs(options.variationIndex ?? 0);
  const call = options.callTitle ?? 'a ocorrência atual';
  const rel = options.relation;
  const isRivalry =
    stage === 'none' && ((rel?.rivalry ?? 0) >= 45 || (rel?.resentment ?? 0) >= 40);
  const isBestFriends = stage === 'none' && !isRivalry && options.affinityPoints >= 70;

  // 0) Prévia explícita de recusa canônica (usada no testador para checar rejeições de exclusividade/orientação/fobia)
  if (options.forceRejectionPreview) {
    const elig = evaluateRomanceEligibility(heroA, heroB, false);
    if (!elig.eligible) {
      const rejector =
        heroA.id === 'agent_cygni' && heroB.gender === 'female'
          ? heroA
          : heroB.id === 'agent_cygni' && heroA.gender === 'female'
            ? heroB
            : heroA.refusesWomen && heroB.gender === 'female'
              ? heroA
              : heroB.refusesWomen && heroA.gender === 'female'
                ? heroB
                : heroB;
      const suitor = rejector.id === heroA.id ? heroB : heroA;
      return {
        title: `🚫 Recusa Canônica: ${suitor.codename} → ${rejector.codename}`,
        badge:
          elig.reason === 'exclusive_locked'
            ? 'Exclusividade Canônica'
            : elig.reason === 'orientation_mismatch'
              ? 'Orientação'
              : 'Incompatível',
        kind: 'banter',
        lines: [
          mkLine(suitor, getVoice(suitor).sparkOpen(rejector.codename, rejector)),
          mkLine(
            rejector,
            getRomanceRejectionLine(rejector, suitor.codename, suitor.gender),
          ),
        ],
      };
    }
  }

  // 1) Casais canônicos exclusivos: Eddie ⇄ Ember
  if (isPair(heroA, heroB, 'agent_eddie', 'agent_ember') && !isRivalry) {
    const [eddie, ember] = orderPair(heroA, heroB, 'agent_eddie');
    if (options.context === 'dispatch') {
      if (stage === 'dating') {
        const sets = [
          [
            mkLine(ember, `"Fica colado em mim em ${call}, Eddie."`),
            mkLine(eddie, `"Sempre na mesma frequência, amor — deixa comigo!"`),
          ],
          [
            mkLine(eddie, `"Playlist de casal ativada pra ${call}, Scarlet! Quem resolve mais rápido?"`),
            mkLine(ember, `"Menos papo e mais ritmo, loirinho — mas vê se volta inteiro pra mim."`),
          ],
        ];
        return {
          title: '❤️ Casal em Ação: Playlist & Ember',
          badge: 'Namorando • Exclusivo',
          kind: 'romance',
          lines: sets[v % sets.length],
        };
      }
      if (stage === 'spark') {
        return {
          title: '💘 Clima em Despacho: Playlist & Ember',
          badge: 'Clima Romântico • Exclusivo',
          kind: 'flirt',
          lines: [
            mkLine(ember, `"Vamos ver se você acompanha meu fogo em ${call}, Eddie."`),
            mkLine(eddie, `"Aposto um café que eu chego lá primeiro, Scarlet ;)"`),
          ],
        };
      }
      return {
        title: '🔥 Despacho: Playlist & Ember',
        badge: 'Flerte Inicial',
        kind: 'flirt',
        lines: [
          mkLine(ember, `"Tenta não se distrair em ${call}, loirinho."`),
          mkLine(eddie, `"E-eu tô 100% focado! *aumenta o volume do fone tentando esconder o rosto vermelho*"`),
        ],
      };
    }

    if (stage === 'dating') {
      const sets = [
        [
          mkLine(ember, `"Ei, loirinho... promete que não vai fazer graça demais no próximo turno. Não tô a fim de te buscar na ala médica de novo."`),
          mkLine(eddie, `"Prometo, Scarlet. E depois do expediente o café e a playlist lenta são por minha conta ;)"`),
        ],
        [
          mkLine(eddie, `"Sabe que eu já troquei a capa de todas as minhas playlists por uma foto nossa, né, Scarlet?"`),
          mkLine(ember, `*sorri disfarçando com a mão* "Você é ridiculamente brega, Eddie Blake... ainda bem que eu te amo desse jeito."`),
        ],
        [
          mkLine(ember, `"Se eu te der um beijo agora no corredor, você promete parar de mexer nesse cabo de som por cinco minutos?"`),
          mkLine(eddie, `"Cabo de som? Que cabo de som?! Tô 100% livre, chefe do meu coração!"`),
        ],
      ];
      return {
        title: '❤️ Casal: Ember & Playlist',
        badge: 'Namorando • Exclusivo',
        kind: 'romance',
        lines: sets[v % sets.length],
      };
    }

    if (stage === 'spark') {
      const sets = [
        [
          mkLine(ember, `"Sobreviveu a mais um turno sem derrubar o fone, Eddie? Até que você não é tão desastrado quanto parece."`),
          mkLine(eddie, `"Hehe, se quiser continuar me observando tão de perto, Scarlet, eu pago o café depois do expediente ;)"`),
        ],
        [
          mkLine(eddie, `"Scarlet, posso dizer que hoje você incendiou o turno — literalmente e... bom, você entendeu!"`),
          mkLine(ember, `"Olha só, o garoto tímido aprendeu a flertar de volta! Gostei de ver, Eddie."`),
        ],
      ];
      return {
        title: '💘 Clima: Ember & Playlist',
        badge: 'Clima Romântico • Exclusivo',
        kind: 'flirt',
        lines: sets[v % sets.length],
      };
    }
  }

  // 2) Casal canônico exclusivo: Yuriko ⇄ Nick
  if (isPair(heroA, heroB, 'agent_yuriko', 'agent_nick') && !isRivalry) {
    const [nick, yuriko] = orderPair(heroA, heroB, 'agent_nick');
    if (options.context === 'dispatch') {
      if (stage === 'dating') {
        const sets = [
          [
            mkLine(nick, `"Cubro suas costas em ${call}, Yuriko."`),
            mkLine(yuriko, `"E eu neutralizo quem tentar encostar em você, Nick."`),
          ],
          [
            mkLine(yuriko, `"Fique atento em ${call}, Nick. Não aceito vê-lo ferido hoje."`),
            mkLine(nick, `"Pode deixar, meu amor — voltamos pra base juntos."`),
          ],
        ];
        return {
          title: '❤️ Casal em Ação: Touchdown & Yatagarasu',
          badge: 'Namorando • Exclusivo',
          kind: 'romance',
          lines: sets[v % sets.length],
        };
      }
      return {
        title: '💘 Despacho: Touchdown & Yatagarasu',
        badge: stage === 'spark' ? 'Clima Romântico • Exclusivo' : 'Sintonia',
        kind: 'flirt',
        lines: [
          mkLine(nick, `"Bora resolver ${call} juntos, Yuriko."`),
          mkLine(yuriko, `"...Não se arrisque à toa, Rossi. Eu cubro seu flanco."`),
        ],
      };
    }

    if (stage === 'dating') {
      const sets = [
        [
          mkLine(nick, `"Trouxe chá verde sem açúcar do jeito que você gosta, Yuriko. Mesmo nos dias pesados, olhar pra você me dá calma."`),
          mkLine(yuriko, `*toca de leve a mão de Nick antes de pegar a xícara* "...Você é o único nesta fundação com quem eu abaixo a guarda, Nick."`),
        ],
        [
          mkLine(yuriko, `"...Você tem treinado além do limite de novo, Nick. Sente-se aqui comigo cinco minutos — isso não é um pedido."`),
          mkLine(nick, `*sorri baixando os ombros* "Sim, senhora. Só você consegue mandar o capitão descansar."`),
        ],
        [
          mkLine(nick, `"Yuriko, depois que a gente começou a namorar, o pessoal da base ainda morre de medo de chegar perto de mim quando você tá olhando!"`),
          mkLine(yuriko, `"...Ótimo. Significa que minha mensagem está funcionando perfeitamente."`),
        ],
      ];
      return {
        title: '❤️ Casal: Yatagarasu & Touchdown',
        badge: 'Namorando • Exclusivo',
        kind: 'romance',
        lines: sets[v % sets.length],
      };
    }

    if (stage === 'spark') {
      return {
        title: '💘 Clima: Yatagarasu & Touchdown',
        badge: 'Clima Romântico • Exclusivo',
        kind: 'flirt',
        lines: [
          mkLine(nick, `"Yuriko, obrigado por cobrir meu flanco. Sei que você prefere agir sozinha, mas... eu gosto muito de lutar do seu lado."`),
          mkLine(yuriko, `*desvia o olhar por um segundo, suavizando o tom* "...Com você na retaguarda, o risco é aceitável. Fique vivo, capitão."`),
        ],
      };
    }
  }

  // 3) Química canônica tímida: Nay (Shifter) ⇄ Sofia (Shinigami Girl)
  if (isPair(heroA, heroB, 'agent_crow', 'agent_sofia') && !isRivalry) {
    const [nay, sofia] = orderPair(heroA, heroB, 'agent_crow');
    if (stage === 'dating') {
      const sets = [
        [
          mkLine(nay, `*segura suavemente a mão de Sofia* "Mesmo quando o mundo inteiro teme seus poderes, eu só vejo a pessoa mais gentil desta fundação, Sofia."`),
          mkLine(sofia, `*encosta a testa no ombro de Nay* "...Com você eu não preciso fingir que sou feita de gelo, Nay. Obrigada por ficar."`),
        ],
        [
          mkLine(sofia, `"...Sintetizei um silêncio calmo ao nosso redor para ninguém interromper o seu chá, Nay."`),
          mkLine(nay, `*cora sorrindo* "Você sempre cuida dos pequenos detalhes, Sofia... eu amo esses momentos só nossos."`),
        ],
      ];
      return {
        title: '❤️ Casal: Shifter & Shinigami Girl',
        badge: 'Namorando',
        kind: 'romance',
        lines: sets[v % sets.length],
      };
    }
    if (stage === 'spark' || isBestFriends) {
      return {
        title: '💘 Química Tímida: Shifter & Shinigami Girl',
        badge: stage === 'spark' ? 'Clima Romântico' : 'Boa Química',
        kind: 'flirt',
        lines: [
          mkLine(nay, `*ajusta o frasco de chá sobre a bancada, levemente corada* "Notei que a energia sombria pesa menos quando há silêncio. Você... gostaria de ficar aqui comigo um pouco, Sofia?"`),
          mkLine(sofia, `*olha para as próprias mãos e sorri sob a máscara* "...Sim, Nay. Perto de você o silêncio não parece solidão."`),
        ],
      };
    }
  }

  // 4) Cyberpunk ⇄ Tyler Blake
  if (isPair(heroA, heroB, 'agent_cyberpunk', 'agent_tyler') && !isRivalry) {
    const [cyber, tyler] = orderPair(heroA, heroB, 'agent_cyberpunk');
    if (stage === 'dating') {
      const sets = [
        [
          mkLine(cyber, `[Avatar abre uma janela privada] "Tá bom, Tyler... sem joguinho nem provocação agora. Obrigada por ter paciência com a minha timidez fora da tela."`),
          mkLine(tyler, `"...Você não precisa se esconder atrás de monitor nenhum comigo, Cyberpunk. Eu gosto de quem você é de verdade."`),
        ],
        [
          mkLine(tyler, `"...Trouxe café preto pra você. Vi que passou a madrugada inteira rastreando ameaças no servidor."`),
          mkLine(cyber, `"E-ei!! Quem deixou você ser tão atencioso assim?! *avatar explode em corações pixelados*"`),
        ],
      ];
      return {
        title: '❤️ Casal: Cyberpunk & Tyler Blake',
        badge: 'Namorando',
        kind: 'romance',
        lines: sets[v % sets.length],
      };
    }
    if (stage === 'spark' || isBestFriends) {
      return {
        title: '💘 Tela & Espada: Cyberpunk & Tyler Blake',
        badge: stage === 'spark' ? 'Clima Romântico' : 'Queda Secreta',
        kind: 'flirt',
        lines: [
          mkLine(cyber, `[Avatar surge no monitor inclinado] "Oi, espadachim mal-humorado~ Quase derrubei o energético vendo você lutar hoje..."`),
          mkLine(tyler, `"Você provoca o tempo todo atrás da tela, Cyberpunk. Por que foge toda vez que eu chego perto de falar sério?" — Cyberpunk: "E-ei!! Quem disse que eu tô fugindo?! *tela pisca vermelha*"`),
        ],
      };
    }
  }

  // 5) Laços Familiares Canônicos (quando NÃO forçados a romance)
  const familyBond = getCanonicalFamilyBond(heroA.id, heroB.id);
  if (stage === 'none' && familyBond) {
    if (familyBond === 'parents_and_child_blake') {
      const kid = heroA.id === 'agent_tyler' || heroA.id === 'agent_onfire' ? heroA : heroB;
      const parent = kid.id === heroA.id ? heroB : heroA;
      return {
        title: `🧬 Laço Familiar Blake: ${kid.codename} & ${parent.codename}`,
        badge: 'Pais & Filhos (Linhas Temporais)',
        kind: 'social',
        lines: [
          mkLine(
            kid,
            parent.id === 'agent_eddie'
              ? `"Olhar pro meu pai tão jovem e com esse fone retrô ainda dá um nó na minha cabeça..."`
              : `"Mãe... é surreal lutar ao seu lado nessa época, quando você ainda era tão explosiva!"`,
          ),
          mkLine(
            parent,
            parent.id === 'agent_eddie'
              ? `"Ôpa, calma lá! 'Pai'?! Eu nem paguei meu fone direito ainda — mas confesso que a gente luta igualzinho!"`
              : `"Peraí, 'mãe'?! Se você e o Eddie estão aprontando uma viagem no tempo comigo, eu vou incendiar essa sala!"`,
          ),
        ],
      };
    }
    if (familyBond === 'parents_and_child_rossi') {
      const kid = heroA.id === 'agent_wildcard' || heroA.id === 'agent_spectra' ? heroA : heroB;
      const parent = kid.id === heroA.id ? heroB : heroA;
      return {
        title: `🧬 Laço Familiar Rossi: ${kid.codename} & ${parent.codename}`,
        badge: 'Pais & Filhos (Touchdown & Yatagarasu)',
        kind: 'social',
        lines: [
          mkLine(
            kid,
            kid.id === 'agent_wildcard'
              ? parent.id === 'agent_nick'
                ? `"Ver você assim jovem, pai... é estranho. Eu juro que não tô tentando só copiar seu legado — eu só quero fazer jus ao nome Rossi do meu jeito."`
                : `"Mãe... sua frieza em campo é exatamente como eu me lembro. Obrigado por me ensinar a não hesitar diante de vilões."`
              : parent.id === 'agent_nick'
                ? `"Pai!! Você ainda tem o uniforme clássico de capitão!! Prometo que já controlei a leitura mental — não vou mais entregar suas surpresas pra mamãe!"`
                : `"Mãe, juro que tô treinando sério com o Tio Trevor! E olha só, a minha telecinese agora consegue segurar até seus shurikens no ar!"`,
          ),
          mkLine(
            parent,
            parent.id === 'agent_nick'
              ? `"Haha, meu coração quase parou agora! Saber que eu e a Yuriko criamos heróis desse nível... você já me enche de orgulho, ${kid.name.split(' ')[0]}."`
              : `*suaviza o olhar por um instante raro* "...Se você é mesmo ${g(kid, 'meu filho', 'minha filha')} com o Nick, disciplina nunca vai faltar. Mostre seu valor em campo."`,
          ),
        ],
      };
    }
    if (isPair(heroA, heroB, 'agent_wildcard', 'agent_spectra')) {
      const [wild, spec] = orderPair(heroA, heroB, 'agent_wildcard');
      return {
        title: '🧬 Irmãos Rossi: Wildcard & Spectra',
        badge: 'Irmãos',
        kind: 'social',
        lines: [
          mkLine(spec, `"Ô Nathan, para de ficar encolhido no canto da copa! Você manda bem demais lá fora com os civis — solta um pouco o ar com o pessoal da equipe também!"`),
          mkLine(wild, `"D-desculpa, Yukari... você já nasceu sabendo conversar com todo mundo, eu preciso do uniforme pra não travar! Mas se precisar de reforço, meu cinto já tá pronto."`),
        ],
      };
    }
    if (
      isPair(heroA, heroB, 'agent_void', 'agent_wildcard') ||
      isPair(heroA, heroB, 'agent_void', 'agent_spectra')
    ) {
      const [voidHero, kid] = orderPair(heroA, heroB, 'agent_void');
      return {
        title: `⚡ Tio & ${g(kid, 'Sobrinho', 'Sobrinha')} Rossi: Void & ${kid.codename}`,
        badge: 'Família Rossi',
        kind: 'social',
        lines: [
          mkLine(
            kid,
            kid.id === 'agent_spectra'
              ? `"Tio Adam!! Não adianta fazer essa cara de bravo que eu sei que você se importa com a gente — quer apostar quem levanta mais peso, sua gravidade ou minha telecinese?"`
              : `"Tio Adam... você pega pesado nos treinos, mas eu sei que é porque não quer ver a gente cair lá fora. Valeu por segurar a linha."`,
          ),
          mkLine(
            voidHero,
            `"Tsc... não me chamem de 'tio' na frente dos novatos que eu perco a pose! ...Mas fiquem atentos lá fora. Ninguém encosta nos filhos do Nick."`,
          ),
        ],
      };
    }
    if (
      isPair(heroA, heroB, 'agent_trevor', 'agent_spectra') ||
      isPair(heroA, heroB, 'agent_trevor', 'agent_wildcard')
    ) {
      const [trevor, kid] = orderPair(heroA, heroB, 'agent_trevor');
      return {
        title: `🎖️ Tio Trevor & ${kid.codename}`,
        badge: 'Mentor & Família',
        kind: 'social',
        lines: [
          mkLine(
            kid,
            kid.id === 'agent_spectra'
              ? `"Tio Trevor!! Apliquei a varredura de perímetro policial que você me ensinou junto com a telecinese — nota dez ou vai mandar eu fazer mais flexão?"`
              : `"General... obrigado pelas dicas de leitura de terreno. Sem poderes de combate direto no começo, seu treinamento me ajudou demais."`,
          ),
          mkLine(
            trevor,
            kid.id === 'agent_spectra'
              ? `*sorriso discreto sob os óculos escuros* "Nota nove e meio, Yukari — só porque você ainda sorri demais no meio do cerco. Excelente execução tática."`
              : `"Postura firme, Nathan. Você já tem o sangue frio certo diante de hostis — agora confie nos companheiros à sua volta."`,
          ),
        ],
      };
    }
    if (familyBond === 'father_and_son_reaver_kael') {
      const [kael, reaver] = orderPair(heroA, heroB, 'agent_kael');
      return {
        title: '🩸 Sangue & Origem: Min-Jun Kael & Reaver',
        badge: 'Pai & Filho',
        kind: 'social',
        lines: [
          mkLine(kael, `"Eu cresci ouvindo que meu pai era um predador sem alma. Agora você senta aqui tentando segurar uma caneca... o que eu deveria sentir olhando pra você, Reaver?"`),
          mkLine(reaver, `*abaixa as garras devagar* "Reaver não sabe ser pai ainda... mas Reaver tem orgulho do sangue forte de Kael. Reaver quer ser bom por você."`),
        ],
      };
    }
    if (familyBond === 'adoptive_father_son_davey_echolight') {
      const [echo, cygni] = orderPair(heroA, heroB, 'agent_echolight');
      return {
        title: '🏡 Família Acker: Echolight & Cygni',
        badge: 'Pai Adotivo (Davey) & Filho',
        kind: 'social',
        lines: [
          mkLine(echo, `"Trabalhar ao lado do meu pai adotivo ainda tão jovem é surreal, Davey... Obrigado por tudo que você me ensinou sobre ser herói."`),
          mkLine(cygni, `Davey: "P-peraí, Gabriel?! Eu te adotei no futuro?! Que honra absurda!" — Tate: "Ei, só deixando registrado: você é filho SÓ do Davey, tá?! Eu sou no máximo o tio descolado dentro da cabeça dele!"`),
        ],
      };
    }
    if (isPair(heroA, heroB, 'agent_void', 'agent_eddie')) {
      const [voidHero, eddie] = orderPair(heroA, heroB, 'agent_void');
      return {
        title: '⚡ Irmãos: Void & Playlist',
        badge: 'Irmãos',
        kind: 'social',
        lines: [
          mkLine(voidHero, `"Acha mesmo que vai continuar bancando o irmão mais velho descolado comigo, Eddie? Eu treino o dobro do que você!"`),
          mkLine(eddie, `"Haha, relaxa, maninho! Pode dobrar a gravidade se quiser — contanto que não esqueça de curtir a vida de vez em quando."`),
        ],
      };
    }
    if (isPair(heroA, heroB, 'agent_void', 'agent_nick')) {
      const [voidHero, nick] = orderPair(heroA, heroB, 'agent_void');
      return {
        title: '🛡️ Irmãos Rossi: Void & Touchdown',
        badge: 'Irmãos',
        kind: 'social',
        lines: [
          mkLine(voidHero, `"Todo mundo na VICA olha pra mim e vê o irmão mais novo do Touchdown. Eu vou provar que sou forte por conta própria, Nick."`),
          mkLine(nick, `"Adam, eu sei melhor do que ninguém o tamanho do seu potencial. Não quero você na minha sombra — quero te ver brilhar do meu lado."`),
        ],
      };
    }
    if (isPair(heroA, heroB, 'agent_eddie', 'agent_trevor')) {
      const [eddie, trevor] = orderPair(heroA, heroB, 'agent_eddie');
      return {
        title: '🎖️ Irmãos Blake: Playlist & General',
        badge: 'Irmãos',
        kind: 'social',
        lines: [
          mkLine(eddie, `"Relaxa essa postura um segundo, Trevor! Você já tá parecendo sargento até na hora do café!"`),
          mkLine(trevor, `"E você ainda parece um moleque com fone no volume máximo, Eddie. ...Mas admito que você cresceu muito em campo."`),
        ],
      };
    }
  }

  // 6) Ramo dinâmico universal por personalidade (ALL 31 HEROES!)
  // Alterna quem inicia conforme variationIndex para parecer uma conversa viva dos dois lados!
  const [first, second] = v % 2 === 0 ? [heroA, heroB] : [heroB, heroA];
  const vFirst = getVoice(first);
  const vSecond = getVoice(second);

  if (options.context === 'dispatch' && (stage === 'dating' || stage === 'spark')) {
    return {
      title:
        stage === 'dating'
          ? `❤️ Casal em Ação: ${first.codename} & ${second.codename}`
          : `💘 Clima em Despacho: ${first.codename} & ${second.codename}`,
      badge: stage === 'dating' ? 'Namorando' : 'Clima Romântico',
      kind: stage === 'dating' ? 'romance' : 'flirt',
      lines: [
        mkLine(
          first,
          stage === 'dating'
            ? vFirst.dispatchDating(second.codename, call, second)
            : vFirst.dispatchSpark(second.codename, call, second),
        ),
        mkLine(
          second,
          stage === 'dating'
            ? vSecond.datingReply(first.codename, first)
            : vSecond.sparkReply(first.codename, first),
        ),
      ],
    };
  }

  if (stage === 'dating') {
    return {
      title: `❤️ Casal: ${first.codename} & ${second.codename}`,
      badge: 'Namorando',
      kind: 'romance',
      lines: [
        mkLine(first, vFirst.datingOpen(second.codename, second)),
        mkLine(second, vSecond.datingReply(first.codename, first)),
      ],
    };
  }

  if (stage === 'spark') {
    return {
      title: `💘 Clima Romântico: ${first.codename} & ${second.codename}`,
      badge: 'Clima Romântico',
      kind: 'flirt',
      lines: [
        mkLine(first, vFirst.sparkOpen(second.codename, second)),
        mkLine(second, vSecond.sparkReply(first.codename, first)),
      ],
    };
  }

  if (isRivalry) {
    return {
      title: `⚡ Rivalidade: ${first.codename} vs ${second.codename}`,
      badge: 'Atrito / Rivalidade',
      kind: 'conflict',
      lines: [
        mkLine(first, vFirst.rivalOpen(second.codename, second)),
        mkLine(second, vSecond.rivalReply(first.codename, first)),
      ],
    };
  }

  if (isBestFriends) {
    return {
      title: `✨ Melhores Amigos: ${first.codename} & ${second.codename}`,
      badge: 'Sintonia Máxima',
      kind: 'social',
      lines: [
        mkLine(first, vFirst.friendOpen(second.codename, second)),
        mkLine(second, vSecond.friendReply(first.codename, first)),
      ],
    };
  }

  return {
    title: `🤝 Colegas de Base: ${first.codename} & ${second.codename}`,
    badge: 'Convivência',
    kind: 'banter',
    lines: [
      mkLine(first, vFirst.friendOpen(second.codename, second)),
      mkLine(second, vSecond.friendReply(first.codename, first)),
    ],
  };
}
