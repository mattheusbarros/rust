// Medieval MMO Server - Socket.io + Anti-cheat validation
// Deploy grátis: Glitch/Replit (npm install express socket.io)

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static('public'));

// Game state
const rooms = new Map(); // roomId -> { players, mobs, loot, quests }
const playerData = new Map(); // socketId -> { id, name, class, stats }

// Config
const MAX_PLAYERS = 4;
const TICK_RATE = 50; // 50ms sync
const WORLD_CHUNK = 500;

// Helper: Generate unique room ID
function genRoomId() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

// Helper: Validate player movement (anti-cheat)
function validateMove(prev, curr, dt) {
  const maxSpeed = 8; // pixels/frame
  const dx = curr.x - prev.x;
  const dy = curr.y - prev.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  return dist <= maxSpeed * (dt / 16); // Normalize to 60fps
}

// Helper: Generate procedural mob
function genMob(chunkX, chunkY, seed) {
  const types = ['goblin', 'skeleton', 'orc', 'slime'];
  const type = types[(seed + chunkX + chunkY) % types.length];
  const scale = 0.8 + (seed % 3) * 0.2;
  return {
    id: `mob_${chunkX}_${chunkY}_${seed}`,
    type,
    x: chunkX * WORLD_CHUNK + (seed % WORLD_CHUNK),
    y: chunkY * WORLD_CHUNK + ((seed * 7) % WORLD_CHUNK),
    hp: 50 + (seed % 50),
    maxHp: 50 + (seed % 50),
    damage: 5 + (seed % 10),
    xp: 10 + (seed % 20),
    gold: 5 + (seed % 15),
    scale,
    target: null
  };
}

// Helper: Generate procedural loot
function genLoot(x, y, tier) {
  const rarities = ['comum', 'raro', 'epico', 'lendario'];
  const prefixes = ['Velha', 'Brilhante', 'Amaldiçoada', 'Lendária'];
  const types = ['espada', 'arco', 'cajado', 'adaga', 'escudo'];
  const tierIdx = Math.min(tier, 3);

  return {
    id: `loot_${Date.now()}_${Math.random()}`,
    name: `${prefixes[tierIdx]} ${types[Math.floor(Math.random() * types.length)]}`,
    type: types[Math.floor(Math.random() * types.length)],
    tier: tierIdx,
    x, y,
    stats: {
      damage: (tierIdx + 1) * 5 + Math.floor(Math.random() * 10),
      hp: (tierIdx + 1) * 20 + Math.floor(Math.random() * 30)
    }
  };
}

// Socket handling
io.on('connection', (socket) => {
  console.log(`Player connected: ${socket.id}`);

  // Create/join room
  socket.on('create_room', (data) => {
    const roomId = genRoomId();
    rooms.set(roomId, {
      id: roomId,
      host: socket.id,
      players: new Map(),
      mobs: new Map(),
      loot: new Map(),
      quests: [],
      chunks: new Set()
    });

    playerData.set(socket.id, {
      id: socket.id,
      name: data.name || `Sir ${['Bobo', 'Noodles', 'Pickles', 'Derp'][Math.floor(Math.random() * 4)]}`,
      class: data.class || 'guerreiro',
      x: 0, y: 0,
      hp: 100, maxHp: 100,
      mana: 50, maxMana: 50,
      level: 1, xp: 0,
      gold: 0,
      skills: [],
      inventory: []
    });

    socket.join(roomId);
    socket.roomId = roomId;

    io.to(roomId).emit('room_created', { roomId, host: socket.id });
    console.log(`Room ${roomId} created by ${socket.id}`);
  });

  socket.on('join_room', (roomId) => {
    const room = rooms.get(roomId);
    if (!room || room.players.size >= MAX_PLAYERS) {
      socket.emit('error', { message: 'Sala cheia ou não existe' });
      return;
    }

    playerData.set(socket.id, {
      id: socket.id,
      name: `Player_${socket.id.slice(0, 4)}`,
      class: 'guerreiro',
      x: room.players.size * 50, y: 0,
      hp: 100, maxHp: 100,
      mana: 50, maxMana: 50,
      level: 1, xp: 0,
      gold: 0,
      skills: [],
      inventory: []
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
    console.log(`${socket.id} joined ${roomId}`);
  });

  // Player movement (validated server-side)
  socket.on('move', (data) => {
    const room = rooms.get(socket.roomId);
    const player = playerData.get(socket.id);
    if (!room || !player) return;

    // Anti-cheat validation
    if (!validateMove({ x: player.x, y: player.y }, data, TICK_RATE)) {
      socket.emit('error', { message: 'Movimento inválido!' });
      return;
    }

    player.x = data.x;
    player.y = data.y;
    player.animFrame = data.animFrame || 0;

    socket.to(room.id).emit('player_moved', {
      playerId: socket.id,
      x: player.x,
      y: player.y,
      animFrame: player.animFrame
    });
  });

  // Skill usage
  socket.on('use_skill', (data) => {
    const room = rooms.get(socket.roomId);
    const player = playerData.get(socket.id);
    if (!room || !player) return;

    const skill = player.skills.find(s => s.id === data.skillId);
    if (!skill || player.mana < skill.mana) return;

    player.mana -= skill.mana;

    // Broadcast skill effect
    io.to(room.id).emit('skill_used', {
      playerId: socket.id,
      skillId: data.skillId,
      x: player.x,
      y: player.y,
      targetX: data.targetX,
      targetY: data.targetY
    });

    // Check mob hits
    const hitRadius = skill.range || 100;
    room.mobs.forEach((mob, mobId) => {
      const dx = mob.x - player.x;
      const dy = mob.y - player.y;
      if (Math.sqrt(dx * dx + dy * dy) <= hitRadius) {
        mob.hp -= skill.damage;
        if (mob.hp <= 0) {
          // Mob death
          const loot = genLoot(mob.x, mob.y, Math.floor(Math.random() * 4));
          room.loot.set(loot.id, loot);
          player.xp += mob.xp;
          player.gold += mob.gold;

          io.to(room.id).emit('mob_killed', {
            mobId,
            playerId: socket.id,
            xp: mob.xp,
            gold: mob.gold,
            loot
          });

          room.mobs.delete(mobId);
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
  });

  // Pickup loot
  socket.on('pickup_loot', (lootId) => {
    const room = rooms.get(socket.roomId);
    const player = playerData.get(socket.id);
    if (!room || !player) return;

    const loot = room.loot.get(lootId);
    if (!loot) return;

    const dx = loot.x - player.x;
    const dy = loot.y - player.y;
    if (Math.sqrt(dx * dx + dy * dy) > 50) return; // Range check

    player.inventory.push(loot);
    room.loot.delete(lootId);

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

    io.to(room.id).emit('chat_message', {
      playerId: socket.id,
      name: player.name,
      message
    });
  });

  // Quest activation (host only)
  socket.on('activate_quest', (questData) => {
    const room = rooms.get(socket.roomId);
    const player = playerData.get(socket.id);
    if (!room || room.host !== socket.id) return;

    io.to(room.id).emit('quest_activated', questData);
  });

  // Disconnect
  socket.on('disconnect', () => {
    const room = rooms.get(socket.roomId);
    if (room) {
      room.players.delete(socket.id);
      if (room.players.size === 0) {
        rooms.delete(socket.roomId);
      } else if (room.host === socket.id) {
        // Transfer host
        const newHost = room.players.keys().next().value;
        room.host = newHost;
        io.to(room.id).emit('host_changed', { newHost });
      }
      io.to(room.id).emit('player_left', { playerId: socket.id });
    }
    playerData.delete(socket.id);
    console.log(`${socket.id} disconnected`);
  });
});

// Game loop - spawn mobs, sync state
setInterval(() => {
  rooms.forEach((room, roomId) => {
    // Spawn mobs in active chunks
    room.players.forEach((player) => {
      const chunkX = Math.floor(player.x / WORLD_CHUNK);
      const chunkY = Math.floor(player.y / WORLD_CHUNK);
      const chunkKey = `${chunkX}_${chunkY}`;

      if (!room.chunks.has(chunkKey) && room.mobs.size < 20) {
        room.chunks.add(chunkKey);
        for (let i = 0; i < 5; i++) {
          const mob = genMob(chunkX, chunkY, Date.now() + i);
          room.mobs.set(mob.id, mob);
        }
      }
    });

    // Simple mob AI - chase nearest player
    room.mobs.forEach((mob) => {
      let nearest = null;
      let minDist = 300;

      room.players.forEach((player) => {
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
        const angle = Math.atan2(nearest.y - mob.y, nearest.x - mob.x);
        mob.x += Math.cos(angle) * 2;
        mob.y += Math.sin(angle) * 2;
      }
    });

    // Sync to clients
    io.to(roomId).emit('game_sync', {
      mobs: Array.from(room.mobs.values()),
      loot: Array.from(room.loot.values()),
      players: Array.from(room.players.values())
    });
  });
}, TICK_RATE);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🎮 Medieval MMO Server rodando na porta ${PORT}`);
  console.log(`📡 Socket.io ready - 50ms tick rate`);
});
