// Gestor de Salas Multijugador Online P2P (WebRTC vía PeerJS, compatible 100% con GitHub Pages)
// Modelo Host-Autoritativo para 1 a 4 Operativos Cooperativos

const ROOM_PREFIX = 'op-aguila-hierro-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Sin 0/O/1/I ambiguos

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

export const MAX_PLAYERS = 8;
export const CALLSIGNS = ['ALFA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECO', 'FOXTROT', 'GOLF', 'HOTEL'];
export const SQUAD_COLORS = ['#4ade80', '#38bdf8', '#facc15', '#f472b6', '#fb923c', '#a78bfa', '#2dd4bf', '#f87171'];

export function generateRoomCode(len = 5) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export class NetworkRoomManager {
  constructor(callbacks) {
    this.cb = callbacks;
    this.role = 'offline'; // 'offline' | 'host' | 'client'
    this.roomCode = '';
    this.localSlot = 0;
    this.localName = 'ALFA';
    this.localSkin = 'COMMANDO';

    this.peer = null;
    this.hostConn = null; // Solo en client
    this.clientConns = new Map(); // slot -> DataConnection (solo en host)
    this.roster = []; // [{ slot, name, color, connected, pingMs }]
    this.remoteInputs = new Map(); // slot -> latest input packet
  }

  get isOnline() {
    return this.role === 'host' || this.role === 'client';
  }

  get isHost() {
    return this.role === 'host';
  }

  get isClient() {
    return this.role === 'client';
  }

  disconnect() {
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {}
      this.hostConn = null;
    }
    for (const conn of this.clientConns.values()) {
      try {
        conn.close();
      } catch {}
    }
    this.clientConns.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
    this.role = 'offline';
    this.roomCode = '';
    this.localSlot = 0;
    this.roster = [];
    this.remoteInputs.clear();
  }

  // ==================== CREAR SALA (HOST) ====================
  createRoom(playerName = '', playerSkin = 'COMMANDO') {
    this.disconnect();
    const PeerClass = window.Peer;
    if (!PeerClass) {
      this.cb.onError?.('No se pudo cargar la librería WebRTC (PeerJS).');
      return;
    }

    this.role = 'host';
    this.localSlot = 0;
    this.roomCode = generateRoomCode(5);
    this.localName = (playerName || CALLSIGNS[0]).trim().slice(0, 12) || CALLSIGNS[0];
    this.localSkin = playerSkin || 'COMMANDO';
    this.roster = [
      {
        slot: 0,
        name: this.localName,
        color: SQUAD_COLORS[0],
        skin: this.localSkin,
        team: 'A',
        isHost: true,
      },
    ];

    this.cb.onStatus?.('Conectando con el servidor de señalización WebRTC...');

    const peerId = ROOM_PREFIX + this.roomCode;
    const peer = new PeerClass(peerId, {
      config: ICE_CONFIG,
      debug: 1,
    });
    this.peer = peer;

    peer.on('open', () => {
      this.cb.onRoomReady?.({
        role: 'host',
        roomCode: this.roomCode,
        localSlot: 0,
        roster: this.roster,
      });
    });

    peer.on('connection', (conn) => {
      this._handleIncomingClient(conn);
    });

    peer.on('error', (err) => {
      if (err && err.type === 'unavailable-id') {
        // Reintentar con otro código aleatorio si colisionó
        this.createRoom(playerName);
        return;
      }
      this.cb.onError?.(`Error de red WebRTC: ${err?.type || err?.message || 'desconocido'}`);
    });
  }

  _handleIncomingClient(conn) {
    // Buscar primer slot libre (1..MAX_PLAYERS-1)
    const usedSlots = new Set(this.roster.map((r) => r.slot));
    let assignedSlot = -1;
    for (let s = 1; s < MAX_PLAYERS; s++) {
      if (!usedSlots.has(s)) {
        assignedSlot = s;
        break;
      }
    }

    conn.on('open', () => {
      if (assignedSlot === -1) {
        conn.send({ t: 'room_full' });
        setTimeout(() => conn.close(), 250);
        return;
      }

      this.clientConns.set(assignedSlot, conn);
      const defaultName = CALLSIGNS[assignedSlot];
      const defaultSkins = ['COMMANDO', 'WINTER', 'DESERT', 'NIGHT_OPS'];
      const member = {
        slot: assignedSlot,
        name: defaultName,
        color: SQUAD_COLORS[assignedSlot],
        skin: defaultSkins[assignedSlot % defaultSkins.length],
        team: assignedSlot % 2 === 0 ? 'A' : 'B',
        isHost: false,
      };
      this.roster.push(member);
      this.roster.sort((a, b) => a.slot - b.slot);

      conn.send({
        t: 'welcome',
        slot: assignedSlot,
        roomCode: this.roomCode,
        roster: this.roster,
      });

      this._broadcastRoster();
      this.cb.onRosterChange?.(this.roster);
      this.cb.onClientJoined?.(assignedSlot, member);
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if ((msg.t === 'hello_name' || msg.t === 'hello_profile') && assignedSlot !== -1) {
        const entry = this.roster.find((r) => r.slot === assignedSlot);
        if (entry) {
          if (msg.name) entry.name = String(msg.name).trim().slice(0, 12) || CALLSIGNS[assignedSlot];
          if (msg.skin) entry.skin = String(msg.skin).slice(0, 24);
          this._broadcastRoster();
          this.cb.onRosterChange?.(this.roster);
        }
      } else if (msg.t === 'set_team' && assignedSlot !== -1) {
        const entry = this.roster.find((r) => r.slot === assignedSlot);
        if (entry && (msg.team === 'A' || msg.team === 'B')) {
          entry.team = msg.team;
          this._broadcastRoster();
          this.cb.onRosterChange?.(this.roster);
        }
      } else if (msg.t === 'input' && assignedSlot !== -1) {
        this.remoteInputs.set(assignedSlot, msg.d);
      }
    });

    const cleanup = () => {
      if (assignedSlot !== -1 && this.clientConns.get(assignedSlot) === conn) {
        this.clientConns.delete(assignedSlot);
        this.remoteInputs.delete(assignedSlot);
        this.roster = this.roster.filter((r) => r.slot !== assignedSlot);
        this._broadcastRoster();
        this.cb.onRosterChange?.(this.roster);
        this.cb.onClientLeft?.(assignedSlot);
      }
    };
    conn.on('close', cleanup);
    conn.on('error', cleanup);
  }

  _broadcastRoster() {
    this.broadcastFromHost({ t: 'roster', roster: this.roster });
  }

  broadcastFromHost(packet) {
    if (this.role !== 'host') return;
    for (const conn of this.clientConns.values()) {
      if (conn.open) {
        conn.send(packet);
      }
    }
  }

  setMemberTeam(slot, team) {
    if (this.role !== 'host' || (team !== 'A' && team !== 'B')) return;
    const entry = this.roster.find((r) => r.slot === slot);
    if (entry) {
      entry.team = team;
      this._broadcastRoster();
      this.cb.onRosterChange?.(this.roster);
    }
  }

  setLocalTeam(team) {
    if (team !== 'A' && team !== 'B') return;
    if (this.role === 'host') {
      const me = this.roster.find((r) => r.slot === 0);
      if (me) {
        me.team = team;
        this._broadcastRoster();
        this.cb.onRosterChange?.(this.roster);
      }
    } else if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send({ t: 'set_team', team });
    }
  }

  updateLocalProfile(name, skin) {
    this.localName = (name || this.localName || CALLSIGNS[this.localSlot] || 'ALFA').trim().slice(0, 12);
    this.localSkin = skin || this.localSkin || 'COMMANDO';
    if (this.role === 'host') {
      const me = this.roster.find((r) => r.slot === 0);
      if (me) {
        me.name = this.localName;
        me.skin = this.localSkin;
        this._broadcastRoster();
        this.cb.onRosterChange?.(this.roster);
      }
    } else if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send({ t: 'hello_profile', name: this.localName, skin: this.localSkin });
    }
  }

  // ==================== UNIRSE A SALA (CLIENT) ====================
  joinRoom(rawCode, playerName = '', playerSkin = 'WINTER') {
    const cleanCode = String(rawCode || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);

    if (cleanCode.length < 3) {
      this.cb.onError?.('Introduce un código de sala válido (ej. K7P4M).');
      return;
    }

    this.disconnect();
    const PeerClass = window.Peer;
    if (!PeerClass) {
      this.cb.onError?.('No se pudo cargar la librería WebRTC (PeerJS).');
      return;
    }

    this.role = 'client';
    this.roomCode = cleanCode;
    this.localName = (playerName || '').trim().slice(0, 12);
    this.localSkin = playerSkin || 'WINTER';

    this.cb.onStatus?.(`Conectando a la sala ${cleanCode}...`);

    const peer = new PeerClass({
      config: ICE_CONFIG,
      debug: 1,
    });
    this.peer = peer;

    peer.on('open', () => {
      const hostPeerId = ROOM_PREFIX + cleanCode;
      const conn = peer.connect(hostPeerId, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        conn.send({ t: 'hello_profile', name: this.localName, skin: this.localSkin });
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'room_full') {
          this.cb.onError?.('La sala está llena (máximo 4 operativos).');
          this.disconnect();
        } else if (msg.t === 'welcome') {
          this.localSlot = msg.slot;
          this.roster = msg.roster || [];
          conn.send({ t: 'hello_profile', name: this.localName, skin: this.localSkin });
          this.cb.onRoomReady?.({
            role: 'client',
            roomCode: this.roomCode,
            localSlot: this.localSlot,
            roster: this.roster,
          });
        } else if (msg.t === 'roster') {
          this.roster = msg.roster || [];
          this.cb.onRosterChange?.(this.roster);
        } else if (msg.t === 'start_mission') {
          this.cb.onHostStartMission?.(msg);
        } else if (msg.t === 'snap') {
          this.cb.onSnapshot?.(msg.d);
        }
      });

      conn.on('close', () => {
        if (this.role === 'client') {
          this.cb.onError?.('El anfitrión ha cerrado la sala.');
          this.disconnect();
        }
      });
    });

    peer.on('error', (err) => {
      if (err?.type === 'peer-unavailable') {
        this.cb.onError?.(`No existe ninguna sala activa con el código "${cleanCode}".`);
      } else {
        this.cb.onError?.(`Error al conectar: ${err?.type || err?.message || 'desconocido'}`);
      }
      this.disconnect();
    });
  }

  sendInputToHost(inputState) {
    if (this.role === 'client' && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ t: 'input', d: inputState });
    }
  }

  getInviteUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set('room', this.roomCode);
    return url.toString();
  }
}
