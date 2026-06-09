import React, { useState, useEffect } from "react";
import { Player, GameState } from "./types";
import Registration from "./components/Registration";
import VotingInterface from "./components/VotingInterface";
import PresenterDashboard from "./components/PresenterDashboard";
import AdminPanel from "./components/AdminPanel";
import { motion, AnimatePresence } from "motion/react";
import { Monitor, HelpCircle, User, Sparkles } from "lucide-react";

// Default/fallback structural state during server connection handshakes
const initialGameState: GameState = {
  currentRoundIndex: 0,
  roundPhase: "REGISTRATION",
  timerRemaining: 30,
  players: {},
  startedAt: null,
};

export default function App() {
  const [player, setPlayer] = useState<Player | null>(null);
  const [gameState, setGameState] = useState<GameState>(initialGameState);
  const [viewMode, setViewMode] = useState<"PARTICIPANT" | "PRESENTER">("PARTICIPANT");
  const [loading, setLoading] = useState(true);

  // Read local configuration on bootstrap
  useEffect(() => {
    const localId = localStorage.getItem("v360_player_id");
    const localName = localStorage.getItem("v360_player_name");
    const localAvatar = localStorage.getItem("v360_player_avatar");
    const localColor = localStorage.getItem("v360_player_color");
    const localMode = localStorage.getItem("v360_view_mode") as "PARTICIPANT" | "PRESENTER" | null;

    if (localMode === "PRESENTER") {
      setViewMode("PRESENTER");
    }

    if (localId && localName) {
      const activePlayer: Player = {
        id: localId,
        name: localName,
        avatar: localAvatar || "🚀",
        color: localColor || "#D46900",
        ready: false,
        active: true,
        votes: [null, null, null],
      };
      setPlayer(activePlayer);
    }
    setLoading(false);
  }, []);

  // Manage Real-time Server-Sent Events (SSE) Subscription
  useEffect(() => {
    // Generate/Define a continuous listener client key (presenters use 'presenter', participants use their ID)
    const activePlayerId = player?.id || `presenter_client_${Math.random().toString(36).substring(2, 6)}`;
    
    const sseUrl = `/api/events?playerId=${activePlayerId}`;
    const eventSource = new EventSource(sseUrl);

    eventSource.onmessage = (event) => {
      try {
        const serverState: GameState = JSON.parse(event.data);
        setGameState(serverState);
        
        // Sync player state with the server modifications (like registered ready/votes)
        if (player && serverState.players[player.id]) {
          setPlayer(serverState.players[player.id]);
        }
      } catch (err) {
        console.error("Erro ao decodificar estado SSE:", err);
      }
    };

    eventSource.onerror = (err) => {
      console.warn("Conexão SSE suspensa. Tentando reconectar automaticamente...");
    };

    return () => {
      eventSource.close();
    };
  }, [player?.id]);

  // Poll fallback to guarantee synchronization in all environments (like behind buffered proxies)
  useEffect(() => {
    let active = true;
    const syncState = async () => {
      try {
        const res = await fetch("/api/state");
        if (res.ok && active) {
          const serverState: GameState = await res.json();
          setGameState(serverState);
          
          // Keep player state in sync
          const localId = localStorage.getItem("v360_player_id");
          if (localId && serverState.players[localId]) {
            setPlayer(serverState.players[localId]);
          }
        }
      } catch (err) {
        // Silent catch
      }
    };

    // Poll every 2000ms
    const interval = setInterval(syncState, 2000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  // Handle Joining
  const handleJoin = async (name: string, avatar: string, color: string, participatedMissionId: string | null) => {
    const storedId = localStorage.getItem("v360_player_id") || `user_${Math.random().toString(36).substring(2, 9)}`;
    
    try {
      const res = await fetch("/api/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: storedId,
          name,
          avatar,
          color,
          participatedMissionId,
        }),
      });
      const data = await res.json();
      
      if (data.success) {
        const finalPlayer = data.player;
        setPlayer(finalPlayer);
        
        // Persist local profile keys
        localStorage.setItem("v360_player_id", finalPlayer.id);
        localStorage.setItem("v360_player_name", finalPlayer.name);
        localStorage.setItem("v360_player_avatar", finalPlayer.avatar);
        localStorage.setItem("v360_player_color", finalPlayer.color);
        localStorage.setItem("v360_view_mode", "PARTICIPANT");
        
        setViewMode("PARTICIPANT");
      }
    } catch (err) {
      console.error("Falha ao registrar participante:", err);
    }
  };

  // Handle Leaving
  const handleLeave = () => {
    localStorage.removeItem("v360_player_id");
    localStorage.removeItem("v360_player_name");
    localStorage.removeItem("v360_player_avatar");
    localStorage.removeItem("v360_player_color");
    setPlayer(null);
    setViewMode("PARTICIPANT");
  };

  // Handle Cast Vote
  const handleVote = async (voteValue: string) => {
    if (!player) return;
    try {
      await fetch("/api/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          vote: voteValue,
        }),
      });
    } catch (err) {
      console.error("Falha ao submeter voto:", err);
    }
  };

  // Handle Toggle Ready Status ("Preparados?")
  const handlePrepare = async (readyValue: boolean) => {
    if (!player) return;
    try {
      await fetch("/api/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          ready: readyValue,
        }),
      });
    } catch (err) {
      console.error("Falha ao atualizar estado preparado:", err);
    }
  };

  // Handle Admin Dispatch commands
  const handleAdminAction = async (action: string, extraData?: any) => {
    try {
      const bodyPayload = { action, ...extraData };
      const res = await fetch("/api/admin/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json();
      if (data.state) {
        setGameState(data.state);
      }
    } catch (err) {
      console.error("Erro ao despachar comando administrativo:", err);
    }
  };

  // Master switch to Presenter view index
  const handleEnterPresenterMode = () => {
    setViewMode("PRESENTER");
    localStorage.setItem("v360_view_mode", "PRESENTER");
  };

  const handleEnterParticipantMode = () => {
    setViewMode("PARTICIPANT");
    localStorage.setItem("v360_view_mode", "PARTICIPANT");
  };

  // Calculate stable hash coordinates for stamps so they remain synchronized across screens
  const getStableCoordinates = (playerId: string, roundIndex: number) => {
    let hash = 0;
    const str = playerId + roundIndex.toString();
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    
    // Limits: X (12% to 80%), Y (35% to 80%) to fit nicely inside options image area
    const x = 15 + Math.abs((hash * 17) % 70); 
    const y = 35 + Math.abs((hash * 31) % 55); 
    const angle = (hash % 16) - 8; // Slight rotation stamp effect between -8 and +8 degrees
    
    return { x, y, angle };
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center font-mono">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-orange border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-brand-grey uppercase tracking-widest">Iniciando V360 Experience...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy text-brand-white relative">
      
      {/* HUD Quick view-toggle ribbon on Participant interface */}
      {viewMode === "PARTICIPANT" && player && (
        <div className="fixed bottom-4 right-4 z-40 max-w-xs font-sans">
          <button
            onClick={handleEnterPresenterMode}
            id="btn-switch-projection"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#000523]/95 border border-[#2563EB]/40 hover:bg-[#2563EB]/10 transition-all text-[11px] font-semibold text-brand-grey rounded-[25px] cursor-pointer shadow-lg tracking-wider"
          >
            <Monitor className="w-3.5 h-3.5 text-orange" />
            <span>Mudar para Projetor</span>
          </button>
        </div>
      )}

      {/* Presenter toggle back to Play mode ribbon */}
      {viewMode === "PRESENTER" && (
        <div className="fixed bottom-4 right-4 z-40 max-w-xs font-sans">
          <button
            onClick={handleEnterParticipantMode}
            id="btn-switch-player"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#000523]/95 border border-[#D46900]/40 hover:bg-[#D46900]/10 transition-all text-[11px] font-semibold text-brand-grey rounded-[25px] cursor-pointer shadow-lg tracking-wider"
          >
            <User className="w-3.5 h-3.5 text-brand-purple" />
            <span>Voltar para Votador</span>
          </button>
        </div>
      )}

      {/* CENTRALIZED VIEW DISPATCH ROUTER */}
      <AnimatePresence mode="wait">
        {viewMode === "PRESENTER" ? (
          <motion.div
            key="presenter-dashboard"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <PresenterDashboard
              gameState={gameState}
              onAdminAction={handleAdminAction}
              getStableCoordinates={getStableCoordinates}
            />
          </motion.div>
        ) : !player ? (
          <motion.div
            key="registration-form"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <Registration
              onJoin={handleJoin}
              onEnterPresenterMode={handleEnterPresenterMode}
            />
          </motion.div>
        ) : (
          <motion.div
            key="voter-interface"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <VotingInterface
              player={player}
              gameState={gameState}
              onVote={handleVote}
              onPrepare={handlePrepare}
              onLeave={handleLeave}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Embedded Collapsible Organizers Panel */}
      <AdminPanel gameState={gameState} onAdminAction={handleAdminAction} />

    </div>
  );
}
