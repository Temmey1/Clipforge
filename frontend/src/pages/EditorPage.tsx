import { useRef, useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  Play, Pause, SkipBack, Volume2, VolumeX, Scissors,
  RotateCcw, RotateCw, Download, Loader2, ChevronDown, ChevronUp,
  SunMedium, Contrast, Droplets, Circle, Maximize2, Gauge,
  FlipHorizontal, ZoomIn, Film, Captions, ArrowLeft, Check
} from 'lucide-react'
import clsx from 'clsx'
import { useStore } from '../lib/store'
import { applyEdits, getEditStatus, getPresets } from '../lib/api'

// ─── Types ────────────────────────────────────────────────────────────────────
interface Preset { id: string; name: string; icon: string; edits: Record<string, any> }

const ASPECT_RATIOS = [
  { value: null, label: 'Original', icon: '▬' },
  { value: '9:16', label: '9:16', icon: '▯', desc: 'TikTok / Reels' },
  { value: '16:9', label: '16:9', icon: '▬', desc: 'YouTube' },
  { value: '1:1', label: '1:1', icon: '■', desc: 'Instagram' },
  { value: '4:5', label: '4:5', icon: '▮', desc: 'IG Portrait' },
]

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 3.0, 4.0]

// ─── Sub-components ───────────────────────────────────────────────────────────
function SectionHeader({ label, icon: Icon, open, onToggle }: any) {
  return (
    <button
      onClick={onToggle}
      className="w-full flex items-center justify-between py-3 text-left group"
    >
      <div className="flex items-center gap-2">
        <Icon size={14} className="text-violet-400" />
        <span className="text-forge-text font-display font-semibold text-xs uppercase tracking-wider">{label}</span>
      </div>
      {open ? <ChevronUp size={14} className="text-forge-muted" /> : <ChevronDown size={14} className="text-forge-muted" />}
    </button>
  )
}

function Slider({ label, value, min, max, step = 0.01, unit = '', onChange, color = 'violet' }: any) {
  return (
    <div>
      <div className="flex justify-between mb-1.5">
        <span className="text-forge-muted text-xs">{label}</span>
        <span className={clsx('font-mono text-xs', color === 'cyan' ? 'text-cyan-400' : 'text-violet-400')}>
          {typeof value === 'number' ? value.toFixed(step < 0.1 ? 2 : 1) : value}{unit}
        </span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="range-input"
      />
    </div>
  )
}

// ─── Main Editor ──────────────────────────────────────────────────────────────
export default function EditorPage() {
  const navigate = useNavigate()
  const { selectedClip, currentJob, editorState, updateEditor, resetEditor, undoEditor, redoEditor, historyIndex, editorHistory, applyPreset } = useStore()

  const videoRef = useRef<HTMLVideoElement>(null)
  const timelineRef = useRef<HTMLDivElement>(null)

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [presets, setPresets] = useState<Preset[]>([])
  const [exporting, setExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(0)
  const [exportUrl, setExportUrl] = useState<string | null>(null)

  // Panel open states
  const [openPanels, setOpenPanels] = useState({
    trim: true, speed: true, color: true, filters: true,
    aspect: true, captions: true, audio: true,
  })
  const togglePanel = (key: keyof typeof openPanels) =>
    setOpenPanels(p => ({ ...p, [key]: !p[key] }))

  // Load presets on mount
  useEffect(() => {
    getPresets().then(r => setPresets(r.data.presets)).catch(() => {})
  }, [])

  // Video event handlers
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const onTime = () => setCurrentTime(v.currentTime)
    const onMeta = () => setDuration(v.duration)
    const onEnd = () => setPlaying(false)
    v.addEventListener('timeupdate', onTime)
    v.addEventListener('loadedmetadata', onMeta)
    v.addEventListener('ended', onEnd)
    return () => { v.removeEventListener('timeupdate', onTime); v.removeEventListener('loadedmetadata', onMeta); v.removeEventListener('ended', onEnd) }
  }, [selectedClip])

  // Sync volume/mute to video
  useEffect(() => {
    if (!videoRef.current) return
    videoRef.current.volume = editorState.mute ? 0 : editorState.volume
    videoRef.current.muted = editorState.mute
    videoRef.current.playbackRate = editorState.speed
  }, [editorState.volume, editorState.mute, editorState.speed])

  const togglePlay = () => {
    if (!videoRef.current) return
    if (playing) { videoRef.current.pause(); setPlaying(false) }
    else { videoRef.current.play(); setPlaying(true) }
  }

  const seek = (time: number) => {
    if (!videoRef.current) return
    videoRef.current.currentTime = Math.max(0, Math.min(duration, time))
  }

  const seekFromTimeline = (e: React.MouseEvent) => {
    if (!timelineRef.current || !duration) return
    const rect = timelineRef.current.getBoundingClientRect()
    const ratio = (e.clientX - rect.left) / rect.width
    seek(ratio * duration)
  }

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

  // CSS filter preview (real-time approximation)
  const cssFilter = [
    `brightness(${1 + editorState.brightness})`,
    `contrast(${editorState.contrast})`,
    `saturate(${editorState.saturation})`,
    editorState.flipHorizontal ? '' : '',
  ].join(' ')

  const handleExport = async () => {
    if (!selectedClip || !currentJob) return
    setExporting(true)
    setExportProgress(10)
    setExportUrl(null)

    const edits = {
      trim_start: editorState.trimStart,
      trim_end: editorState.trimEnd,
      speed: editorState.speed,
      brightness: editorState.brightness,
      contrast: editorState.contrast,
      saturation: editorState.saturation,
      vignette: editorState.vignette,
      mute: editorState.mute,
      volume: editorState.volume,
      aspect_ratio: editorState.aspectRatio,
      flip_horizontal: editorState.flipHorizontal,
      crop_zoom: editorState.cropZoom,
      burn_captions: editorState.burnCaptions,
    }

    try {
      const { data } = await applyEdits(currentJob.id, selectedClip.index, edits)
      const editId = data.edit_id

      // Poll for completion
      const poll = setInterval(async () => {
        const { data: status } = await getEditStatus(editId)
        setExportProgress(status.progress || 50)
        if (status.status === 'done') {
          clearInterval(poll)
          setExportProgress(100)
          setExportUrl(`http://localhost:8000${status.output_url}`)
          setExporting(false)
          toast.success('Export ready!')
        }
        if (status.status === 'error') {
          clearInterval(poll)
          setExporting(false)
          toast.error(status.error || 'Export failed')
        }
      }, 1000)
    } catch (err: any) {
      setExporting(false)
      toast.error(err.response?.data?.detail || 'Export failed')
    }
  }

  if (!selectedClip) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-12">
        <div className="w-20 h-20 rounded-2xl bg-forge-subtle flex items-center justify-center mb-5">
          <Film size={32} className="text-forge-muted" />
        </div>
        <h2 className="font-display font-bold text-xl text-forge-text mb-2">No clip selected</h2>
        <p className="text-forge-muted text-sm max-w-xs mb-5">Go to My Clips and click Edit on a clip to open it here.</p>
        <button onClick={() => navigate('/clips')} className="btn-primary">My Clips</button>
      </div>
    )
  }

  const videoUrl = `http://localhost:8000${selectedClip.url}`
  const trimStart = editorState.trimStart
  const trimEnd = editorState.trimEnd ?? duration
  const trimmedDuration = trimEnd - trimStart

  return (
    <div className="flex h-screen overflow-hidden">

      {/* ── Left: Preview + Timeline ── */}
      <div className="flex-1 flex flex-col min-w-0 border-r border-forge-border">

        {/* Topbar */}
        <div className="flex items-center gap-3 px-5 py-3 border-b border-forge-border bg-forge-surface flex-shrink-0">
          <button onClick={() => navigate('/clips')} className="flex items-center gap-1.5 text-forge-muted hover:text-forge-text text-sm transition-colors">
            <ArrowLeft size={15} /> Clips
          </button>
          <div className="h-4 w-px bg-forge-border" />
          <h2 className="font-display font-semibold text-sm text-forge-text flex-1 truncate">{selectedClip.title}</h2>

          {/* Undo/Redo */}
          <button
            onClick={undoEditor}
            disabled={historyIndex <= 0}
            className="p-1.5 rounded-lg hover:bg-forge-subtle text-forge-muted hover:text-forge-text disabled:opacity-30 transition-colors"
            title="Undo"
          >
            <RotateCcw size={14} />
          </button>
          <button
            onClick={redoEditor}
            disabled={historyIndex >= editorHistory.length - 1}
            className="p-1.5 rounded-lg hover:bg-forge-subtle text-forge-muted hover:text-forge-text disabled:opacity-30 transition-colors"
            title="Redo"
          >
            <RotateCw size={14} />
          </button>
          <button onClick={resetEditor} className="btn-ghost text-xs px-3 py-1.5">Reset</button>

          {/* Export */}
          <button
            onClick={handleExport}
            disabled={exporting}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-display font-semibold transition-colors disabled:opacity-50"
          >
            {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            {exporting ? `${exportProgress}%` : 'Export'}
          </button>

          {exportUrl && (
            <a
              href={exportUrl}
              download="edited_clip.mp4"
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-white text-xs font-display font-semibold transition-colors"
            >
              <Check size={13} /> Save
            </a>
          )}
        </div>

        {/* Video preview */}
        <div className="flex-1 flex items-center justify-center bg-black relative overflow-hidden">
          <div
            className={clsx(
              'relative',
              editorState.aspectRatio === '9:16' ? 'h-full' : 'w-full max-w-3xl'
            )}
            style={{ aspectRatio: editorState.aspectRatio?.replace(':', '/') || undefined }}
          >
            <video
              ref={videoRef}
              src={videoUrl}
              className="w-full h-full object-contain"
              style={{
                filter: cssFilter,
                transform: `${editorState.flipHorizontal ? 'scaleX(-1)' : ''} scale(${editorState.cropZoom})`.trim(),
              }}
            />
            {/* Vignette overlay */}
            {editorState.vignette && (
              <div
                className="absolute inset-0 pointer-events-none"
                style={{ background: 'radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.7) 100%)' }}
              />
            )}
          </div>
        </div>

        {/* Timeline */}
        <div className="flex-shrink-0 px-5 py-4 bg-forge-surface border-t border-forge-border space-y-3">
          {/* Playback controls */}
          <div className="flex items-center gap-3">
            <button onClick={() => seek(trimStart)} className="p-1.5 rounded-lg hover:bg-forge-subtle text-forge-muted hover:text-forge-text transition-colors">
              <SkipBack size={15} />
            </button>
            <button onClick={togglePlay} className="w-9 h-9 rounded-xl bg-violet-600 hover:bg-violet-500 flex items-center justify-center text-white transition-colors shadow-lg">
              {playing ? <Pause size={16} /> : <Play size={16} className="ml-0.5" />}
            </button>
            <span className="font-mono text-xs text-forge-muted tabular-nums">
              {fmt(currentTime)} / {fmt(duration)}
            </span>
            <div className="flex-1" />
            <button
              onClick={() => updateEditor({ mute: !editorState.mute })}
              className="p-1.5 rounded-lg hover:bg-forge-subtle text-forge-muted hover:text-forge-text transition-colors"
            >
              {editorState.mute ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
            <input
              type="range" min={0} max={1} step={0.05} value={editorState.mute ? 0 : editorState.volume}
              onChange={(e) => updateEditor({ volume: parseFloat(e.target.value), mute: false })}
              className="range-input w-20"
            />
          </div>

          {/* Seekbar */}
          <div
            ref={timelineRef}
            onClick={seekFromTimeline}
            className="timeline-track cursor-pointer"
          >
            {/* Waveform bars (decorative) */}
            <div className="absolute inset-0 flex items-center gap-px px-2 overflow-hidden opacity-30">
              {Array.from({ length: 120 }).map((_, i) => (
                <div
                  key={i}
                  className="wave-bar flex-shrink-0"
                  style={{
                    height: `${20 + Math.sin(i * 0.4) * 15 + Math.random() * 20}px`,
                    animationDelay: `${(i * 0.05) % 1.2}s`,
                    animationPlayState: playing ? 'running' : 'paused',
                  }}
                />
              ))}
            </div>

            {/* Trim region */}
            {duration > 0 && (
              <div
                className="absolute top-0 bottom-0 bg-violet-600/20 border-x-2 border-violet-500"
                style={{
                  left: `${(trimStart / duration) * 100}%`,
                  right: `${100 - (trimEnd / duration) * 100}%`,
                }}
              />
            )}

            {/* Playhead */}
            {duration > 0 && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-white shadow-lg shadow-white/30 z-20"
                style={{ left: `${(currentTime / duration) * 100}%` }}
              >
                <div className="w-3 h-3 bg-white rounded-full -translate-x-1.5 -translate-y-0" />
              </div>
            )}
          </div>

          {/* Trim sliders */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-forge-muted">Trim Start</span>
                <span className="text-violet-400 font-mono">{fmt(trimStart)}</span>
              </div>
              <input
                type="range" min={0} max={duration} step={0.1}
                value={trimStart}
                onChange={(e) => {
                  const v = parseFloat(e.target.value)
                  if (v < trimEnd - 3) { updateEditor({ trimStart: v }); seek(v) }
                }}
                className="range-input"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-forge-muted">Trim End</span>
                <span className="text-violet-400 font-mono">{fmt(trimEnd)}</span>
              </div>
              <input
                type="range" min={0} max={duration} step={0.1}
                value={trimEnd || duration}
                onChange={(e) => {
                  const v = parseFloat(e.target.value)
                  if (v > trimStart + 3) { updateEditor({ trimEnd: v }); seek(v) }
                }}
                className="range-input"
              />
            </div>
          </div>
          <p className="text-forge-muted/60 text-xs text-center">
            Trimmed duration: <span className="text-forge-muted font-mono">{fmt(trimmedDuration)}</span>
          </p>
        </div>
      </div>

      {/* ── Right: Edit Panels ── */}
      <div className="w-72 flex-shrink-0 overflow-y-auto bg-forge-surface">
        <div className="p-4 space-y-0">

          {/* PRESETS */}
          <div className="mb-4">
            <p className="text-forge-muted text-xs uppercase tracking-wider font-display font-semibold mb-3">Filter Presets</p>
            <div className="grid grid-cols-4 gap-2">
              {presets.map(p => (
                <button
                  key={p.id}
                  onClick={() => applyPreset(p.edits, p.id)}
                  className={clsx(
                    'flex flex-col items-center gap-1 p-2 rounded-xl text-xs transition-all border',
                    editorState.preset === p.id
                      ? 'border-violet-500 bg-violet-600/20 text-violet-300'
                      : 'border-forge-border bg-forge-card text-forge-muted hover:border-forge-muted hover:text-forge-text'
                  )}
                >
                  <span className="text-lg leading-none">{p.icon}</span>
                  <span className="font-medium font-display">{p.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="h-px bg-forge-border mb-1" />

          {/* ASPECT RATIO */}
          <div className="border-b border-forge-border pb-3">
            <SectionHeader label="Aspect Ratio" icon={Maximize2} open={openPanels.aspect} onToggle={() => togglePanel('aspect')} />
            {openPanels.aspect && (
              <div className="flex gap-2 flex-wrap mt-1">
                {ASPECT_RATIOS.map(ar => (
                  <button
                    key={ar.label}
                    onClick={() => updateEditor({ aspectRatio: ar.value })}
                    className={clsx(
                      'flex flex-col items-center px-3 py-2 rounded-lg text-xs border transition-all',
                      editorState.aspectRatio === ar.value
                        ? 'border-cyan-500 bg-cyan-600/20 text-cyan-300'
                        : 'border-forge-border bg-forge-card text-forge-muted hover:border-forge-muted'
                    )}
                  >
                    <span className="text-base leading-none mb-1">{ar.icon}</span>
                    <span className="font-mono font-bold">{ar.label}</span>
                    {ar.desc && <span className="opacity-60 text-[10px]">{ar.desc}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* SPEED */}
          <div className="border-b border-forge-border pb-3">
            <SectionHeader label="Speed" icon={Gauge} open={openPanels.speed} onToggle={() => togglePanel('speed')} />
            {openPanels.speed && (
              <div className="flex gap-1.5 flex-wrap mt-1">
                {SPEED_OPTIONS.map(s => (
                  <button
                    key={s}
                    onClick={() => updateEditor({ speed: s })}
                    className={clsx(
                      'px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition-all',
                      editorState.speed === s
                        ? 'border-orange-500 bg-orange-600/20 text-orange-300'
                        : 'border-forge-border bg-forge-card text-forge-muted hover:border-forge-muted'
                    )}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* COLOR GRADING */}
          <div className="border-b border-forge-border pb-3">
            <SectionHeader label="Color & Tone" icon={SunMedium} open={openPanels.color} onToggle={() => togglePanel('color')} />
            {openPanels.color && (
              <div className="space-y-3 mt-1">
                <Slider label="Brightness" value={editorState.brightness} min={-1} max={1} step={0.01}
                  onChange={(v: number) => updateEditor({ brightness: v })} />
                <Slider label="Contrast" value={editorState.contrast} min={0.5} max={2} step={0.01} color="cyan"
                  onChange={(v: number) => updateEditor({ contrast: v })} />
                <Slider label="Saturation" value={editorState.saturation} min={0} max={3} step={0.01}
                  onChange={(v: number) => updateEditor({ saturation: v })} />
              </div>
            )}
          </div>

          {/* EFFECTS */}
          <div className="border-b border-forge-border pb-3">
            <SectionHeader label="Effects & Transform" icon={Circle} open={openPanels.filters} onToggle={() => togglePanel('filters')} />
            {openPanels.filters && (
              <div className="space-y-3 mt-1">
                <Slider label="Zoom / Crop" value={editorState.cropZoom} min={1} max={3} step={0.05} color="cyan"
                  onChange={(v: number) => updateEditor({ cropZoom: v })} />

                <div className="flex gap-2">
                  <button
                    onClick={() => updateEditor({ vignette: !editorState.vignette })}
                    className={clsx(
                      'flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs border transition-all',
                      editorState.vignette
                        ? 'border-violet-500 bg-violet-600/20 text-violet-300'
                        : 'border-forge-border text-forge-muted hover:border-forge-muted'
                    )}
                  >
                    <Circle size={13} />
                    Vignette {editorState.vignette ? 'ON' : 'OFF'}
                  </button>
                  <button
                    onClick={() => updateEditor({ flipHorizontal: !editorState.flipHorizontal })}
                    className={clsx(
                      'flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs border transition-all',
                      editorState.flipHorizontal
                        ? 'border-cyan-500 bg-cyan-600/20 text-cyan-300'
                        : 'border-forge-border text-forge-muted hover:border-forge-muted'
                    )}
                  >
                    <FlipHorizontal size={13} />
                    Flip {editorState.flipHorizontal ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* AUDIO */}
          <div className="border-b border-forge-border pb-3">
            <SectionHeader label="Audio" icon={Volume2} open={openPanels.audio} onToggle={() => togglePanel('audio')} />
            {openPanels.audio && (
              <div className="space-y-3 mt-1">
                <Slider label="Volume" value={editorState.volume} min={0} max={2} step={0.05} color="cyan"
                  onChange={(v: number) => updateEditor({ volume: v, mute: v === 0 })} />
                <button
                  onClick={() => updateEditor({ mute: !editorState.mute })}
                  className={clsx(
                    'w-full flex items-center justify-center gap-2 py-2 rounded-lg text-xs border transition-all',
                    editorState.mute
                      ? 'border-red-500 bg-red-500/10 text-red-400'
                      : 'border-forge-border text-forge-muted hover:border-forge-muted'
                  )}
                >
                  {editorState.mute ? <VolumeX size={13} /> : <Volume2 size={13} />}
                  {editorState.mute ? 'Muted' : 'Mute audio'}
                </button>
              </div>
            )}
          </div>

          {/* CAPTIONS */}
          <div className="pb-3">
            <SectionHeader label="Captions" icon={Captions} open={openPanels.captions} onToggle={() => togglePanel('captions')} />
            {openPanels.captions && (
              <div className="space-y-2 mt-1">
                <button
                  onClick={() => updateEditor({ burnCaptions: !editorState.burnCaptions })}
                  className={clsx(
                    'w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs border transition-all',
                    editorState.burnCaptions
                      ? 'border-green-500 bg-green-500/10 text-green-400'
                      : 'border-forge-border text-forge-muted hover:border-forge-muted'
                  )}
                >
                  <span className="flex items-center gap-2"><Captions size={13} /> Burn captions on export</span>
                  <span className={clsx('w-8 h-4 rounded-full transition-colors relative', editorState.burnCaptions ? 'bg-green-500' : 'bg-forge-border')}>
                    <span className={clsx('absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all shadow-sm', editorState.burnCaptions ? 'left-4' : 'left-0.5')} />
                  </span>
                </button>
                {!selectedClip.srt_path && (
                  <p className="text-forge-muted/60 text-xs">No .srt file found for this clip.</p>
                )}
              </div>
            )}
          </div>

          {/* Summary */}
          <div className="mt-4 p-3 bg-forge-card rounded-xl border border-forge-border">
            <p className="text-forge-muted text-xs font-display font-semibold mb-2 uppercase tracking-wider">Edit Summary</p>
            <div className="space-y-1 text-xs text-forge-muted font-mono">
              {editorState.trimStart > 0 && <p>✂ Trim: {fmt(trimStart)} → {fmt(trimEnd)}</p>}
              {editorState.speed !== 1 && <p>⚡ Speed: {editorState.speed}x</p>}
              {editorState.brightness !== 0 && <p>☀ Brightness: {editorState.brightness > 0 ? '+' : ''}{editorState.brightness.toFixed(2)}</p>}
              {editorState.saturation !== 1 && <p>🎨 Saturation: {editorState.saturation.toFixed(2)}</p>}
              {editorState.aspectRatio && <p>📐 Ratio: {editorState.aspectRatio}</p>}
              {editorState.vignette && <p>🔲 Vignette: ON</p>}
              {editorState.mute && <p>🔇 Muted</p>}
              {editorState.flipHorizontal && <p>↔ Flipped</p>}
              {editorState.preset && <p>🎨 Preset: {editorState.preset}</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
