# Placeholders de Retratos — Elenco VICA

Este diretório está reservado para os retratos futuros dos agentes da VICA.
No protótipo atual, cada personagem renderiza um **placeholder visual vetorial** configurado em `src/data/heroes.ts` (`portraitPlaceholder` e `portraitPath`).

Para substituir um placeholder por arte definitiva no futuro:
1. Adicione a imagem correspondente (ex.: `agent_eddie.png`, `agent_nick.png`, `agent_yuriko.png`, `agent_sofia.png`, `agent_trevor.png`) nesta pasta.
2. Atualize `portraitPath` em `src/data/heroes.ts` para apontar para `/assets/characters/<arquivo>`.
3. O componente `HeroAvatarPlaceholder` detecta automaticamente se a imagem foi carregada e faz fallback elegante para o placeholder caso ela não exista.
