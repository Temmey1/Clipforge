import { Loader2, Download, AlertCircle, CheckCircle2 } from 'lucide-react'
import clsx from 'clsx'
import type { Job } from '../lib/store'

const STATUS_LABELS: Record<string, string> = {
  uploading: 'Uploading video...',
  uploaded: 'Upload complete',
  downloading: 'Downloading from YouTube...',
  transcribing: 'Transcribing with Whisper AI...',
  analyzing: 'Claude is finding viral moments...',
  cutting: 'Cutting & captioning clips...',
  done: 'Done!',
  error: 'Processing failed',
}

const STATUS_ICONS: Record<string, string> = {
  downloading: '📥',
  transcribing: '🎙️',
  analyzing: '🤖',
  cutting: '✂️',
  done: '✅',
  error: '❌',
}

export default function JobProgress({ job }: { job: Job }) {
  const label = STATUS_LABELS[job.status] || job.status
  const icon = STATUS_ICONS[job.status] || '⚙️'
  const isError = job.status === 'error'
  const isDone = job.status === 'done'

  return (
    <div className={clsx(
      'card p-5 border',
      isError ? 'border-red-500/30 bg-red-500/5' : isDone ? 'border-green-500/30 bg-green-500/5' : 'border-violet-500/30 bg-violet-600/5'
    )}>
      <div className="flex items-center gap-3 mb-3">
        {isError ? (
          <AlertCircle size={18} className="text-red-400" />
        ) : isDone ? (
          <CheckCircle2 size={18} className="text-green-400" />
        ) : (
          <Loader2 size={18} className="text-violet-400 animate-spin" />
        )}
        <div className="flex-1">
          <span className="text-sm font-medium font-display">
            <span className="mr-1.5">{icon}</span>
            {label}
          </span>
          {isError && job.error && (
            <p className="text-red-400 text-xs mt-0.5">{job.error}</p>
          )}
        </div>
        <span className="text-forge-muted font-mono text-xs">{job.progress}%</span>
      </div>

      <div className="h-1.5 bg-forge-border rounded-full overflow-hidden">
        <div
          className={clsx(
            'h-full rounded-full transition-all duration-700',
            isError ? 'bg-red-500' : isDone ? 'bg-green-500' : 'bg-gradient-to-r from-violet-600 to-cyan-500'
          )}
          style={{ width: `${job.progress}%` }}
        />
      </div>

      {isDone && job.clips.length > 0 && (
        <p className="text-green-400 text-xs mt-2 font-medium">
          ✂️ {job.clips.length} clips generated — head to My Clips
        </p>
      )}
    </div>
  )
}
