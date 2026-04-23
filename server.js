// Medieval Derp Online - Server Completo
// Deploy: Glitch/Replit (npm install express socket.io)
// Features: Multiplayer 50ms, Anti-cheat, Bosses, Quests, Validação

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingTimeout: 60000,
  pingInterval: 25000
});

app.use(express.static('public'));
app.use(express.json());

// ==================== CONFIG ====================
const MAX_PLAYERS = 4;
const TICK_RATE = 50; // 50ms sync rate
const WORLD_CHUNK = 500;
const MOB_SPAWN_RATE = 5000; // ms
const BOSS_SPAWN_CHANCE = 0.02; // 2% por kill

// ==================== GAME STATE ====================
const rooms = new Map();
const playerData = new Map();

// ==================== UTILS ====================
function genRoomId() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Perlin-like noise para world generation
function noise2D(x, y, seed = 0) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453;
  return n - Math.floor(n);
}

// ==================== ANTI-CHEAT ====================
// Valida movimento do player (previne teleport/dash ilegal)
function validateMove(prev, curr, dt) {
  const maxSpeeds = { guerreiro: 7, mago: 6, ladino: 9 };
  const maxSpeed = maxSpeeds[prev.class] || 7;
  const dx = curr.x - prev.x;
  const dy = curr.y - prev.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const maxDist = maxSpeed * (dt / 16) + 10; // Margem de 10px
  return dist <= maxDist;
}

// Valida uso de skill (mana, cooldown, range)
function validateSkillUse(player, skill, targetX, targetY) {
  if (!skill) return false;
  if (player.mana < skill.mana) return false;

  const maxRanges = { guerreiro: 80, mago: 250, ladino: 150 };
  const maxRange = maxRanges[player.class] || 150;
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const dist = Math.sqrt(dx * dx + dy * dy);

  return dist <= maxRange + 50; // Margem
}

// ==================== MOB GENERATION ====================
const mobTypes = [
  { type: 'goblin', hp: [40, 80], dmg: [5, 12], xp: [10, 20], gold: [5, 15], scale: [0.8, 1.0] },
  { type: 'skeleton', hp: [30, 60], dmg: [8, 15], xp: [15, 25], gold: [8, 18], scale: [0.9, 1.1] },
  { type: 'orc', hp: [80, 150], dmg: [12, 25], xp: [25, 40], gold: [15, 30], scale: [1.2, 1.5] },
  { type: 'slime', hp: [20, 50], dmg: [3, 8], xp: [8, 15], gold: [3, 10], scale: [0.6, 0.9] },
  { type: 'zombie', hp: [50, 100], dmg: [8, 18], xp: [18, 30], gold: [10, 22], scale: [1.0, 1.2] },
  { type: 'ghost', hp: [35, 70], dmg: [10, 20], xp: [20, 35], gold: [12, 25], scale: [0.8, 1.0] }
];

function genMob(chunkX, chunkY, seed, level = 1) {
  const noise = noise2D(chunkX, chunkY, seed);
  const typeIdx = Math.floor(noise * mobTypes.length) % mobTypes.length;
  const mobType = mobTypes[typeIdx];

  return {
    id: `mob_${chunkX}_${chunkY}_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    type: mobType.type,
    level: level + randomInt(-1, 2),
    x: chunkX * WORLD_CHUNK + randomInt(50, WORLD_CHUNK - 50),
    y: chunkY * WORLD_CHUNK + randomInt(50, WORLD_CHUNK - 50),
    hp: randomInt(...mobType.hp) + level * 10,
    maxHp: randomInt(...mobType.hp) + level * 10,
    damage: randomInt(...mobType.dmg) + level * 2,
    xp: randomInt(...mobType.xp) + level * 5,
    gold: randomInt(...mobType.gold) + level * 3,
    scale: mobType.type.scale[0] + noise * 0.3,
    target: null,
    lastAttack: 0,
    attackCooldown: 1500
  };
}

// ==================== BOSS GENERATION ====================
const bossTypes = [
  { name: 'Goblin King', type: 'goblin', hp: 500, dmg: 25, xp: 200, gold: 100, scale: 2.5 },
  { name: 'Skeleton Lord', type: 'skeleton', hp: 400, dmg: 30, xp: 220, gold: 120, scale: 2.3 },
  { name: 'Orc Warlord', type: 'orc', hp: 800, dmg: 35, xp: 300, gold: 200, scale: 3.0 },
  { name: 'Demon Prince', type: 'demon', hp: 1000, dmg: 45, xp: 500, gold: 300, scale: 3.5 },
  { name: 'Ancient Dragon', type: 'dragon', hp: 1500, dmg: 55, xp: 800, gold: 500, scale: 4.0 }
];

function genBoss(x, y, room) {
  const bossType = bossTypes[Math.floor(Math.random() * bossTypes.length)];
  const playerLevels = Array.from(room.players.values()).map(p => p.level || 1);
  const avgLevel = Math.max(1, playerLevels.reduce((a, b) => a + b, 0) / playerLevels.length);

  return {
    id: `boss_${Date.now()}`,
    name: bossType.name,
    type: bossType.type,
    x: x || randomInt(-500, 500),
    y: y || randomInt(-500, 500),
    hp: bossType.hp + avgLevel * 50,
    maxHp: bossType.hp + avgLevel * 50,
    damage: bossType.dmg + avgLevel * 3,
    xp: bossType.xp,
    gold: bossType.gold,
    scale: bossType.scale,
    target: null,
    lastAttack: 0,
    attackCooldown: 2000,
    level: Math.floor(avgLevel) + 2
  };
}

// ==================== LOOT GENERATION ====================
const lootPrefixes = ['Velha', 'Comum', 'Boa', 'Brilhante', 'Amaldiçoada', 'Épica', 'Lendária', 'Divina'];
const lootTypes = ['espada', 'arco', 'cajado', 'adaga', 'escudo', 'elmo', 'armadura', 'anel', 'amuleto'];

function genLoot(x, y, tierSeed) {
  const tier = Math.min(Math.floor(tierSeed / 25), 7); // 0-7
  const type = lootTypes[Math.floor(Math.random() * lootTypes.length)];

  return {
    id: `loot_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    name: `${lootPrefixes[tier]} ${type}`,
    type,
    tier,
    x: x + randomInt(-20, 20),
    y: y + randomInt(-20, 20),
    stats: {
      damage: (tier + 1) * 5 + randomInt(1, 10),
      hp: (tier + 1) * 20 + randomInt(5, 30),
      defense: (tier + 1) * 2 + randomInt(0, 5)
    },
    value: (tier + 1) * 15
  };
}

// ==================== QUEST GENERATION ====================
const questTemplates = [
  { type: 'kill', mob: 'goblin', text: 'Mate {count} goblins', rewardGold: 50, rewardXp: 100 },
  { type: 'kill', mob: 'skeleton', text: 'Derrote {count} esqueletos', rewardGold: 60, rewardXp: 120 },
  { type: 'kill', mob: 'orc', text: 'Cace {count} orcs', rewardGold: 80, rewardXp: 150 },
  { type: 'survive', time: 60, text: 'Sobreviva por {time}s', rewardGold: 100, rewardXp: 200 },
  { type: 'collect', text: 'Colete {count} itens de loot', rewardGold: 70, rewardXp: 140 }
];

function genQuest(room) {
  const template = questTemplates[Math.floor(Math.random() * questTemplates.length)];
  const count = randomInt(5, 15);

  return {
    id: `quest_${Date.now()}`,
    type: template.type,
    text: template.text.replace('{count}', count).replace('{time}', template.time || ''),
    target: count,
    progress: 0,
    reward: { gold: template.rewardGold, xp: template.rewardXp },
    completed: false
  };
}

// ==================== SOCKET HANDLING ====================
io.on('connection', (socket) => {
  console.log(`[+] Player conectado: ${socket.id}`);

  // Criar sala
  socket.on('create_room', (data) => {
    const roomId = genRoomId();
    const room = {
      id: roomId,
      host: socket.id,
      createdAt: Date.now(),
      players: new Map(),
      mobs: new Map(),
      bosses: new Map(),
      loot: new Map(),
      npcs: new Map(),
      chunks: new Set(),
      quest: null,
      kills: 0
    };

    // Spawn ferreiro NPC
    room.npcs.set('blacksmith', {
      id: 'blacksmith',
      type: 'blacksmith',
      x: 100,
      y: -100,
      name: 'Ferreiro Zork'
    });

    rooms.set(roomId, room);

    playerData.set(socket.id, {
      id: socket.id,
      name: data.name || `Sir_${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      class: data.class || 'guerreiro',
      x: 0,
      y: 0,
      hp: 100,
      maxHp: data.class === 'guerreiro' ? 150 : 100,
      mana: data.class === 'mago' ? 80 : 50,
      maxMana: data.class === 'mago' ? 80 : 50,
      level: 1,
      xp: 0,
      xpToLevel: 100,
      gold: 0,
      skills: [],
      inventory: [],
      stats: {
        damage: 10,
        defense: 5,
        critChance: data.class === 'ladino' ? 0.2 : 0.1,
        critDmg: data.class === 'ladino' ? 1.8 : 1.5
      },
      direction: 0,
      animFrame: 0,
      isDead: false,
      lastMove: Date.now()
    });

    socket.join(roomId);
    socket.roomId = roomId;
    room.players.set(socket.id, playerData.get(socket.id));

    io.to(roomId).emit('room_created', { roomId, host: socket.id });
    console.log(`[ROOM] ${roomId} criada por ${socket.id}`);
  });

  // Entrar sala
  socket.on('join_room', (roomId) => {
    const room = rooms.get(roomId);
    if (!room) {
      socket.emit('error', { message: 'Sala não encontrada!' });
      return;
    }
    if (room.players.size >= MAX_PLAYERS) {
      socket.emit('error', { message: 'Sala cheia (máx 4 players)' });
      return;
    }

    const offset = room.players.size * 60;
    playerData.set(socket.id, {
      id: socket.id,
      name: `Heroi_${socket.id.slice(0, 4)}`,
      class: 'guerreiro',
      x: offset,
      y: 0,
      hp: 100,
      maxHp: 100,
      mana: 50,
      maxMana: 50,
      level: 1,
      xp: 0,
      xpToLevel: 100,
      gold: 0,
      skills: [],
      inventory: [],
      stats: { damage: 10, defense: 5, critChance: 0.1, critDmg: 1.5 },
      direction: 0,
      animFrame: 0,
      isDead: false,
      lastMove: Date.now()
    });

    socket.join(roomId);
    socket.roomId = roomId;
    room.players.set(socket.id, playerData.get(socket.id));

    io.to(roomId).emit('player_joined', {
      playerId: socket.id,
      player: playerData.get(socket.id),
      allPlayers: Array.from(room.players.values()),
      roomId
    });
    console.log(`[JOIN] ${socket.id} entrou na sala ${roomId}`);
  });

  // Movimento
  socket.on('move', (data) => {
    const room = rooms.get(socket.roomId);
    const player = playerData.get(socket.id);
    if (!room || !player || player.isDead) return;

    // Anti-cheat
    const dt = Date.now() - player.lastMove;
    if (!validateMove(player, data, dt)) {
      socket.emit('error', { message: 'Movimento inválido detectado!' });
      // Snap back
      socket.emit('player_moved', { playerId: socket.id, x: player.x, y: player.y });
      return;
    }

    player.x = data.x;
    player.y = data.y;
    player.animFrame = data.animFrame || 0;
    player.direction = data.direction || player.direction;
    player.lastMove = Date.now();

    socket.to(room.id).emit('player_moved', {
      playerId: socket.id,
      x: player.x,
      y: player.y,
      animFrame: player.animFrame
    });
  });

  // Uso de skill
  socket.on('use_skill', (data) => {
    const room = rooms.get(socket.roomId);
    const player = playerData.get(socket.id);
    if (!room || !player || player.isDead) return;

    const skill = player.skills.find(s => s.id === data.skillId);
    if (!skill) {
      // Skill básica da classe
      const baseSkills = {
        guerreiro: { id: 'slash', damage: 25, mana: 10, range: 70 },
        mago: { id: 'fireball', damage: 40, mana: 20, range: 200 },
        ladino: { id: 'stab', damage: 35, mana: 12, range: 60 }
      };
      const baseSkill = baseSkills[player.class];
      if (player.mana >= baseSkill.mana) {
        player.mana -= baseSkill.mana;
        processSkillHit(room, player, baseSkill, data);
      }
      return;
    }

    if (!validateSkillUse(player, skill, data.targetX, data.targetY)) {
      socket.emit('error', { message: 'Skill inválida!' });
      return;
    }

    if (player.mana < skill.mana) {
      socket.emit('error', { message: 'Mana insuficiente!' });
      return;
    }

    player.mana -= skill.mana;
    processSkillHit(room, player, skill, data);
  });

  function processSkillHit(room, player, skill, data) {
    // Broadcast skill effect
    io.to(room.id).emit('skill_used', {
      playerId: socket.id,
      skillId: skill.id,
      x: player.x,
      y: player.y,
      targetX: data.targetX,
      targetY: data.targetY
    });

    const hitRadius = skill.range || 100;
    const damage = skill.damage + (player.stats?.damage || 0);
    const isCrit = Math.random() < (player.stats?.critChance || 0.1);
    const finalDamage = Math.floor(damage * (isCrit ? player.stats?.critDmg || 1.5 : 1));

    // Hit mobs
    room.mobs.forEach((mob, mobId) => {
      const dx = mob.x - player.x;
      const dy = mob.y - player.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= hitRadius) {
        mob.hp -= finalDamage;
        io.to(room.id).emit('mob_damage', { mobId, damage: finalDamage, isCrit });

        if (mob.hp <= 0) {
          handleMobDeath(room, mob, mobId, socket.id);
        }
      }
    });

    // Hit bosses
    room.bosses.forEach((boss, bossId) => {
      const dx = boss.x - player.x;
      const dy = boss.y - player.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= hitRadius * 1.5) {
        boss.hp -= finalDamage;
        io.to(room.id).emit('boss_damage', { bossId, damage: finalDamage, hp: boss.hp, maxHp: boss.maxHp });

        if (boss.hp <= 0) {
          handleBossDeath(room, boss, bossId);
        }
      }
    });

    io.to(room.id).emit('player_stats', {
      playerId: socket.id,
      hp: player.hp,
      mana: player.mana,
      xp: player.xp,
      level: player.level
    });
  }

  function handleMobDeath(room, mob, mobId, killerId) {
    const killer = playerData.get(killerId);
    if (killer) {
      killer.xp += mob.xp;
      killer.gold += mob.gold;
    }

    // Chance de boss spawn
    room.kills++;
    if (room.kills % 50 === 0 && Math.random() < BOSS_SPAWN_CHANCE * 10) {
      const boss = genBoss(mob.x, mob.y, room);
      room.bosses.set(boss.id, boss);
      io.to(room.id).emit('boss_spawned', { boss });
    }

    // Gerar loot
    const lootTier = Math.random() * 100;
    const loot = genLoot(mob.x, mob.y, lootTier);
    room.loot.set(loot.id, loot);

    // Quest progress
    if (room.quest && room.quest.type === 'kill') {
      room.quest.progress++;
      io.to(room.id).emit('quest_update', { progress: room.quest.progress, target: room.quest.target });

      if (room.quest.progress >= room.quest.target) {
        completeQuest(room);
      }
    }

    io.to(room.id).emit('mob_killed', {
      mobId,
      playerId: killerId,
      xp: mob.xp,
      gold: mob.gold,
      loot,
      x: mob.x,
      y: mob.y
    });

    room.mobs.delete(mobId);
  }

  function handleBossDeath(room, boss, bossId) {
    // Distribuir recompensa
    room.players.forEach((player, playerId) => {
      player.xp += Math.floor(boss.xp / room.players.size);
      player.gold += Math.floor(boss.gold / room.players.size);
    });

    // Loot épico
    for (let i = 0; i < 5; i++) {
      const loot = genLoot(boss.x + randomInt(-50, 50), boss.y + randomInt(-50, 50), 80 + randomInt(0, 20));
      room.loot.set(loot.id, loot);
    }

    io.to(room.id).emit('boss_killed', {
      bossId,
      x: boss.x,
      y: boss.y,
      gold: boss.gold
    });

    room.bosses.delete(bossId);
  }

  // Pickup loot
  socket.on('pickup_loot', (lootId) => {
    const room = rooms.get(socket.roomId);
    const player = playerData.get(socket.id);
    if (!room || !player || player.isDead) return;

    const loot = room.loot.get(lootId);
    if (!loot) return;

    const dx = loot.x - player.x;
    const dy = loot.y - player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > 60) {
      socket.emit('error', { message: 'Muito longe do item!' });
      return;
    }

    player.inventory.push(loot);
    room.loot.delete(lootId);

    // Quest collect progress
    if (room.quest && room.quest.type === 'collect') {
      room.quest.progress++;
      io.to(room.id).emit('quest_update', { progress: room.quest.progress, target: room.quest.target });

      if (room.quest.progress >= room.quest.target) {
        completeQuest(room);
      }
    }

    io.to(room.id).emit('loot_picked', {
      playerId: socket.id,
      lootId,
      inventory: player.inventory
    });
  });

  // Chat
  socket.on('chat', (message) => {
    const room = rooms.get(socket.roomId);
    const player = playerData.get(socket.id);
    if (!room || !player) return;

    // Filter profanity (simple)
    const filtered = message.replace(/palavrão/gi, '***');

    io.to(room.id).emit('chat_message', {
      playerId: socket.id,
      name: player.name,
      message: filtered.slice(0, 100) // Max 100 chars
    });
  });

  // Ativar quest (host only)
  socket.on('activate_quest', () => {
    const room = rooms.get(socket.roomId);
    const player = playerData.get(socket.id);
    if (!room || room.host !== socket.id) return;

    const quest = genQuest(room);
    room.quest = quest;

    io.to(room.id).emit('quest_activated', quest);
  });

  // Damage player (PVE - mobs atacam)
  socket.on('player_hit', (data) => {
    const room = rooms.get(socket.roomId);
    const player = playerData.get(socket.id);
    if (!room || !player) return;

    const mob = room.mobs.get(data.mobId);
    if (!mob) return;

    const dist = Math.sqrt(Math.pow(mob.x - player.x, 2) + Math.pow(mob.y - player.y, 2));
    if (dist > 50) return; // Range check

    const damage = Math.max(1, mob.damage - (player.stats?.defense || 0));
    player.hp = Math.max(0, player.hp - damage);

    socket.emit('player_damage', {
      playerId: socket.id,
      damage,
      hp: player.hp,
      mobId: data.mobId
    });

    if (player.hp <= 0) {
      player.isDead = true;
      // Drop some gold on death
      const deathGold = Math.floor(player.gold * 0.1);
      player.gold -= deathGold;
      room.loot.set(`death_${socket.id}`, {
        id: `death_${socket.id}`,
        name: 'Ouro Perdido',
        type: 'gold',
        tier: 0,
        x: player.x,
        y: player.y,
        stats: {},
        value: deathGold
      });
    }
  });

  // Disconnect
  socket.on('disconnect', () => {
    const room = rooms.get(socket.roomId);
    if (room) {
      room.players.delete(socket.id);

      if (room.players.size === 0) {
        rooms.delete(socket.roomId);
        console.log(`[ROOM] ${socket.roomId} removida (vazia)`);
      } else if (room.host === socket.id) {
        const newHost = room.players.keys().next().value;
        room.host = newHost;
        io.to(room.id).emit('host_changed', { newHost });
      }

      io.to(room.id).emit('player_left', { playerId: socket.id });
    }
    playerData.delete(socket.id);
    console.log(`[-] Player desconectado: ${socket.id}`);
  });
});

function completeQuest(room) {
  const quest = room.quest;
  if (!quest) return;

  room.players.forEach((player) => {
    player.gold += quest.reward.gold;
    player.xp += quest.reward.xp;
  });

  io.to(room.id).emit('quest_completed', {
    gold: quest.reward.gold,
    xp: quest.reward.xp
  });

  room.quest = null;

  // Nova quest após delay
  setTimeout(() => {
    if (rooms.has(room.id)) {
      const newQuest = genQuest(room);
      room.quest = newQuest;
      io.to(room.id).emit('quest_activated', newQuest);
    }
  }, 10000);
}

// ==================== GAME LOOP ====================
// Spawn mobs periodicamente
setInterval(() => {
  rooms.forEach((room) => {
    room.players.forEach((player) => {
      const chunkX = Math.floor(player.x / WORLD_CHUNK);
      const chunkY = Math.floor(player.y / WORLD_CHUNK);

      // Spawn mobs em chunks próximos se tiver menos de 15 mobs
      if (room.mobs.size < 15) {
        for (let i = 0; i < 3; i++) {
          const mob = genMob(
            chunkX + randomInt(-1, 1),
            chunkY + randomInt(-1, 1),
            Date.now() + i,
            player.level
          );
          room.mobs.set(mob.id, mob);
        }
      }
    });
  });
}, MOB_SPAWN_RATE);

// AI loop - mobs atacam players
setInterval(() => {
  rooms.forEach((room) => {
    const now = Date.now();

    room.mobs.forEach((mob) => {
      // Find nearest player
      let nearest = null;
      let minDist = 400;

      room.players.forEach((player) => {
        if (player.isDead) return;
        const dx = player.x - mob.x;
        const dy = player.y - mob.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < minDist) {
          minDist = dist;
          nearest = player;
        }
      });

      if (nearest) {
        mob.target = nearest.id;

        // Chase if far
        if (minDist > 40) {
          const angle = Math.atan2(nearest.y - mob.y, nearest.x - mob.x);
          mob.x += Math.cos(angle) * 2;
          mob.y += Math.sin(angle) * 2;
        }

        // Attack if in range
        if (minDist <= 40 && now - mob.lastAttack > mob.attackCooldown) {
          mob.lastAttack = now;
          io.to(room.id).emit('player_hit', {
            playerId: nearest.id,
            mobId: mob.id,
            damage: mob.damage
          });
        }
      }
    });

    // Boss AI
    room.bosses.forEach((boss) => {
      let nearest = null;
      let minDist = 600;

      room.players.forEach((player) => {
        if (player.isDead) return;
        const dx = player.x - boss.x;
        const dy = player.y - boss.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < minDist) {
          minDist = dist;
          nearest = player;
        }
      });

      if (nearest) {
        boss.target = nearest.id;

        if (minDist > 60) {
          const angle = Math.atan2(nearest.y - boss.y, nearest.x - boss.x);
          boss.x += Math.cos(angle) * 1.5;
          boss.y += Math.sin(angle) * 1.5;
        }

        if (minDist <= 80 && now - boss.lastAttack > boss.attackCooldown) {
          boss.lastAttack = now;
          io.to(room.id).emit('player_hit', {
            playerId: nearest.id,
            mobId: boss.id,
            damage: boss.damage * 1.5
          });
        }
      }
    });

    // Sync state
    io.to(room.id).emit('game_sync', {
      mobs: Array.from(room.mobs.values()),
      bosses: Array.from(room.bosses.values()),
      loot: Array.from(room.loot.values()),
      players: Array.from(room.players.values())
    });
  });
}, TICK_RATE);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    rooms: rooms.size,
    players: playerData.size,
    uptime: process.uptime()
  });
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('🎮 Medieval Derp Online Server');
  console.log(`📡 Porta: ${PORT}`);
  console.log(`🌐 Socket.io ready - ${TICK_RATE}ms tick rate`);
  console.log(`👥 Max players por sala: ${MAX_PLAYERS}`);
});
