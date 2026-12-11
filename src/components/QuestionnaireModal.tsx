import React, { useState } from 'react';
import { ClipboardList, Play, X } from 'lucide-react';
import { BATTERY_MODE_ORDER, ParticipantProfile } from '../types';

interface QuestionnaireModalProps {
  initialProfile?: ParticipantProfile | null;
  defaultDurationPerMode: number;
  onStartBattery: (profile: ParticipantProfile, durationPerMode: number) => void;
  onClose: () => void;
}

const GENRE_OPTIONS = [
  'FPS Tático (CS2 / Valorant)',
  'Battle Royale / Arena (Apex / Fortnite / Warzone)',
  'MOBA / RTS (LoL / Dota)',
  'RPG / Aventura / Ação',
  'Casual / Mobile',
  'Não jogo',
];

function generateParticipantId(): string {
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate()
  ).padStart(2, '0')}`;
  return `P-${stamp}-${rand}`;
}

export const QuestionnaireModal: React.FC<QuestionnaireModalProps> = ({
  initialProfile,
  defaultDurationPerMode,
  onStartBattery,
  onClose,
}) => {
  const [nickname, setNickname] = useState(initialProfile?.nickname || '');
  const [age, setAge] = useState(initialProfile?.age || 22);
  const [isGamer, setIsGamer] = useState<ParticipantProfile['isGamer']>(
    initialProfile?.isGamer || 'sim'
  );
  const [yearsPlaying, setYearsPlaying] = useState<ParticipantProfile['yearsPlaying']>(
    initialProfile?.yearsPlaying || '3-5'
  );
  const [hoursPerWeek, setHoursPerWeek] = useState<ParticipantProfile['hoursPerWeek']>(
    initialProfile?.hoursPerWeek || '5-15'
  );
  const [gameGenres, setGameGenres] = useState<string[]>(
    initialProfile?.gameGenres || ['FPS Tático (CS2 / Valorant)']
  );
  const [aimTrainerExp, setAimTrainerExp] = useState<ParticipantProfile['aimTrainerExp']>(
    initialProfile?.aimTrainerExp || 'pouco'
  );
  const [dominantHand, setDominantHand] = useState<ParticipantProfile['dominantHand']>(
    initialProfile?.dominantHand || 'destro'
  );
  const [mouseGrip, setMouseGrip] = useState<ParticipantProfile['mouseGrip']>(
    initialProfile?.mouseGrip || 'claw'
  );
  const [aimStyle, setAimStyle] = useState<ParticipantProfile['aimStyle']>(
    initialProfile?.aimStyle || 'hibrido'
  );
  const [mouseType, setMouseType] = useState<ParticipantProfile['mouseType']>(
    initialProfile?.mouseType || 'gamer-sem-fio'
  );
  const [mousepadType, setMousepadType] = useState<ParticipantProfile['mousepadType']>(
    initialProfile?.mousepadType || 'grande'
  );
  const [windowsAccel, setWindowsAccel] = useState<ParticipantProfile['windowsAccel']>(
    initialProfile?.windowsAccel || 'desativada'
  );
  const [monitorHz, setMonitorHz] = useState<ParticipantProfile['monitorHz']>(
    initialProfile?.monitorHz || '120-144'
  );
  const [fatigueLevel, setFatigueLevel] = useState<ParticipantProfile['fatigueLevel']>(
    initialProfile?.fatigueLevel || 2
  );
  const [caffeineLast4h, setCaffeineLast4h] = useState<boolean>(
    initialProfile?.caffeineLast4h || false
  );
  const [notes, setNotes] = useState(initialProfile?.notes || '');
  const durationPerMode = 30;

  const toggleGenre = (genre: string) => {
    setGameGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const profile: ParticipantProfile = {
      participantId: generateParticipantId(),
      nickname: nickname.trim() || 'Anônimo',
      age: Math.max(6, Math.min(99, age)),
      isGamer,
      yearsPlaying: isGamer === 'nao' ? '0' : yearsPlaying,
      hoursPerWeek: isGamer === 'nao' ? '0' : hoursPerWeek,
      gameGenres: gameGenres.length > 0 ? gameGenres : ['Não informado'],
      aimTrainerExp,
      dominantHand,
      mouseGrip,
      aimStyle,
      mouseType,
      mousepadType,
      windowsAccel,
      monitorHz,
      fatigueLevel,
      caffeineLast4h,
      notes: notes.trim(),
      completedAt: new Date().toISOString(),
    };
    onStartBattery(profile, durationPerMode);
  };

  const totalTimeMin = ((BATTERY_MODE_ORDER.length * durationPerMode) / 60).toFixed(1);

  return (
    <div className="overlay-backdrop" style={{ zIndex: 55 }}>
      <form
        className="start-card"
        style={{ maxWidth: 740, maxHeight: '92vh', overflowY: 'auto' }}
        onSubmit={handleSubmit}
      >
        <div className="brand-header">
          <span className="mode-badge">
            <ClipboardList size={13} />
            Questionário de Perfil — Coleta de Dados ({BATTERY_MODE_ORDER.length} Modos)
          </span>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '6px 10px' }}
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>

        <p className="start-subtitle">
          Responda rapidamente antes de iniciar a bateria de{' '}
          <strong>{BATTERY_MODE_ORDER.length} modos</strong> (~{totalTimeMin} min no
          total). Esses dados serão salvos junto com toda a telemetria do mouse (Lei de
          Fitts, reação, micro-correções e trajetórias) para análise futura.
        </p>

        {/* Seção 1: Perfil e Experiência */}
        <div className="panel" style={{ padding: 14, gap: 12 }}>
          <div className="panel-title">1. Perfil &amp; Experiência em Jogos</div>
          <div className="settings-grid">
            <div className="field">
              <label>Nome / Apelido (opcional)</label>
              <input
                type="text"
                placeholder="Ex: João / Participante 01"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="text-input"
              />
            </div>

            <div className="field">
              <label>
                Idade <span>{age} anos</span>
              </label>
              <input
                type="number"
                min={6}
                max={99}
                value={age}
                onChange={(e) => setAge(parseInt(e.target.value || '20', 10))}
              />
            </div>

            <div className="field">
              <label>Costuma jogar videogame / PC?</label>
              <div className="segmented">
                {(
                  [
                    ['sim', 'Sim'],
                    ['ocasional', 'Ocasional'],
                    ['nao', 'Não'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    type="button"
                    key={val}
                    className={isGamer === val ? 'active' : ''}
                    onClick={() => setIsGamer(val)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Há quanto tempo joga?</label>
              <select
                className="text-input"
                value={yearsPlaying}
                disabled={isGamer === 'nao'}
                onChange={(e) =>
                  setYearsPlaying(e.target.value as ParticipantProfile['yearsPlaying'])
                }
              >
                <option value="0">Não jogo</option>
                <option value="<1">Menos de 1 ano</option>
                <option value="1-3">1 a 3 anos</option>
                <option value="3-5">3 a 5 anos</option>
                <option value="5-10">5 a 10 anos</option>
                <option value="10+">Mais de 10 anos</option>
              </select>
            </div>

            <div className="field">
              <label>Horas jogadas por semana</label>
              <select
                className="text-input"
                value={hoursPerWeek}
                disabled={isGamer === 'nao'}
                onChange={(e) =>
                  setHoursPerWeek(e.target.value as ParticipantProfile['hoursPerWeek'])
                }
              >
                <option value="0">0h</option>
                <option value="1-5">1 a 5h</option>
                <option value="5-15">5 a 15h</option>
                <option value="15-30">15 a 30h</option>
                <option value="30+">30h+</option>
              </select>
            </div>

            <div className="field">
              <label>Experiência com Aim Trainers</label>
              <div className="segmented">
                {(
                  [
                    ['nunca', 'Nunca'],
                    ['pouco', 'Pouca'],
                    ['regular', 'Regular'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    type="button"
                    key={val}
                    className={aimTrainerExp === val ? 'active' : ''}
                    onClick={() => setAimTrainerExp(val)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="field">
            <label>Quais tipos de jogos costuma jogar? (pode marcar vários)</label>
            <div className="toggles-row">
              {GENRE_OPTIONS.map((genre) => (
                <button
                  type="button"
                  key={genre}
                  className={`toggle-chip ${gameGenres.includes(genre) ? 'on' : ''}`}
                  onClick={() => toggleGenre(genre)}
                >
                  {genre}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Seção 2: Biomecânica, Hardware & Estado Atual */}
        <div className="panel" style={{ padding: 14, gap: 12 }}>
          <div className="panel-title">2. Mouse, Setup &amp; Estado Atual</div>
          <div className="settings-grid">
            <div className="field">
              <label>Mão usada no mouse</label>
              <div className="segmented">
                {(
                  [
                    ['destro', 'Direita'],
                    ['canhoto', 'Esquerda'],
                    ['ambidestro', 'Ambas'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    type="button"
                    key={val}
                    className={dominantHand === val ? 'active' : ''}
                    onClick={() => setDominantHand(val)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Pegada no Mouse (Grip)</label>
              <select
                className="text-input"
                value={mouseGrip}
                onChange={(e) =>
                  setMouseGrip(e.target.value as ParticipantProfile['mouseGrip'])
                }
              >
                <option value="palm">Palm (palma toda apoiada)</option>
                <option value="claw">Claw (dedos arqueados / garra)</option>
                <option value="fingertip">Fingertip (só pontas dos dedos)</option>
                <option value="nao-sei">Não sei</option>
              </select>
            </div>

            <div className="field">
              <label>Estilo de Mira</label>
              <select
                className="text-input"
                value={aimStyle}
                onChange={(e) =>
                  setAimStyle(e.target.value as ParticipantProfile['aimStyle'])
                }
              >
                <option value="pulso">Mais Pulso</option>
                <option value="braco">Mais Braço</option>
                <option value="hibrido">Híbrido (braço + pulso)</option>
                <option value="nao-sei">Não sei</option>
              </select>
            </div>

            <div className="field">
              <label>Tipo de Mouse</label>
              <select
                className="text-input"
                value={mouseType}
                onChange={(e) =>
                  setMouseType(e.target.value as ParticipantProfile['mouseType'])
                }
              >
                <option value="gamer-sem-fio">Mouse Gamer sem fio</option>
                <option value="gamer-fio">Mouse Gamer com fio</option>
                <option value="escritorio">Mouse comum / escritório</option>
                <option value="trackpad">Trackpad de notebook</option>
              </select>
            </div>

            <div className="field">
              <label>Mousepad</label>
              <select
                className="text-input"
                value={mousepadType}
                onChange={(e) =>
                  setMousepadType(e.target.value as ParticipantProfile['mousepadType'])
                }
              >
                <option value="grande">Mousepad grande (gamer)</option>
                <option value="pequeno">Mousepad pequeno / comum</option>
                <option value="sem-mousepad">Direto na mesa</option>
              </select>
            </div>

            <div className="field">
              <label>Monitor (Taxa de Atualização)</label>
              <select
                className="text-input"
                value={monitorHz}
                onChange={(e) =>
                  setMonitorHz(e.target.value as ParticipantProfile['monitorHz'])
                }
              >
                <option value="60">60 Hz</option>
                <option value="75">75 Hz</option>
                <option value="120-144">120 – 144 Hz</option>
                <option value="165-240+">165 – 240+ Hz</option>
                <option value="nao-sei">Não sei</option>
              </select>
            </div>

            <div className="field">
              <label>Aceleração do Mouse (Windows)</label>
              <div className="segmented">
                {(
                  [
                    ['desativada', 'Off'],
                    ['ativada', 'On'],
                    ['nao-sei', 'Não sei'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    type="button"
                    key={val}
                    className={windowsAccel === val ? 'active' : ''}
                    onClick={() => setWindowsAccel(val)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>
                Cansaço / Sono Agora <span>{fatigueLevel} / 5</span>
              </label>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={fatigueLevel}
                onChange={(e) =>
                  setFatigueLevel(
                    parseInt(e.target.value, 10) as ParticipantProfile['fatigueLevel']
                  )
                }
              />
            </div>

            <div className="field">
              <label>
                Duração por Modo <span>30s (fixo)</span>
              </label>
              <div
                style={{
                  background: 'rgba(34, 255, 136, 0.08)',
                  border: '1px solid rgba(34, 255, 136, 0.3)',
                  borderRadius: 8,
                  padding: '8px 10px',
                  fontSize: 12,
                  color: '#bfead2',
                }}
              >
                Padronizado em <strong>30s por modo</strong> ({BATTERY_MODE_ORDER.length} modos = 4 min)
              </div>
            </div>

            <div className="field" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className={`toggle-chip ${caffeineLast4h ? 'on' : ''}`}
                onClick={() => setCaffeineLast4h(!caffeineLast4h)}
              >
                Tomou cafeína nas últimas 4h: {caffeineLast4h ? 'Sim' : 'Não'}
              </button>
            </div>
          </div>

          <div className="field">
            <label>Observações (opcional — ex: modelo do mouse, se usa óculos, etc.)</label>
            <input
              type="text"
              placeholder="Ex: Logitech G Pro Superlight, 800 DPI"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="text-input"
            />
          </div>
        </div>

        <button type="submit" className="btn-primary">
          <Play size={16} />
          Começar Sequência de {BATTERY_MODE_ORDER.length} Modos ({durationPerMode}s cada)
        </button>
      </form>
    </div>
  );
};
