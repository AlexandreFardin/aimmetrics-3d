import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import {
  LiveHudState,
  MODE_DEFINITIONS,
  TrainerSettings,
  WEAPON_PROFILES,
  WeaponId,
} from '../types';

interface HUDProps {
  hud: LiveHudState;
  settings: TrainerSettings;
  batteryProgress?: { current: number; total: number } | null;
}

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const WEAPON_LIST: WeaponId[] = ['taurus', 'usp-s', 'pistol', 'akm'];

export const HUD: React.FC<HUDProps> = ({ hud, settings, batteryProgress }) => {
  const [ringClass, setRingClass] = useState('');
  const [bloomPx, setBloomPx] = useState(0);

  useEffect(() => {
    if (hud.lastHitFeedback === 'none' || hud.lastHitTimestamp === 0) return;
    setRingClass(`active-${hud.lastHitFeedback}`);
    const timer = window.setTimeout(() => setRingClass(''), 110);
    return () => window.clearTimeout(timer);
  }, [hud.lastHitFeedback, hud.lastHitTimestamp]);

  // Dynamic CS2 / Valorant style crosshair recoil bloom on every shot
  useEffect(() => {
    if (!settings.dynamicCrosshair || hud.lastShotTimestamp === 0) return;
    const profile = WEAPON_PROFILES[hud.weapon];
    setBloomPx(profile.crosshairBloomPx);
    const timer = window.setTimeout(() => setBloomPx(0), 75);
    return () => window.clearTimeout(timer);
  }, [hud.lastShotTimestamp, hud.weapon, settings.dynamicCrosshair]);

  const { crosshairColor, crosshairSize, crosshairGap, crosshairThickness, crosshairDot } =
    settings;
  const effectiveGap = crosshairGap + bloomPx;
  const activeWeaponProfile = WEAPON_PROFILES[hud.weapon];

  return (
    <div className="hud-layer">
      {/* Top Center Active Mode Pill */}
      {hud.phase === 'playing' && (
        <div className="hud-top-mode">
          {batteryProgress
            ? `COLETA ${batteryProgress.current}/${batteryProgress.total} — ${MODE_DEFINITIONS[hud.mode].shortName.toUpperCase()}`
            : MODE_DEFINITIONS[hud.mode].name.toUpperCase()}
        </div>
      )}

      {/* Crosshair */}
      <div className="crosshair">
        <div className={`hit-ring ${ringClass}`} />
        <div className={`hitmarker ${ringClass}`}>
          <span className="hm-tl" />
          <span className="hm-tr" />
          <span className="hm-bl" />
          <span className="hm-br" />
        </div>
        {/* Top */}
        <div
          className="crosshair-line"
          style={{
            width: crosshairThickness,
            height: crosshairSize,
            background: crosshairColor,
            left: -crosshairThickness / 2,
            top: -(effectiveGap + crosshairSize),
          }}
        />
        {/* Bottom */}
        <div
          className="crosshair-line"
          style={{
            width: crosshairThickness,
            height: crosshairSize,
            background: crosshairColor,
            left: -crosshairThickness / 2,
            top: effectiveGap,
          }}
        />
        {/* Left */}
        <div
          className="crosshair-line"
          style={{
            width: crosshairSize,
            height: crosshairThickness,
            background: crosshairColor,
            left: -(effectiveGap + crosshairSize),
            top: -crosshairThickness / 2,
          }}
        />
        {/* Right */}
        <div
          className="crosshair-line"
          style={{
            width: crosshairSize,
            height: crosshairThickness,
            background: crosshairColor,
            left: effectiveGap,
            top: -crosshairThickness / 2,
          }}
        />
        {crosshairDot && (
          <div
            className="crosshair-line"
            style={{
              width: crosshairThickness,
              height: crosshairThickness,
              background: crosshairColor,
              left: -crosshairThickness / 2,
              top: -crosshairThickness / 2,
              borderRadius: '50%',
            }}
          />
        )}
      </div>

      {/* Bottom Left Stats */}
      <div className="hud-bottom-left">
        <div className="hud-stat">
          <span className="hud-stat-label">Accuracy</span>
          <div className="hud-stat-value">
            {hud.accuracy.toFixed(2)}
            <span className="hud-stat-unit">%</span>
          </div>
        </div>
        <div className="hud-stat">
          <span className="hud-stat-label">Kills/Sec</span>
          <div className="hud-stat-value">
            {hud.killsPerSec.toFixed(2)}
            <span className="hud-stat-unit">KILLS/S</span>
          </div>
        </div>
        <div className="hud-stat">
          <span className="hud-stat-label">Switch Speed</span>
          <div className="hud-stat-value">
            {hud.switchSpeedDegPerSec.toFixed(2)}
            <span className="hud-stat-unit">°/S</span>
          </div>
        </div>
      </div>

      {/* Bottom Center Timer & Hits */}
      <div className="hud-bottom-center">
        <div className={`hud-timer ${hud.timeRemaining <= 5 && hud.phase === 'playing' ? 'low' : ''}`}>
          <Clock size={14} />
          <span>{formatTimer(hud.timeRemaining)}</span>
        </div>
        <div className="hud-score">{hud.hits}</div>
        <div className="hud-score-label">ACERTOS</div>
      </div>

      {/* Bottom Right Hotkeys & Arsenal */}
      <div className="hud-bottom-right">
        <div className="hud-hotkey">
          <span>QUICK RESTART</span>
          <span className="keycap">R</span>
        </div>
        <div className="hud-hotkey" style={{ gap: 5 }}>
          {WEAPON_LIST.map((w) => {
            const p = WEAPON_PROFILES[w];
            const active = hud.weapon === w;
            return (
              <span
                key={w}
                className="keycap"
                style={{
                  borderColor: active ? '#ff9424' : undefined,
                  color: active ? '#ffbe66' : 'rgba(220,232,250,0.55)',
                  background: active ? 'rgba(255,122,24,0.22)' : undefined,
                }}
              >
                {p.keybind}
              </span>
            );
          })}
        </div>
        <div className="hud-weapon-badge">
          <span className="hud-weapon-name">{activeWeaponProfile.name}</span>
          <span className="hud-weapon-ammo">∞</span>
        </div>
      </div>
    </div>
  );
};
