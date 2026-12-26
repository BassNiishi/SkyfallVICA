# VICA — Central de Despacho (Demo Jogável)

## Como jogar (Jeito Fácil — 2 cliques)

1. Abra a pasta do projeto (`d:\Skyfall Despacho`).
2. Dê **dois cliques** no arquivo **`JOGAR.bat`**.
3. Uma janela preta vai abrir e, em 2 segundos, o jogo vai abrir automaticamente no seu navegador!

> **Importante:** deixe a janela preta aberta enquanto estiver jogando. Quando quiser encerrar o jogo, basta fechar a janela preta e a aba do navegador.
> Seu progresso é salvo automaticamente no navegador (você pode usar **Continuar** no Menu Principal da próxima vez).

---

## Como funciona o jogo

Você é um operador da **VICA** (fundação secreta governamental de super-humanos).
- **Menu Principal:** escolha **Continuar**, **Novo Jogo** ou **Configurações**.
- **Central de Operações:** selecione uma ocorrência no mapa ou na lista, clique nos heróis disponíveis para montarem a equipe, confira a chance estimada no gráfico radar e clique em **Confirmar Despacho**.
- **Afinidade do Touchdown:** clique em **★ Afinidade** no topo para ver a afinidade de Nick com cada colega (quanto maior a afinidade, mais atributos e estilos de luta ele copia).
- **Base VICA:** use a verba das missões em **🏛 Base VICA** para construir instalações (Centro de Treinamento, Área de Lazer, Ala Médica, Sala de Inteligência) e contratar novos heróis.
- **Aerovane Skyfall (Boss Fight):** conclua 3 missões com sucesso para desbloquear a aba **Aerovane Skyfall** e enfrentar o boss mutante elétrico **Jake** em autobatalha com até 5 heróis!
- **Ritmo:** use os botões `Pausar`, `1x`, `2x`, `4x` ou `+10s` no topo para controlar a velocidade do turno.

---

## Substituir retratos no futuro

Os 5 heróis usam placeholders vetoriais por enquanto. Para colocar imagens depois, coloque os arquivos em `public/assets/characters/` e configure `portraitPath` em `src/data/heroes.ts`.

---

## (Opcional) Comandos para desenvolvimento

Se quiser rodar manualmente pelo terminal:
- `npm.cmd run dev` — inicia o jogo localmente
- `npm.cmd test` — roda os testes automáticos do motor de regras
- `npm.cmd run build` — gera a versão pronta para publicação (`dist/`)
