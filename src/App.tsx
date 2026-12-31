import { useCallback, useEffect, useRef, useState } from 'react';
import { ComputerModal, ComputerTab } from './components/ComputerModal';
import { HudOverlay } from './components/HudOverlay';
import { NightReportModal } from './components/NightReportModal';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { SpbuEngine } from './game/engine';
import { HudSnapshot } from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SpbuEngine | null>(null);
  const [snap, setSnap] = useState<HudSnapshot | null>(null);
  const [hasSaved, setHasSaved] = useState(false);
  const [computerOpen, setComputerOpen] = useState(false);
  const [computerTab, setComputerTab] = useState<ComputerTab>('overview');

  const openComputer = useCallback((tab: ComputerTab = 'overview') => {
    setComputerTab(tab);
    setComputerOpen(true);
    engineRef.current?.setModalOpen(true);
  }, []);

  const closeComputer = useCallback(() => {
    setComputerOpen(false);
    engineRef.current?.setModalOpen(false);
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new SpbuEngine(el, (nextSnap) => {
      setSnap(nextSnap);
    });
    engineRef.current = engine;
    setHasSaved(engine.hasSavedGame());
    engine.setComputerOpener((tab) => {
      openComputer(tab || 'overview');
    });

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [openComputer]);

  // Allow Esc key to close Computer modal cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && computerOpen) {
        e.preventDefault();
        closeComputer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [computerOpen, closeComputer]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950">
      {/* Isolated WebGL canvas mount container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full touch-none" />

      {/* Title Screen over live 3D SPBU scene */}
      {snap?.phase === 'title' && (
        <TitleScreen
          hasSavedGame={hasSaved}
          onStart={(continueSave) => engineRef.current?.startGame(continueSave)}
        />
      )}

      {/* Active Gameplay HUD */}
      {snap?.phase === 'playing' && !computerOpen && !snap.nightReport && (
        <HudOverlay
          snap={snap}
          onToggleCamera={() => engineRef.current?.toggleCameraMode()}
          onCycleSpeed={() => engineRef.current?.cycleTimeSpeed()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onOpenComputer={(t) => openComputer(t || 'overview')}
          onPause={() => engineRef.current?.setPhase('paused')}
          onInteract={() => engineRef.current?.triggerInteract()}
          onJoystick={(x, y) => engineRef.current?.setJoystick(x, y)}
        />
      )}

      {/* Pertamino Management Computer Modal */}
      {snap?.phase === 'playing' && computerOpen && (
        <ComputerModal
          snap={snap}
          initialTab={computerTab}
          onClose={closeComputer}
          onOrderTruck={(fuel, liters) =>
            engineRef.current?.orderFuelTruck(fuel, liters) ?? { ok: false, message: 'Engine belum siap.' }
          }
          onSetStrategy={(s) => engineRef.current?.setPriceStrategy(s)}
          onAdjustPrice={(f, p) => engineRef.current?.adjustFuelPrice(f, p)}
          onBuyUpgrade={(id) =>
            engineRef.current?.buyUpgrade(id) ?? { ok: false, message: 'Engine belum siap.' }
          }
          onHireEmployee={(role) =>
            engineRef.current?.hireEmployee(role) ?? { ok: false, message: 'Engine belum siap.' }
          }
          onToggleShift={(id) => engineRef.current?.toggleEmployeeShift(id)}
          onFireEmployee={(id) => engineRef.current?.fireEmployee(id)}
          onClaimMission={(id) => engineRef.current?.claimMission(id)}
        />
      )}

      {/* End-of-Day Night Financial Report Modal */}
      {snap?.phase === 'playing' && snap.nightReport && !computerOpen && (
        <NightReportModal
          report={snap.nightReport}
          onContinue={() => engineRef.current?.closeNightReport()}
        />
      )}

      {/* Pause or Game Over Modal */}
      {(snap?.phase === 'paused' || snap?.phase === 'gameover') && (
        <PauseModal
          mode={snap.phase}
          cash={snap.cash}
          dayNumber={snap.dayNumber}
          customersServed={snap.totalCustomersServed}
          onResume={() => engineRef.current?.setPhase('playing')}
          onRestart={() => {
            setComputerOpen(false);
            engineRef.current?.startGame(false);
          }}
        />
      )}
    </div>
  );
}
