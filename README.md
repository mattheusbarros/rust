# ⚔️ Medieval Derp Online

MMO Action-RPG medieval cômico/leve em HTML5 Canvas + Socket.io

## 🎮 Features

### Gameplay Core
- **3 Classes**: Guerreiro (⚔️), Mago (🔥), Ladino (🗡️)
- **Farm Loop**: Mate mobs → XP + Ouro + Loot → Level Up → Novas Skills
- **4 Skills Slots**: Use habilidades com cooldown e custo de mana
- **Fusão de Skills**: Ferreiro funde 2 skills em 1 poderosa
- **Inventário**: Sistema de loot tiers (Comum → Lendário)

### Multiplayer
- **Salas até 4 players**: Crie ou entre em salas com ID único
- **Sync 50ms**: Movimentos e ações sincronizadas
- **Chat em tempo real**: Tecla Enter ou touch
- **Coop**: Bosses compartilhados, loot justo

### Mundo Procedural
- **Chunks 500x500px**: Geração infinita com noise
- **Biomes**: Floresta, Planície, Terras Escuras
- **Mobs Variados**: Goblin, Skeleton, Orc, Slime, Zombie, Ghost
- **Bosses**: Spawn raro com recompensas épicas

### Sistema de Combate
- **Joystick Virtual**: Movimento suave touch/keyboard
- **Skills por Classe**: Cada classe tem habilidades únicas
- **Cooldowns**: Sistema de recarga visual
- **Crítico**: Chance e dano crítico por classe
- **Partículas**: Feedback visual de hits/skills

## 🚀 Como Rodar

### Local
```bash
cd rust-online
npm install
npm start
# Acesse http://localhost:3000
```

### Deploy Grátis

**Glitch:**
1. Crie novo projeto em [glitch.com](https://glitch.com)
2. Importe os arquivos `server.js`, `package.json`, `public/index.html`
3. O servidor inicia automaticamente

**Replit:**
1. Crie repl Node.js
2. Cole os arquivos
3. Run → URL pública automática

## 📁 Estrutura

```
rust-online/
├── server.js          # Servidor Socket.io (20kb)
├── package.json       # Dependencies
├── public/
│   └── index.html     # Jogo completo (45kb)
└── README.md          # Este arquivo
```

## 🎮 Controles

| Mobile | Desktop |
|--------|---------|
| Joystick esquerdo (touch) | WASD / Setas |
| Skills (toque direita) | 1, 2, 3, 4 |
| Swipe up inventário | Tecla I |
| Chat (touch) | Enter |

## 📊 Specs Técnicas

- **Canvas 2D**: Renderização top-down
- **60 FPS**: Otimizado para mobile low-end
- **Socket.io 4.5**: Multiplayer em tempo real
- **Anti-cheat**: Validação server-side de movimento/skills
- **Web Audio API**: Sons sintetizados (sem assets externos)

## 🎯 Sistema de Skills

### Base por Classe
```javascript
Guerreiro: Slash (⚔️), Shield Bash (🛡️)
Mago: Fireball (🔥), Ice Bolt (❄️)
Ladino: Stab (🗡️), Dash (💨)
```

### Skills Avançadas (Level Up)
- **Guerreiro**: Spin To Win, Yeet Shield, Ground Slam, Berserk, Charge
- **Mago**: Meteor Shower, Polymorph, Time Warp, Lightning Chain, Blizzard
- **Ladino**: Shadow Clone, Poison Dart, Teleport Stab, Smoke Bomb, Assassinate

### Fusões (Ferreiro)
```
Fireball + Whip = Fiery Lash (🔥)
Dash + Shield Bash = Ram Tank (🛡️)
Stab + Poison Dart = Venom Strike (☠️)
+ 5 combinações secretas
```

## 🏆 Quests

- **Kill Quests**: Mate X mobs específicos
- **Survive Quests**: Sobreviva por X segundos
- **Collect Quests**: Colete X itens de loot

Recompensas: Ouro + XP + Chance de loot raro

## 🎨 UI/UX

- **Wild Rift Bars**: HP (vermelho), Mana (azul), XP (dourado)
- **Minimap 150px**: Radar com players, mobs, loot, NPCs
- **Notificações**: Toast animations para eventos
- **Cutscenes**: Fade in/out para quests/bosses
- **Tutorial**: 6 passos interativos

## 📱 Mobile-First

- Touch action: none (previne zoom/scroll)
- Joystick zone responsivo
- Botões grandes (65px minimum)
- Layout adaptativo
- Performance otimizada (partículas limitadas)

## 🔧 Configurações do Servidor

```javascript
MAX_PLAYERS = 4        // Por sala
TICK_RATE = 50         // ms (20 updates/sec)
WORLD_CHUNK = 500      // px
MOB_SPAWN_RATE = 5000  // ms
BOSS_SPAWN_CHANCE = 0.02 // 2% por kill
```

## 🐛 Bugs Conhecidos

- [ ] Assets PNG não carregam (Unsplash API instável)
- [ ] Chat mobile pode sobrepor joystick
- [ ] Boss HP bar não sync perfeita

## 📝 TODO

- [ ] Mais sons (Web Audio API)
- [ ] Sistema de amigos
- [ ] Leaderboard global
- [ ] Mais biomes e mobs
- [ ] Eventos sazonais
- [ ] Sistema de guildas

## 📄 Licença

MIT - Use e modifique livremente!

## 🙏 Créditos

- Socket.io: Multiplayer
- Canvas API: Renderização
- Web Audio API: Sons
- Unsplash/Pixabay: Assets (opcional)

---

**Divirta-se farming! 🎮⚔️**
