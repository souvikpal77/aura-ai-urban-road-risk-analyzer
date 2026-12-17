import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Film,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Save,
  ScanEye,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DEMO_SCENARIOS, getScenarioById } from '../data/scenarios.ts';
import { evaluateSceneFrame, sampleScenarioActorsAtTime } from '../engine/riskEngine.ts';
import {
  analyzeVideoFrame,
  recordRiskEvent,
  requestEventExplanation,
} from '../services/api.ts';
import type {
  PairwiseInteractionAssessment,
  RiskEngineConfig,
  RiskEvent,
  RiskLevel,
  RiskTimelineEntry,
  TrackedObjectState,
  VideoFrameAnalysisResponse,
} from '../types/aura.ts';
import { RiskIndicator } from './RiskIndicator.tsx';

interface LiveAnalysisPageProps {
  selectedScenarioId: string;
  onSelectScenario: (id: string) => void;
  riskConfig: RiskEngineConfig;
  aiConfigured: boolean;
  onEventRecorded: (event: RiskEvent) => void;
  onInspectEvent: (event: RiskEvent) => void;
  onNavigateInsights: () => void;
}

type InputMode = 'demo' | 'upload';
type RelativeMovement = 'Closing' | 'Steady' | 'Diverging';

const SCENARIO_DISPLAY_ORDER = [
  'scenario_safe',
  'scenario_moderate',
  'scenario_critical',
  'scenario_mixed',
];

function isReducedMotionPreferred(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function getRiskStrokeColor(level: RiskLevel): string {
  switch (level) {
    case 'CRITICAL':
      return '#EF4444';
    case 'HIGH':
      return '#F97316';
    case 'MODERATE':
      return '#F59E0B';
    default:
      return '#10B981';
  }
}

function getRelativeMovement(
  actors: TrackedObjectState[],
  assessment: PairwiseInteractionAssessment | null,
  pixelsPerMeter: number
): RelativeMovement {
  if (!assessment) return 'Steady';
  const primary = actors.find((a) => a.trackId === assessment.primaryTrackId);
  const secondary = actors.find((a) => a.trackId === assessment.secondaryTrackId);
  if (!primary || !secondary) {
    return assessment.closingSpeedMps >= 0.6 ? 'Closing' : 'Steady';
  }
  const dx = secondary.position.x - primary.position.x;
  const dy = secondary.position.y - primary.position.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return 'Steady';

  const rvx = secondary.velocity.vx - primary.velocity.vx;
  const rvy = secondary.velocity.vy - primary.velocity.vy;
  // Negative radial rate means distance is decreasing (approaching / closing)
  const radialRateMps = ((dx * rvx + dy * rvy) / dist) / pixelsPerMeter;
  if (radialRateMps <= -0.35) return 'Closing';
  if (radialRateMps >= 0.35) return 'Diverging';
  return 'Steady';
}

function CircularRiskGauge({
  score,
  level,
}: {
  score: number;
  level: RiskLevel;
}) {
  const size = 116;
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference - (clamped / 100) * circumference;
  const strokeColor = getRiskStrokeColor(level);

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Risk score ${clamped} out of 100, classified as ${level}`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200 dark:text-slate-800/90"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 180ms ease, stroke 180ms ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display text-2xl font-bold leading-none tabular-nums">
          {clamped}
        </span>
        <span className="mt-1 font-mono text-[10px] text-[var(--aura-text-muted)] tracking-wider">
          / 100
        </span>
      </div>
    </div>
  );
}

export function LiveAnalysisPage({
  selectedScenarioId,
  onSelectScenario,
  riskConfig,
  aiConfigured,
  onEventRecorded,
  onInspectEvent,
  onNavigateInsights,
}: LiveAnalysisPageProps) {
  const [mode, setMode] = useState<InputMode>('demo');
  const scenario = useMemo(() => getScenarioById(selectedScenarioId), [selectedScenarioId]);

  const orderedScenarios = useMemo(() => {
    return [...DEMO_SCENARIOS].sort(
      (a, b) =>
        SCENARIO_DISPLAY_ORDER.indexOf(a.id) - SCENARIO_DISPLAY_ORDER.indexOf(b.id)
    );
  }, []);

  // Playback & overlay controls (avoid auto-starting continuous animation under reduced motion)
  const [isPlaying, setIsPlaying] = useState(() => !isReducedMotionPreferred());
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [showTrajectories, setShowTrajectories] = useState(true);
  const [showPredictions, setShowPredictions] = useState(true);
  const [showInteractionZone, setShowInteractionZone] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Timeline, peak tracking, and event persistence
  const [timelineLog, setTimelineLog] = useState<RiskTimelineEntry[]>([]);
  const [peakAssessment, setPeakAssessment] =
    useState<PairwiseInteractionAssessment | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedEvent, setLastSavedEvent] = useState<RiskEvent | null>(null);
  const [aiBriefing, setAiBriefing] = useState<string | null>(null);
  const [aiBriefingLoading, setAiBriefingLoading] = useState(false);
  const [aiDegraded, setAiDegraded] = useState(false);

  // Uploaded video mode state
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const [uploadedVideoName, setUploadedVideoName] = useState<string>('');
  const [videoMuted, setVideoMuted] = useState<boolean>(true);
  const [videoPlaying, setVideoPlaying] = useState<boolean>(false);
  const [videoCurrentTime, setVideoCurrentTime] = useState<number>(0);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [frameAnalyzing, setFrameAnalyzing] = useState(false);
  const [frameError, setFrameError] = useState<string | null>(null);
  const [frameResult, setFrameResult] = useState<VideoFrameAnalysisResponse | null>(null);

  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const recordedMilestonesRef = useRef<Set<string>>(new Set());
  const autoRecordedRunRef = useRef<boolean>(false);
  const runIdRef = useRef<number>(0);

  const resetDemoRun = useCallback(() => {
    runIdRef.current += 1;
    setCurrentTime(0);
    setTimelineLog([
      {
        timeLabel: '00:00:00',
        offsetSeconds: 0,
        message: 'Scene initialized · Road-user detector active',
        level: 'LOW',
      },
    ]);
    setPeakAssessment(null);
    setSaveError(null);
    setLastSavedEvent(null);
    setAiBriefing(null);
    setAiBriefingLoading(false);
    recordedMilestonesRef.current = new Set(['init']);
    autoRecordedRunRef.current = false;
    setIsPlaying(!isReducedMotionPreferred());
  }, []);

  // Reset run state whenever scenario switches
  useEffect(() => {
    resetDemoRun();
  }, [selectedScenarioId, resetDemoRun]);

  // Clean up object URL on unmount / replace
  useEffect(() => {
    return () => {
      if (uploadedVideoUrl) {
        URL.revokeObjectURL(uploadedVideoUrl);
      }
    };
  }, [uploadedVideoUrl]);

  // Sync fullscreen status
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const handleToggleFullscreen = async () => {
    const el = viewportContainerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframe contexts
    }
  };

  // Animation loop for Demo Scenario mode
  useEffect(() => {
    if (mode !== 'demo' || !isPlaying) return;

    const reducedMotion = isReducedMotionPreferred();
    if (reducedMotion) {
      // Under reduced motion, step deterministically at a restrained interval only when explicitly started
      const stepMs = 250;
      const intervalId = window.setInterval(() => {
        setCurrentTime((prev) => {
          const next = prev + (stepMs / 1000) * playbackSpeed;
          if (next >= scenario.durationSeconds) {
            setIsPlaying(false);
            return scenario.durationSeconds;
          }
          return next;
        });
      }, stepMs);
      return () => window.clearInterval(intervalId);
    }

    let animId = 0;
    let lastMs = performance.now();

    const tick = (nowMs: number) => {
      const dt = ((nowMs - lastMs) / 1000) * playbackSpeed;
      lastMs = nowMs;

      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= scenario.durationSeconds) {
          setIsPlaying(false);
          return scenario.durationSeconds;
        }
        return next;
      });

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [mode, isPlaying, playbackSpeed, scenario.durationSeconds]);

  // Deterministic frame state
  const currentActors = useMemo(
    () => sampleScenarioActorsAtTime(scenario, currentTime),
    [scenario, currentTime]
  );

  const currentEvaluation = useMemo(
    () => evaluateSceneFrame(currentActors, scenario.pixelsPerMeter, riskConfig),
    [currentActors, scenario.pixelsPerMeter, riskConfig]
  );

  const activeAssessment: PairwiseInteractionAssessment | null =
    mode === 'demo'
      ? currentEvaluation.peakInteraction
      : frameResult?.assessment ?? null;

  const relativeMovement: RelativeMovement = useMemo(() => {
    if (mode === 'demo') {
      return getRelativeMovement(
        currentActors,
        currentEvaluation.peakInteraction,
        scenario.pixelsPerMeter
      );
    }
    if (!frameResult?.assessment) return 'Steady';
    return frameResult.assessment.closingSpeedMps >= 0.6 ? 'Closing' : 'Steady';
  }, [mode, currentActors, currentEvaluation, scenario.pixelsPerMeter, frameResult]);

  // Persist safety event + optionally enrich AI explanation with deterministic fallback
  const persistInteractionEvent = useCallback(
    async (
      assessmentToSave: PairwiseInteractionAssessment,
      timelineSnapshot: RiskTimelineEntry[],
      isAutoSave = false
    ) => {
      const activeRunId = runIdRef.current;
      setSavingEvent(true);
      setSaveError(null);

      const finalTimeline =
        timelineSnapshot.length > 0
          ? timelineSnapshot
          : [
              {
                timeLabel: '00:00:00',
                offsetSeconds: 0,
                message: `Analyzed interaction scored ${assessmentToSave.riskLevel} (${assessmentToSave.riskScore}/100)`,
                level: assessmentToSave.riskLevel,
              },
            ];

      try {
        const created = await recordRiskEvent({
          scenarioId: mode === 'demo' ? scenario.id : 'uploaded_video_frame',
          scenarioName:
            mode === 'demo'
              ? scenario.name
              : uploadedVideoName || 'Uploaded Road Footage',
          dataOrigin: mode === 'demo' ? 'DEMO_SCENARIO' : 'UPLOADED_VIDEO',
          locationLabel:
            mode === 'demo'
              ? scenario.locationLabel
              : 'Uploaded Footage · Frame Inspection',
          primaryUserType: assessmentToSave.primaryCategory,
          secondaryUserType: assessmentToSave.secondaryCategory,
          primaryTrackId: assessmentToSave.primaryTrackId,
          secondaryTrackId: assessmentToSave.secondaryTrackId,
          riskLevel: assessmentToSave.riskLevel,
          riskScore: assessmentToSave.riskScore,
          ttcSeconds: assessmentToSave.ttcSeconds,
          proximityLabel: assessmentToSave.proximityLabel,
          trajectoryConflict: assessmentToSave.trajectoryConflict,
          confidenceLabel: assessmentToSave.confidenceLabel,
          reason:
            mode === 'upload' && frameResult?.interactionObserved?.sceneSummary
              ? frameResult.interactionObserved.sceneSummary
              : assessmentToSave.explanation,
          breakdown: assessmentToSave.breakdown,
          timeline: finalTimeline,
          recommendedInterventions: assessmentToSave.interventions,
        });

        if (mode === 'demo' && runIdRef.current !== activeRunId) {
          return;
        }

        onEventRecorded(created);
        setLastSavedEvent(created);

        if (mode === 'demo' && !recordedMilestonesRef.current.has('recorded')) {
          recordedMilestonesRef.current.add('recorded');
          setTimelineLog((prev) => [
            ...prev,
            {
              timeLabel: `00:00:${String(
                Math.min(Math.floor(scenario.durationSeconds), Math.floor(currentTime))
              ).padStart(2, '0')}`,
              offsetSeconds: Number(currentTime.toFixed(1)),
              message: `Event recorded (${created.eventCode} · ${created.riskLevel})`,
              level: created.riskLevel,
            },
          ]);
        }

        // Request optional Gemini briefing if configured; silently fall back on failure
        if (aiConfigured) {
          setAiBriefingLoading(true);
          try {
            const { explanation } = await requestEventExplanation(created.id);
            if (runIdRef.current === activeRunId || mode === 'upload') {
              setAiBriefing(explanation);
              setAiDegraded(false);
            }
          } catch {
            setAiDegraded(true);
          } finally {
            setAiBriefingLoading(false);
          }
        }
      } catch (err: unknown) {
        if (isAutoSave) {
          autoRecordedRunRef.current = false;
        }
        setSaveError(
          err instanceof Error
            ? err.message
            : 'Unable to persist safety event. Please retry.'
        );
      } finally {
        setSavingEvent(false);
      }
    },
    [
      mode,
      scenario,
      uploadedVideoName,
      frameResult,
      onEventRecorded,
      currentTime,
      aiConfigured,
    ]
  );

  // Deterministic timeline milestones + automatic completion recording
  useEffect(() => {
    if (mode !== 'demo') return;
    const peak = currentEvaluation.peakInteraction;
    if (!peak) return;

    const nextPeak =
      !peakAssessment || peak.riskScore >= peakAssessment.riskScore
        ? peak
        : peakAssessment;
    if (nextPeak !== peakAssessment) {
      setPeakAssessment(nextPeak);
    }

    const timeLabel = `00:00:${String(Math.floor(currentTime)).padStart(2, '0')}`;
    const pendingEntries: RiskTimelineEntry[] = [];

    const queueMilestone = (
      key: string,
      message: string,
      level: RiskTimelineEntry['level']
    ) => {
      if (recordedMilestonesRef.current.has(key)) return;
      recordedMilestonesRef.current.add(key);
      pendingEntries.push({
        timeLabel,
        offsetSeconds: Number(currentTime.toFixed(1)),
        message,
        level,
      });
    };

    if (currentActors.length > 0 && currentTime >= 0.25) {
      const ped = currentActors.find((a) => a.category === 'Pedestrian');
      if (ped) {
        queueMilestone('det-ped', `${ped.trackId} (${ped.category}) detected`, 'LOW');
      }
    }

    if (currentTime >= 1.0 && currentActors.length >= 2) {
      queueMilestone(
        'enter-zone',
        `${peak.secondaryTrackId} (${peak.secondaryCategory}) entered interaction zone`,
        'LOW'
      );
    }

    if (peak.trajectoryConflict) {
      queueMilestone(
        'conflict',
        `Trajectory conflict detected (${peak.primaryTrackId} ↔ ${peak.secondaryTrackId})`,
        peak.riskLevel === 'LOW' ? 'MODERATE' : peak.riskLevel
      );
    }

    if (peak.riskLevel === 'MODERATE') {
      queueMilestone(
        'lvl-mod',
        `Risk escalated to MODERATE (${peak.riskScore}/100)`,
        'MODERATE'
      );
    } else if (peak.riskLevel === 'HIGH') {
      queueMilestone(
        'lvl-high',
        `Risk escalated to HIGH (${peak.riskScore}/100)`,
        'HIGH'
      );
    } else if (peak.riskLevel === 'CRITICAL') {
      queueMilestone(
        'lvl-crit',
        `Risk escalated to CRITICAL (${peak.riskScore}/100${
          peak.ttcSeconds !== null ? ` · TTC ${peak.ttcSeconds.toFixed(1)} s` : ''
        })`,
        'CRITICAL'
      );
    }

    const hadElevatedRisk =
      recordedMilestonesRef.current.has('lvl-mod') ||
      recordedMilestonesRef.current.has('lvl-high') ||
      recordedMilestonesRef.current.has('lvl-crit') ||
      recordedMilestonesRef.current.has('conflict');

    const hasSeparatedAfterRisk =
      hadElevatedRisk &&
      !peak.trajectoryConflict &&
      peak.riskLevel === 'LOW' &&
      currentTime >= 4.8;

    if (hasSeparatedAfterRisk) {
      queueMilestone('sep', 'Road users separated · safety margin restored', 'LOW');
    }

    const isEndOfClip = currentTime >= scenario.durationSeconds - 0.05;
    if (
      isEndOfClip &&
      !hadElevatedRisk &&
      (!nextPeak || nextPeak.riskScore < riskConfig.thresholds.moderateMin)
    ) {
      queueMilestone(
        'safe-complete',
        'No safety event recorded · separation stayed nominal',
        'LOW'
      );
    }

    const updatedLog =
      pendingEntries.length > 0 ? [...timelineLog, ...pendingEntries] : timelineLog;

    if (pendingEntries.length > 0) {
      setTimelineLog(updatedLog);
    }

    // Automatically record once per run when an elevated interaction finishes or separates
    const shouldAutoRecord =
      !autoRecordedRunRef.current &&
      !lastSavedEvent &&
      !savingEvent &&
      nextPeak.riskScore >= riskConfig.thresholds.moderateMin &&
      (hasSeparatedAfterRisk || isEndOfClip);

    if (shouldAutoRecord) {
      autoRecordedRunRef.current = true;
      void persistInteractionEvent(nextPeak, updatedLog, true);
    }
  }, [
    mode,
    currentTime,
    currentActors,
    currentEvaluation,
    peakAssessment,
    timelineLog,
    scenario.durationSeconds,
    riskConfig.thresholds.moderateMin,
    lastSavedEvent,
    savingEvent,
    persistInteractionEvent,
  ]);

  // Draw refined CV overlay canvas in Demo Mode
  useEffect(() => {
    if (mode !== 'demo') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const sx = w / 1000;
    const sy = h / 600;

    ctx.clearRect(0, 0, w, h);

    // Asphalt surface + subtle spatial reference grid
    ctx.fillStyle = '#0B0F17';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= w; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy <= h; gy += 48) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Main roadway geometry
    ctx.fillStyle = '#131A26';
    ctx.fillRect(0, 205 * sy, w, 205 * sy);
    if (
      scenario.roadLayout === 'four_way_crosswalk' ||
      scenario.roadLayout === 'urban_t_junction'
    ) {
      ctx.fillRect(465 * sx, 0, 150 * sx, h);
    }

    // Curb boundaries
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 205 * sy);
    ctx.lineTo(w, 205 * sy);
    ctx.moveTo(0, 410 * sy);
    ctx.lineTo(w, 410 * sy);
    ctx.stroke();

    // Dashed centerline
    ctx.save();
    ctx.setLineDash([14, 14]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, 308 * sy);
    ctx.lineTo(w, 308 * sy);
    ctx.stroke();
    ctx.restore();

    // Crosswalk markings
    const crosswalkX =
      scenario.roadLayout === 'dense_market_corridor' ? 545 : 505;
    ctx.fillStyle = 'rgba(241, 245, 249, 0.15)';
    for (let stripeY = 218; stripeY <= 392; stripeY += 26) {
      ctx.fillRect(crosswalkX * sx, stripeY * sy, 66 * sx, 12 * sy);
    }

    const peak = currentEvaluation.peakInteraction;

    const moderateMin = riskConfig.thresholds.moderateMin;

    // Subtle spatial interaction zone boundary
    if (showInteractionZone) {
      const zoneCenterX = (crosswalkX + 32) * sx;
      const zoneCenterY = 296 * sy;
      const isConflictActive = peak && (peak.trajectoryConflict || peak.riskScore >= moderateMin);
      const zoneStroke =
        isConflictActive && peak.riskLevel === 'CRITICAL'
          ? 'rgba(239, 68, 68, 0.42)'
          : isConflictActive && peak.riskLevel === 'HIGH'
            ? 'rgba(249, 115, 22, 0.36)'
            : isConflictActive && peak.riskLevel === 'MODERATE'
              ? 'rgba(245, 158, 11, 0.32)'
              : 'rgba(59, 130, 246, 0.2)';

      if (isConflictActive && peak.riskLevel !== 'LOW') {
        ctx.fillStyle =
          peak.riskLevel === 'CRITICAL'
            ? 'rgba(239, 68, 68, 0.06)'
            : peak.riskLevel === 'HIGH'
              ? 'rgba(249, 115, 22, 0.05)'
              : 'rgba(245, 158, 11, 0.04)';
        ctx.beginPath();
        ctx.ellipse(zoneCenterX, zoneCenterY, 96 * sx, 78 * sy, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = zoneStroke;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(zoneCenterX, zoneCenterY, 96 * sx, 78 * sy, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Historical trajectories & predicted lookahead vectors
    for (const actor of currentActors) {
      const isPeakActor =
        peak &&
        peak.riskScore >= moderateMin &&
        (actor.trackId === peak.primaryTrackId ||
          actor.trackId === peak.secondaryTrackId);

      const accent =
        isPeakActor && peak.riskLevel === 'CRITICAL'
          ? '#EF4444'
          : isPeakActor && peak.riskLevel === 'HIGH'
            ? '#F97316'
            : isPeakActor && peak.riskLevel === 'MODERATE'
              ? '#F59E0B'
              : '#3B82F6';

      if (showTrajectories && actor.trail.length > 1) {
        ctx.beginPath();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = isPeakActor ? 0.72 : 0.3;
        ctx.lineWidth = isPeakActor ? 2 : 1.4;
        actor.trail.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x * sx, pt.y * sy);
          else ctx.lineTo(pt.x * sx, pt.y * sy);
        });
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (showPredictions && actor.predictedPath.length > 1) {
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = isPeakActor ? 0.92 : 0.45;
        ctx.lineWidth = isPeakActor ? 1.8 : 1.2;
        actor.predictedPath.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x * sx, pt.y * sy);
          else ctx.lineTo(pt.x * sx, pt.y * sy);
        });
        ctx.stroke();
        ctx.restore();
      }
    }

    // Proximity & TTC readout vector between converging actors
    if (showInteractionZone && peak && peak.riskScore >= moderateMin) {
      const a = currentActors.find((x) => x.trackId === peak.primaryTrackId);
      const b = currentActors.find((x) => x.trackId === peak.secondaryTrackId);
      if (a && b) {
        const lineColor = getRiskStrokeColor(peak.riskLevel);
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(a.position.x * sx, a.position.y * sy);
        ctx.lineTo(b.position.x * sx, b.position.y * sy);
        ctx.stroke();
        ctx.restore();

        const mx = ((a.position.x + b.position.x) / 2) * sx;
        const my = ((a.position.y + b.position.y) / 2) * sy - 16;
        const labelText =
          peak.ttcSeconds !== null
            ? `TTC ${peak.ttcSeconds.toFixed(1)} s · ${peak.distanceMeters.toFixed(1)} m`
            : `${peak.distanceMeters.toFixed(1)} m margin`;
        ctx.font = '500 10.5px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(labelText).width;
        ctx.fillStyle = 'rgba(8, 11, 16, 0.92)';
        ctx.fillRect(mx - tw / 2 - 6, my - 11, tw + 12, 17);
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 1;
        ctx.strokeRect(mx - tw / 2 - 6, my - 11, tw + 12, 17);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(labelText, mx - tw / 2, my + 1.5);
      }
    }

    // Tracked actor silhouettes + hairline corner-bracket detection overlays
    for (const actor of currentActors) {
      const cx = actor.position.x * sx;
      const cy = actor.position.y * sy;
      const bw = actor.bbox.width * sx;
      const bh = actor.bbox.height * sy;
      const bx = cx - bw / 2;
      const by = cy - bh / 2;

      const isPeakActor =
        peak &&
        peak.riskScore >= moderateMin &&
        (actor.trackId === peak.primaryTrackId ||
          actor.trackId === peak.secondaryTrackId);

      const overlayColor =
        isPeakActor && peak.riskLevel === 'CRITICAL'
          ? '#EF4444'
          : isPeakActor && peak.riskLevel === 'HIGH'
            ? '#F97316'
            : isPeakActor && peak.riskLevel === 'MODERATE'
              ? '#F59E0B'
              : actor.category === 'Pedestrian' || actor.category === 'Two-wheeler'
                ? '#60A5FA'
                : '#94A3B8';

      // Oriented actor silhouette inside frame
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((actor.headingDeg * Math.PI) / 180);
      if (actor.category === 'Pedestrian') {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(bw, bh) * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else if (actor.category === 'Two-wheeler' || actor.category === 'Bicycle') {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
        ctx.fillRect(-bw * 0.34, -bh * 0.16, bw * 0.68, bh * 0.32);
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.52)';
        ctx.fillRect(-bw * 0.38, -bh * 0.34, bw * 0.76, bh * 0.68);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(bw * 0.08, -bh * 0.26, bw * 0.16, bh * 0.52);
      }
      ctx.restore();

      // Hairline box + crisp corner ticks
      ctx.strokeStyle = overlayColor;
      ctx.globalAlpha = 0.32;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.globalAlpha = 1;

      const tick = 5;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(bx, by + tick);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + tick, by);
      ctx.moveTo(bx + bw - tick, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + tick);
      ctx.moveTo(bx, by + bh - tick);
      ctx.lineTo(bx, by + bh);
      ctx.lineTo(bx + tick, by + bh);
      ctx.moveTo(bx + bw - tick, by + bh);
      ctx.lineTo(bx + bw, by + bh);
      ctx.lineTo(bx + bw, by + bh - tick);
      ctx.stroke();

      // Minimal CV readout tag (trackId + category + confidence)
      const shortCat =
        actor.category === 'Two-wheeler'
          ? '2W'
          : actor.category === 'Auto-rickshaw'
            ? 'AUTO'
            : actor.category === 'Pedestrian'
              ? 'PED'
              : actor.category.toUpperCase();
      const tag = `${actor.trackId} · ${shortCat} · ${actor.confidence.toFixed(2)}`;
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(tag).width;
      ctx.fillStyle = 'rgba(8, 11, 16, 0.9)';
      ctx.fillRect(bx, by - 16, tw + 8, 14);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(tag, bx + 4, by - 5.5);
    }
  }, [
    mode,
    scenario,
    currentActors,
    currentEvaluation,
    riskConfig.thresholds.moderateMin,
    showTrajectories,
    showPredictions,
    showInteractionZone,
  ]);

  // Uploaded video handlers
  const handleVideoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (uploadedVideoUrl) {
      URL.revokeObjectURL(uploadedVideoUrl);
    }
    const url = URL.createObjectURL(file);
    setUploadedVideoUrl(url);
    setUploadedVideoName(file.name);
    setVideoPlaying(false);
    setVideoCurrentTime(0);
    setVideoDuration(0);
    setFrameResult(null);
    setFrameError(null);
    setSaveError(null);
    setLastSavedEvent(null);
    setAiBriefing(null);
  };

  const handleToggleUploadedVideoPlay = async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      try {
        await video.play();
        setVideoPlaying(true);
      } catch {
        setVideoPlaying(false);
      }
    } else {
      video.pause();
      setVideoPlaying(false);
    }
  };

  const handleRestartUploadedVideo = () => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    setVideoCurrentTime(0);
  };

  const handleToggleMute = () => {
    const video = videoRef.current;
    const nextMuted = !videoMuted;
    setVideoMuted(nextMuted);
    if (video) {
      video.muted = nextMuted;
    }
  };

  const handleAnalyzeVideoFrame = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setFrameError('Load and play or pause a video frame before running frame inspection.');
      return;
    }

    setFrameAnalyzing(true);
    setFrameError(null);
    setLastSavedEvent(null);
    setAiBriefing(null);

    try {
      const offscreen = document.createElement('canvas');
      const maxWidth = 960;
      const scale = Math.min(1, maxWidth / (video.videoWidth || 960));
      offscreen.width = Math.round((video.videoWidth || 960) * scale);
      offscreen.height = Math.round((video.videoHeight || 540) * scale);
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('Canvas capture unavailable.');
      ctx.drawImage(video, 0, 0, offscreen.width, offscreen.height);

      const dataUrl = offscreen.toDataURL('image/jpeg', 0.84);
      const result = await analyzeVideoFrame(dataUrl, 'image/jpeg');
      setFrameResult(result);
    } catch (err: unknown) {
      setAiDegraded(true);
      setFrameError(
        err instanceof Error
          ? err.message
          : 'Analysis unavailable. Check the input source and try again.'
      );
    } finally {
      setFrameAnalyzing(false);
    }
  };

  const handleManualRecord = () => {
    const targetAssessment =
      mode === 'demo'
        ? peakAssessment ?? currentEvaluation.peakInteraction
        : frameResult?.assessment;
    if (!targetAssessment || savingEvent) return;
    void persistInteractionEvent(targetAssessment, timelineLog, false);
  };

  const aiStatusReady = aiConfigured && !aiDegraded;

  return (
    <div className="space-y-6 aura-enter">
      {/* Header & Input Source Switch */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--aura-border)]">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Live Road-Scene Analysis
          </h1>
          <p className="text-sm text-[var(--aura-text-muted)] mt-1">
            Inspect road-user trajectories, proximity margins, and explainable safety risk in real time.
          </p>
        </div>

        <div
          className="inline-flex items-center p-1 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] self-start"
          role="tablist"
          aria-label="Analysis input source"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'demo'}
            onClick={() => setMode('demo')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              mode === 'demo'
                ? 'bg-blue-600 text-white'
                : 'text-[var(--aura-text-muted)] hover:text-[var(--aura-text)]'
            }`}
          >
            <Film className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Demo Scenarios</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'upload'}
            onClick={() => setMode('upload')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              mode === 'upload'
                ? 'bg-blue-600 text-white'
                : 'text-[var(--aura-text-muted)] hover:text-[var(--aura-text)]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Upload Video</span>
          </button>
        </div>
      </div>

      {/* Compact Scenario Selector */}
      {mode === 'demo' && (
        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
          role="group"
          aria-label="Demo scenario presets"
        >
          {orderedScenarios.map((item) => {
            const selected = item.id === scenario.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectScenario(item.id)}
                className={`text-left px-4 py-3 rounded-lg border transition-colors cursor-pointer ${
                  selected
                    ? 'border-blue-500 bg-blue-600/10'
                    : 'border-[var(--aura-border)] bg-[var(--aura-surface)] hover:bg-[var(--aura-surface-elevated)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono text-[var(--aura-text-muted)]">
                  <span>{item.code}</span>
                  <span>ILLUSTRATIVE PoC SCENARIO</span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold truncate">
                    {item.name}
                  </span>
                  <RiskIndicator level={item.expectedClassification} compact />
                </div>
                <div className="mt-0.5 text-xs text-[var(--aura-text-muted)] truncate">
                  {item.locationLabel}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Split: Zone 1 Viewport (Left 8 cols) + Zone 2 Current Risk Panel (Right 4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* ZONE 1: ROAD ANALYSIS VIEWPORT */}
        <div
          ref={viewportContainerRef}
          className="xl:col-span-8 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel overflow-hidden flex flex-col"
        >
          {/* Viewport Top Status Bar */}
          <div className="px-4 py-3 border-b border-[var(--aura-border)] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5 font-mono">
              <span className="inline-flex items-center gap-1.5 font-semibold tracking-wider text-emerald-600 dark:text-emerald-400">
                <span
                  className={`w-1.5 h-1.5 rounded-full bg-emerald-500 ${
                    (mode === 'demo' && isPlaying) || frameAnalyzing ? 'animate-pulse' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {mode === 'demo'
                    ? isPlaying
                      ? 'ANALYSIS ACTIVE'
                      : currentTime >= scenario.durationSeconds
                        ? 'ANALYSIS COMPLETE'
                        : 'PAUSED'
                    : 'LIVE INPUT'}
                </span>
              </span>
              <span className="text-[var(--aura-text-muted)]" aria-hidden="true">
                ·
              </span>
              <span className="text-[var(--aura-text-muted)]">
                {mode === 'demo'
                  ? `DEMO SCENARIO · ${scenario.locationLabel}`
                  : `REAL INPUT · ${uploadedVideoName || 'Select road video'}`}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="font-mono text-[var(--aura-text-muted)] tabular-nums">
                {mode === 'demo'
                  ? `${currentActors.length} tracked · ${currentTime.toFixed(1)}s / ${scenario.durationSeconds.toFixed(1)}s`
                  : frameAnalyzing
                    ? 'Inspecting frame...'
                    : frameResult
                      ? `${frameResult.detectedUsers.length} detected`
                      : 'Ready'}
              </span>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen viewport' : 'Enter fullscreen viewport'}
                className="p-1.5 rounded-md border border-[var(--aura-border)] text-[var(--aura-text-muted)] hover:text-[var(--aura-text)] hover:bg-[var(--aura-surface-elevated)] transition-colors cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Road-Scene Display */}
          {mode === 'demo' ? (
            <div className="bg-[#0B0F17] flex-1 flex items-center justify-center">
              <canvas
                ref={canvasRef}
                width={960}
                height={540}
                aria-label={`Live road-scene analysis viewport for ${scenario.name}`}
                className="w-full h-auto block"
              />
            </div>
          ) : (
            <div className="relative bg-[#0B0F17] min-h-[380px] flex items-center justify-center">
              {!uploadedVideoUrl ? (
                <div className="p-10 text-center max-w-md space-y-4">
                  <Upload className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">
                      Upload Road-Scene Video
                    </h2>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      Load an MP4, WebM, or MOV road clip from your device. Scrub to any interaction and run frame inspection to detect road users and compute risk.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md cursor-pointer">
                    <span>Choose Video File</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      onChange={handleVideoFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>
              ) : (
                <div className="relative w-full">
                  <video
                    ref={videoRef}
                    src={uploadedVideoUrl}
                    muted={videoMuted}
                    playsInline
                    onTimeUpdate={(e) => setVideoCurrentTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => {
                      setVideoDuration(e.currentTarget.duration || 0);
                      e.currentTarget.muted = videoMuted;
                    }}
                    onEnded={() => setVideoPlaying(false)}
                    className="w-full max-h-[500px] block bg-black"
                  />
                  {frameResult && frameResult.detectedUsers.length > 0 && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      aria-label="Detected road-user bounding box overlay"
                    >
                      {frameResult.detectedUsers.map((u) => (
                        <div
                          key={u.trackId}
                          style={{
                            left: `${u.normalizedBox.x / 10}%`,
                            top: `${u.normalizedBox.y / 10}%`,
                            width: `${u.normalizedBox.w / 10}%`,
                            height: `${u.normalizedBox.h / 10}%`,
                          }}
                          className="absolute border border-blue-400/80 bg-blue-500/10"
                        >
                          <span className="absolute -top-5 left-0 bg-[#080B10]/90 text-slate-100 font-mono text-[10px] px-1.5 py-0.5 whitespace-nowrap">
                            {u.trackId} · {u.category} ({u.confidence.toFixed(2)})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Subordinate Playback Controls */}
          {mode === 'demo' ? (
            <div className="px-4 py-3 border-t border-[var(--aura-border)] space-y-2.5 bg-[var(--aura-surface)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (currentTime >= scenario.durationSeconds) {
                        resetDemoRun();
                      } else {
                        setIsPlaying((p) => !p);
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Play</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={resetDemoRun}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-[var(--aura-border)] hover:bg-[var(--aura-surface-elevated)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Restart</span>
                  </button>

                  <select
                    aria-label="Playback speed"
                    value={playbackSpeed}
                    onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                    className="px-2 py-1.5 text-xs font-mono rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] cursor-pointer"
                  >
                    <option value={0.5}>0.5x</option>
                    <option value={1}>1.0x</option>
                  </select>
                </div>

                {/* Subtle Overlay Toggles */}
                <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--aura-text-muted)]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showTrajectories}
                      onChange={(e) => setShowTrajectories(e.target.checked)}
                    />
                    <span>Trajectories</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPredictions}
                      onChange={(e) => setShowPredictions(e.target.checked)}
                    />
                    <span>Predicted Path</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showInteractionZone}
                      onChange={(e) => setShowInteractionZone(e.target.checked)}
                    />
                    <span>Interaction Zone</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <label htmlFor="scenario-scrubber" className="sr-only">
                  Scenario timeline position
                </label>
                <input
                  id="scenario-scrubber"
                  type="range"
                  min={0}
                  max={scenario.durationSeconds}
                  step={0.05}
                  value={currentTime}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setCurrentTime(Number(e.target.value));
                  }}
                  className="w-full accent-blue-500 cursor-pointer"
                />
              </div>
            </div>
          ) : (
            <div className="px-4 py-3 border-t border-[var(--aura-border)] space-y-2.5 bg-[var(--aura-surface)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {uploadedVideoUrl && (
                    <>
                      <button
                        type="button"
                        onClick={handleToggleUploadedVideoPlay}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {videoPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Play</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleRestartUploadedVideo}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-[var(--aura-border)] hover:bg-[var(--aura-surface-elevated)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Restart</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleMute}
                        aria-label={videoMuted ? 'Unmute video' : 'Mute video'}
                        className="p-1.5 rounded-md border border-[var(--aura-border)] text-[var(--aura-text-muted)] hover:text-[var(--aura-text)] hover:bg-[var(--aura-surface-elevated)] cursor-pointer"
                      >
                        {videoMuted ? (
                          <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </>
                  )}

                  <label className="px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--aura-border)] hover:bg-[var(--aura-surface-elevated)] cursor-pointer whitespace-nowrap">
                    <span>{uploadedVideoUrl ? 'Replace Video' : 'Select Video'}</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      onChange={handleVideoFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>

                {uploadedVideoUrl && (
                  <button
                    type="button"
                    onClick={handleAnalyzeVideoFrame}
                    disabled={frameAnalyzing}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {frameAnalyzing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ScanEye className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Inspect Current Frame</span>
                  </button>
                )}
              </div>

              {uploadedVideoUrl && videoDuration > 0 && (
                <div className="flex items-center gap-3">
                  <label htmlFor="upload-scrubber" className="sr-only">
                    Uploaded video timeline
                  </label>
                  <input
                    id="upload-scrubber"
                    type="range"
                    min={0}
                    max={videoDuration}
                    step={0.05}
                    value={videoCurrentTime}
                    onChange={(e) => {
                      const t = Number(e.target.value);
                      if (videoRef.current) videoRef.current.currentTime = t;
                      setVideoCurrentTime(t);
                    }}
                    className="w-full accent-blue-500 cursor-pointer"
                  />
                  <span className="font-mono text-[11px] text-[var(--aura-text-muted)] tabular-nums shrink-0">
                    {videoCurrentTime.toFixed(1)}s / {videoDuration.toFixed(1)}s
                  </span>
                </div>
              )}

              {frameError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {frameError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* ZONE 2: PERSISTENT CURRENT RISK INTELLIGENCE PANEL */}
        <aside
          aria-label="Current risk assessment"
          className="xl:col-span-4 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel aura-subtle-grid p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-[var(--aura-text-muted)]">
              CURRENT RISK
            </span>
            <span className="font-mono text-[10.5px] text-[var(--aura-text-muted)]">
              AURA PoC Risk Model
            </span>
          </div>

          {activeAssessment ? (
            <>
              {/* Gauge + Risk Tier Header */}
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--aura-border)]">
                <CircularRiskGauge
                  score={activeAssessment.riskScore}
                  level={activeAssessment.riskLevel}
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <RiskIndicator level={activeAssessment.riskLevel} />
                  <div className="font-display text-base font-semibold leading-snug">
                    {activeAssessment.primaryCategory} ×{' '}
                    {activeAssessment.secondaryCategory}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--aura-text-muted)]">
                    {activeAssessment.primaryTrackId} ↔{' '}
                    {activeAssessment.secondaryTrackId}
                  </div>
                </div>
              </div>

              {/* Live Telemetry Metrics */}
              <dl className="grid grid-cols-2 gap-y-3.5 gap-x-4 text-xs">
                <div>
                  <dt className="text-[var(--aura-text-muted)]">TTC signal</dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                    {activeAssessment.ttcSeconds !== null
                      ? `${activeAssessment.ttcSeconds.toFixed(1)} s`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aura-text-muted)]">Trajectory conflict</dt>
                  <dd className="mt-0.5 text-sm font-medium">
                    {activeAssessment.trajectoryConflict ? 'Detected' : 'Not detected'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aura-text-muted)]">Relative proximity</dt>
                  <dd className="mt-0.5 text-sm font-medium tabular-nums">
                    {activeAssessment.proximityLabel} ({activeAssessment.distanceMeters} m)
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aura-text-muted)]">Relative movement</dt>
                  <dd className="mt-0.5 text-sm font-medium">{relativeMovement}</dd>
                </div>
              </dl>

              {/* Why This Was Flagged + Supporting Signals */}
              <div className="pt-4 border-t border-[var(--aura-border)] space-y-2.5">
                <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                  WHY THIS WAS FLAGGED
                </div>
                <p className="text-sm leading-relaxed text-[var(--aura-text)]">
                  {mode === 'upload' && frameResult?.interactionObserved?.sceneSummary
                    ? frameResult.interactionObserved.sceneSummary
                    : activeAssessment.explanation}
                </p>
                <div className="font-mono text-[11px] text-[var(--aura-text-muted)] space-y-1 pt-1">
                  <div className="flex justify-between">
                    <span>Trajectory conflict</span>
                    <span>
                      {activeAssessment.trajectoryConflict ? 'Converging path' : 'Clear'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Safety margin</span>
                    <span className="tabular-nums">
                      {activeAssessment.distanceMeters.toFixed(1)} m ({activeAssessment.proximityLabel})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Closing rate</span>
                    <span className="tabular-nums">
                      {activeAssessment.closingSpeedMps.toFixed(1)} m/s
                    </span>
                  </div>
                </div>

                {(aiBriefingLoading || aiBriefing) && (
                  <div className="mt-2 pt-2.5 border-t border-[var(--aura-border)] text-xs space-y-1">
                    <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-blue-600 dark:text-blue-400">
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                      <span>AI SAFETY SUMMARY</span>
                    </div>
                    {aiBriefingLoading ? (
                      <p className="text-[var(--aura-text-muted)]">
                        Generating context briefing...
                      </p>
                    ) : (
                      <p className="text-[var(--aura-text-muted)] leading-relaxed">
                        {aiBriefing}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Contributing Factors (Deterministic Breakdown) */}
              <div className="pt-4 border-t border-[var(--aura-border)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Contributing Factors</span>
                  <span className="font-mono text-[10.5px] text-[var(--aura-text-muted)]">
                    Confidence: {activeAssessment.confidenceLabel}
                  </span>
                </div>

                <div className="font-mono text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[var(--aura-text-muted)]">Trajectory conflict</span>
                    <span className="tabular-nums">
                      +{activeAssessment.breakdown.trajectoryConflict}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--aura-text-muted)]">Closing speed</span>
                    <span className="tabular-nums">
                      +{activeAssessment.breakdown.closingSpeed}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--aura-text-muted)]">Proximity</span>
                    <span className="tabular-nums">
                      +{activeAssessment.breakdown.proximity}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--aura-text-muted)]">TTC signal</span>
                    <span className="tabular-nums">
                      +{activeAssessment.breakdown.ttcSignal}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--aura-text-muted)]">Vulnerable user</span>
                    <span className="tabular-nums">
                      +{activeAssessment.breakdown.vulnerableUserWeight}
                    </span>
                  </div>
                  <div className="pt-1.5 mt-1.5 border-t border-[var(--aura-border)] flex justify-between font-semibold text-sm">
                    <span>Total</span>
                    <span className="tabular-nums">
                      {activeAssessment.breakdown.total}
                    </span>
                  </div>
                </div>

                <p className="pt-1 text-[11px] text-[var(--aura-text-muted)] leading-snug">
                  AURA PoC model — risk scores support prioritization and investigation; they are not crash probabilities or official safety standards.
                </p>
              </div>
            </>
          ) : (
            <p className="text-sm text-[var(--aura-text-muted)]">
              {mode === 'demo'
                ? 'Awaiting tracked road-user pair in scene...'
                : 'Upload a road video and run frame inspection to compute deterministic risk signals.'}
            </p>
          )}
        </aside>
      </div>

      {/* ZONE 3: BOTTOM WORKSPACE — TIMELINE + EVENT CONFIRMATION / INTERVENTION / MODEL STATUS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Bottom Left: ANALYSIS TIMELINE */}
        <section
          aria-label="Analysis timeline"
          className="lg:col-span-7 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-sm font-semibold tracking-wide uppercase">
                ANALYSIS TIMELINE
              </h2>
              <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
                {mode === 'demo'
                  ? `${scenario.code} · Deterministic trajectory & risk state progression`
                  : 'Frame inspection log for uploaded road clip'}
              </p>
            </div>
            {peakAssessment && mode === 'demo' && (
              <div className="font-mono text-xs text-[var(--aura-text-muted)] tabular-nums">
                Peak observed:{' '}
                <span className="font-semibold text-[var(--aura-text)]">
                  {peakAssessment.riskLevel} ({peakAssessment.riskScore}/100)
                </span>
              </div>
            )}
          </div>

          {mode === 'upload' ? (
            frameResult ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-4 py-2 border-b border-[var(--aura-border)]">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-[var(--aura-text-muted)] tabular-nums shrink-0">
                      00:00:{String(Math.floor(videoCurrentTime)).padStart(2, '0')}
                    </span>
                    <span className="truncate">
                      Frame inspected · {frameResult.detectedUsers.length} road users detected
                    </span>
                  </div>
                  {frameResult.assessment && (
                    <RiskIndicator level={frameResult.assessment.riskLevel} compact />
                  )}
                </div>
                {lastSavedEvent && (
                  <div className="flex items-center justify-between gap-4 py-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-[var(--aura-text-muted)] tabular-nums shrink-0">
                        SQLite
                      </span>
                      <span className="truncate">
                        Event recorded ({lastSavedEvent.eventCode})
                      </span>
                    </div>
                    <RiskIndicator level={lastSavedEvent.riskLevel} compact />
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[var(--aura-text-muted)]">
                Inspect any paused or active video frame to log detections and trajectory risk transitions.
              </p>
            )
          ) : timelineLog.length === 0 ? (
            <p className="text-xs text-[var(--aura-text-muted)]">
              Initializing scene tracker...
            </p>
          ) : (
            <ol className="divide-y divide-[var(--aura-border)]" aria-live="polite">
              {timelineLog.map((entry, idx) => (
                <li
                  key={`${entry.timeLabel}-${entry.message}-${idx}`}
                  className="flex items-center justify-between gap-4 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-[var(--aura-text-muted)] tabular-nums shrink-0">
                      {entry.timeLabel}
                    </span>
                    <span className="truncate text-[var(--aura-text)]">
                      {entry.message}
                    </span>
                  </div>
                  <RiskIndicator level={entry.level} compact />
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Bottom Right: EVENT RECORDED + POSSIBLE INTERVENTION + MODEL STATUS */}
        <div className="lg:col-span-5 space-y-5">
          {/* EVENT RECORDED Confirmation Block */}
          <section
            aria-label="Safety event recording status"
            className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-[11px] font-semibold tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                EVENT RECORDED
              </h2>
              {savingEvent && (
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-blue-500">
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  <span>SAVING TO SQLITE</span>
                </span>
              )}
            </div>

            {lastSavedEvent ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Safety Event Persisted</span>
                    </div>
                    <div className="font-mono text-xs text-[var(--aura-text-muted)]">
                      {lastSavedEvent.eventCode} ·{' '}
                      {lastSavedEvent.primaryUserType} ×{' '}
                      {lastSavedEvent.secondaryUserType}
                    </div>
                  </div>
                  <RiskIndicator
                    level={lastSavedEvent.riskLevel}
                    score={lastSavedEvent.riskScore}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onInspectEvent(lastSavedEvent)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Open Event Details</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateInsights}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--aura-border)] hover:bg-[var(--aura-surface-elevated)] cursor-pointer"
                  >
                    View Insights
                  </button>
                </div>
              </div>
            ) : mode === 'demo' &&
              scenario.expectedClassification === 'LOW' &&
              (!peakAssessment ||
                peakAssessment.riskScore < riskConfig.thresholds.moderateMin) ? (
              <div className="space-y-2">
                <p className="text-xs text-[var(--aura-text-muted)] leading-relaxed">
                  No safety event recorded. All road users maintained LOW-risk separation across this scenario.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[var(--aura-text-muted)] leading-relaxed">
                  {mode === 'demo'
                    ? 'Elevated interactions are logged automatically once road users clear the conflict zone, or you can save the current assessment immediately.'
                    : 'Run frame inspection on an uploaded clip, then save the observed risk event to SQLite.'}
                </p>

                {saveError && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {saveError}
                  </p>
                )}

                {activeAssessment && (
                  <button
                    type="button"
                    onClick={handleManualRecord}
                    disabled={savingEvent}
                    className="w-full py-2 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {savingEvent ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {saveError
                        ? 'Retry Save Event'
                        : mode === 'demo' && peakAssessment
                          ? `Record Peak Event (${peakAssessment.riskLevel} · ${peakAssessment.riskScore})`
                          : 'Record Safety Event'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </section>

          {/* POSSIBLE INTERVENTION */}
          {activeAssessment && (
            <section
              aria-label="Possible safety intervention"
              className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-[11px] font-semibold tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                  POSSIBLE INTERVENTION
                </h2>
                <span className="font-mono text-[10.5px] text-[var(--aura-text-muted)]">
                  Decision-support suggestion
                </span>
              </div>
              <ul className="space-y-1.5 text-xs text-[var(--aura-text)] list-disc pl-4">
                {activeAssessment.interventions.slice(0, 3).map((rec, i) => (
                  <li key={i} className="leading-relaxed">
                    {rec}
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-[var(--aura-text-muted)] pt-1">
                Generated from observed risk pattern.
              </p>
            </section>
          )}

          {/* MODEL STATUS */}
          <section
            aria-label="Model pipeline readiness"
            className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-5 space-y-3"
          >
            <h2 className="font-mono text-[11px] font-semibold tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
              MODEL STATUS
            </h2>
            <dl className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="flex items-center justify-between border-b border-[var(--aura-border)] pb-1.5">
                <dt className="text-[var(--aura-text-muted)]">Detection</dt>
                <dd className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  READY
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--aura-border)] pb-1.5">
                <dt className="text-[var(--aura-text-muted)]">Tracking</dt>
                <dd className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  READY
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[var(--aura-text-muted)]">Risk Engine</dt>
                <dd className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  READY
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[var(--aura-text-muted)]">AI Explanation</dt>
                <dd
                  className={
                    aiStatusReady
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : 'text-amber-600 dark:text-amber-400 font-semibold'
                  }
                >
                  {aiStatusReady ? 'READY' : 'FALLBACK'}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
