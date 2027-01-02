# Lista Técnica de Sprite Sheets — Autobattle Pixel-Art (Etapa 4)

> **Como substituir os placeholders pela arte final:** basta salvar os pares `PNG + JSON` dentro de `public/art/sprites/`. O motor (`SpriteSheetLoader.ts`) detecta automaticamente cada arquivo, aplica espelhamento horizontal por direção (`facing`), interpola os frames por estado e mantém fallback silencioso para os placeholders geométricos enquanto alguma sheet ainda não tiver sido colocada. **Nenhuma linha de código precisa ser alterada.**

---

## 1. Padrão Técnico & Formato do JSON

- **Pasta destino:** `public/art/sprites/`
- **Nomenclatura obrigatória:** `<spriteId>.png` + `<spriteId>.json`
- **Tamanho do frame — Heróis (e formas alternativas):** `48 × 48 px`
- **Tamanho do frame — Chefões (Bosses):** `96 × 96 px`
- **Orientação padrão:** personagem olhando para a **direita** (`facing = +1`); o motor espelha automaticamente para a esquerda.
- **Estados obrigatórios (7 linhas ou tracks no JSON):**

| Linha (`row`) | Estado (`SpriteState`) | Frames recomendados | Loop | FPS sugerido |
|---:|---|---:|---|---:|
| `0` | `idle` | 4 | Sim | 6–8 |
| `1` | `walk` | 6 | Sim | 10 |
| `2` | `attack` | 4 | Não | 12 |
| `3` | `skill` | 4 | Não | 10 |
| `4` | `ultimate` | 6 | Não | 10 |
| `5` | `hurt` | 2 | Não | 10 |
| `6` | `death` | 4 | Não | 8 |

> **Tamanho total da grade sugerida (7 linhas × 6 colunas máx.):**
> - Herói: **`288 × 336 px`** (30 frames úteis em células de `48 × 48 px`)
> - Chefão: **`576 × 672 px`** (30 frames úteis em células de `96 × 96 px`)

### Exemplo de `<spriteId>.json` (grade uniforme)
```json
{
  "frameWidth": 48,
  "frameHeight": 48,
  "fps": 8,
  "states": {
    "idle":     { "row": 0, "frames": 4, "loop": true },
    "walk":     { "row": 1, "frames": 6, "loop": true, "fps": 10 },
    "attack":   { "row": 2, "frames": 4, "loop": false, "fps": 12 },
    "skill":    { "row": 3, "frames": 4, "loop": false, "fps": 10 },
    "ultimate": { "row": 4, "frames": 6, "loop": false, "fps": 10 },
    "hurt":     { "row": 5, "frames": 2, "loop": false, "fps": 10 },
    "death":    { "row": 6, "frames": 4, "loop": false, "fps": 8 }
  }
}
```
*(Também aceita lista explícita de retângulos `{ "x", "y", "w", "h" }` em `frames`, compatível com Aseprite/TexturePacker.)*

---

## 2. Sprite Sheets de Heróis — `48 × 48 px` (35 Heróis + 1 Forma Alternativa = 36 Sheets)

### Campanha Skyfall (11 + 1 forma alternativa = 12 sheets)
| Sprite ID (arquivos `.png` + `.json`) | Herói / Forma | Frame | Frames totais (7 estados) |
|---|---|---:|---:|
| `agent_nick` | Nick "Touchdown" Rossi | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_eddie` | Eddie "Playlist" Blake | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_sofia` | Sofia "Shinigami Girl" Valentine (forma normal) | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_sofia_spectral` | Sofia "Shinigami Girl" — **Forma do Cavaleiro** (Nv.03) | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_yuriko` | Yuriko "Yatagarasu" Murakami | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_trevor` | Trevor "General" Blake | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_cygni` | Davey/Tate "Cygni" Acker | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_hai` | Hai "Dumbell" Nguyen | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_ember` | Scarlet "Ember" del Carmo | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_vector` | Lee "Vector" Makarov | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_crow` | Nay "Shifter" Rosenfold | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_reaver` | Reaver | 48×48 | 30 (4/6/4/4/6/2/4) |

### Campanha Supernovas (14 sheets)
| Sprite ID (arquivos `.png` + `.json`) | Herói | Frame | Frames totais (7 estados) |
|---|---|---:|---:|
| `agent_tyler` | Tyler Blake | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_onfire` | Samantha "On Fire" Blake | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_antonella` | Antonella Diamant | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_cyberpunk` | Cyberpunk | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_void` | Adam "Void" Rossi | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_echolight` | Gabriel "Echolight" Acker | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_kael` | Min-Jun Kael | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_ruptura` | Lucas Mendes ("Ruptura") | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_singularidade` | Victor Dexter White ("Singularidade") | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_wildcard` | Nathan "Wildcard" Rossi | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_spectra` | Yukari "Spectra" Rossi | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_frostbite` | Frostbite | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_mistshot` | Mist Shot | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_zap` | Zap | 48×48 | 30 (4/6/4/4/6/2/4) |

### Campanha Os Piores (10 sheets)
| Sprite ID (arquivos `.png` + `.json`) | Herói | Frame | Frames totais (7 estados) |
|---|---|---:|---:|
| `agent_latex` | Rogério "Latex Man" Virgulino | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_pedro` | Pedro "Pedro Pedreiro" Martins | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_zumbi` | Michel "Zumbi Específico" Teló | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_vladimpala` | Vladimpala | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_headshot` | Robson Junior "Headshot" | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_cornelio` | Cornélio "Gigante Cornélio" de Souza | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_espremedor` | Jeremy "Espremedor" Sniles | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_remix` | Carmen "Remix" Tulipp | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_ervas` | Ernesto "E.R.V.A.S." da Silva (+ Maya) | 48×48 | 30 (4/6/4/4/6/2/4) |
| `agent_focototal` | Luke "Foco Total" Kennet | 48×48 | 30 (4/6/4/4/6/2/4) |

---

## 3. Sprite Sheets de Chefões (Bosses) — `96 × 96 px` (16 Sheets)

### Chefões Skyfall (6 sheets)
| Sprite ID (arquivos `.png` + `.json`) | Chefão | Frame | Frames totais (7 estados) |
|---|---|---:|---:|
| `boss_jake` | Voltage (Jake) | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_labareda` | Blaze | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_marshall` | Marshall Rossi | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_reaver` | Reaver (Boss) | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_yuriko` | Yuriko (Boss) | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_aranha_gigante` | Bloodweb | 96×96 | 30 (4/6/4/4/6/2/4) |

### Chefões Supernovas (10 sheets)
| Sprite ID (arquivos `.png` + `.json`) | Chefão | Frame | Frames totais (7 estados) |
|---|---|---:|---:|
| `boss_cataclisma` | Dr. Cataclisma | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_valkor` | Valkor | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_dinamite` | Irmãos Dinamite | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_nexus` | Nexus A.I. | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_videogamer` | Videogamer | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_willkill` | Will Kill | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_lombard_mafra` | Renan Lombard & Pr. Mafra | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_conde_vlad` | Conde Vlad | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_harley` | Agente Harley (FBI) | 96×96 | 30 (4/6/4/4/6/2/4) |
| `boss_toni` | Diabo | 96×96 | 30 (4/6/4/4/6/2/4) |

---

## 4. Efeitos Especiais Dedicados — Kit da Shinigami Girl (`public/art/sprites/vfx/`)

Atualmente desenhados via Canvas pixel-art com fallback nativo; quando quiser arte dedicada:

| Arquivo sugerido | Uso | Tamanho do frame | Frames sugeridos |
|---|---|---:|---:|
| `vfx_sofia_getsuga.png` (+ `.json`) | Projétil do **Getsuga** (linha de 70 px) | 32×32 | 4 frames (loop) |
| `vfx_sofia_death_zone.png` (+ `.json`) | Círculo no chão de **Domínio da Morte** (raio 40 px) | 96×64 | 6 frames (loop) |
| `vfx_sofia_shove_arm.png` (+ `.json`) | Braço demoníaco da suprema **Decreto do Quarto Cavaleiro** | 128×32 | 6 frames (estende + impacto) |
| `vfx_sofia_death_marks.png` (+ `.json`) | Contador de **Marcas da Morte** sobre o boss (estados `0` a `5`) | 32×16 | 6 frames (1 por contagem 0..5) |

---

## 5. Resumo Quantitativo Total
- **Heróis (`48×48`):** 35 heróis + 1 forma espectral da Shinigami Girl = **36 sprite sheets**
- **Chefões (`96×96`):** 16 chefões = **16 sprite sheets**
- **VFX dedicados da Shinigami Girl:** **4 sprite sheets** (mais a forma espectral já listada acima)
- **Total geral:** **56 sprite sheets** (PNG + JSON), todas opcionais e carregadas progressivamente com fallback automático para os placeholders.
