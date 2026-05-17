import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Play, Pause, Download, Sliders, Clock, TrendingUp, Zap, Film } from 'lucide-react'
import clsx from 'clsx'
import { useStore, Clip } from '../lib/store'
import { downloadUrl } from '../lib/api'

function ScoreBadge({ score }: { score: number }) {
  const cls = score >= 75 ? 'score-high' : score >= 50 ? 'score-mid' : 'score-low'
  return (
    <span className={clsx('inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-white text-xs font-bold font-mono', cls)}>
      <TrendingUp size={10} />
      {score}
    </span>
  )
}

function ClipCard({ clip, jobId, onEdit }: { clip: Clip; jobId: string; onEdit: (clip: Clip) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)

  const togglePlay = () => {
    if (!videoRef.current) return
    if (playing) { videoRef.current.pause(); setPlaying(false) }
    else { videoRef.current.play(); setPlaying(true) }
  }

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

  return (
    <div className="card overflow-hidden group hover:border-violet-500/40 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-violet-500/10">
      {/* Video preview */}
      <div className="relative aspect-video bg-black">
        <video
          ref={videoRef}
          src={`http://localhost:8000${clip.url}`}
          className="w-full h-full object-cover"
          onEnded={() => setPlaying(false)}
          onError={() => {}}
        />
        <div
          onClick={togglePlay}
          className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          <div className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center border border-white/30">
            {playing ? <Pause size={20} className="text-white" /> : <Play size={20} className="text-white ml-0.5" />}
          </div>
        </div>

        {/* Score overlay */}
        <div className="absolute top-2 left-2">
          <ScoreBadge score={clip.score} />
        </div>

        {/* Duration overlay */}
        <div className="absolute bottom-2 right-2 bg-black/60 backdrop-blur-sm text-white text-xs font-mono px-2 py-0.5 rounded">
          {fmt(clip.duration)}
        </div>
      </div>

      {/* Info */}
      <div className="p-4">
        <h3 className="font-display font-semibold text-forge-text text-sm leading-tight mb-1">{clip.title}</h3>
        <p className="text-forge-muted text-xs leading-relaxed mb-3 line-clamp-2">{clip.hook}</p>

        <div className="flex items-center gap-3 text-forge-muted text-xs mb-3">
          <span className="flex items-center gap-1">
            <Clock size={11} />
            {fmt(clip.start)} → {fmt(clip.end)}
          </span>
          <span className="flex items-center gap-1">
            <Zap size={11} />
            {clip.duration.toFixed(0)}s
          </span>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => onEdit(clip)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-violet-600/20 text-violet-400 hover:bg-violet-600/30 border border-violet-600/30 text-xs font-semibold font-display transition-colors"
          >
            <Sliders size={13} />
            Edit
          </button>
          <a
            href={downloadUrl(jobId, clip.index)}
            download={`clip_${clip.index + 1}.mp4`}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-forge-surface text-forge-text hover:bg-forge-subtle border border-forge-border text-xs font-semibold font-display transition-colors"
          >
            <Download size={13} />
            Download
          </a>
        </div>

        {clip.srt_url && (
          <a
            href={`http://localhost:8000${clip.srt_url}`}
            download={`clip_${clip.index + 1}.srt`}
            className="mt-2 w-full flex items-center justify-center gap-1 py-1.5 rounded-lg text-forge-muted hover:text-forge-text border border-forge-border hover:bg-forge-subtle text-xs transition-colors"
          >
            Download .srt caption
          </a>
        )}
      </div>
    </div>
  )
}

export default function ClipsPage() {
  const navigate = useNavigate()
  const { currentJob, setSelectedClip } = useStore()

  const handleEdit = (clip: Clip) => {
    setSelectedClip(clip)
    navigate('/editor')
  }

  if (!currentJob || currentJob.clips.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-12">
        <div className="w-20 h-20 rounded-2xl bg-forge-subtle flex items-center justify-center mb-5">
          <Film size={32} className="text-forge-muted" />
        </div>
        <h2 className="font-display font-bold text-xl text-forge-text mb-2">No clips yet</h2>
        <p className="text-forge-muted text-sm max-w-xs">
          Upload a video or paste a YouTube URL on the home page to generate AI-powered clips.
        </p>
        <button onClick={() => navigate('/')} className="btn-primary mt-5">
          Start Clipping
        </button>
      </div>
    )
  }

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="font-display font-bold text-2xl text-forge-text">Generated Clips</h2>
          <p className="text-forge-muted text-sm mt-1">
            {currentJob.clips.length} clips from{' '}
            <span className="text-violet-400">{currentJob.filename || currentJob.url}</span>
          </p>
        </div>
        <button onClick={() => navigate('/')} className="btn-ghost">
          + New Video
        </button>
      </div>

      {/* Virality note */}
      <div className="card p-4 mb-6 flex items-center gap-3 bg-violet-600/5 border-violet-600/20">
        <Zap size={16} className="text-violet-400 flex-shrink-0" />
        <p className="text-sm text-forge-muted">
          Clips are sorted by <span className="text-violet-400 font-medium">virality score</span> — higher is better. Click <strong className="text-forge-text">Edit</strong> to open the CapCut-style editor.
        </p>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {currentJob.clips.map((clip) => (
          <ClipCard key={clip.index} clip={clip} jobId={currentJob.id} onEdit={handleEdit} />
        ))}
      </div>
    </div>
  )
}
