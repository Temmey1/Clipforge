import { useState, useCallback, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useDropzone } from 'react-dropzone'
import toast from 'react-hot-toast'
import {
  Upload, Link2, Scissors, Zap, ChevronDown, ChevronUp,
  Settings2, Loader2, Youtube, FileVideo, X, RefreshCw
} from 'lucide-react'
import clsx from 'clsx'
import { uploadVideo, processJob, startYoutubeJob, getJobs } from '../lib/api'
import { useStore } from '../lib/store'
import JobProgress from '../components/JobProgress'

type Mode = 'upload' | 'youtube'

const CAPTION_STYLES = [
  { value: 'both', label: 'Both (burned + .srt)' },
  { value: 'burned', label: 'Burned-in (like OpusClip)' },
  { value: 'soft', label: 'Soft (.srt export only)' },
  { value: 'none', label: 'No captions' },
]

const WHISPER_MODELS = [
  { value: 'tiny', label: 'Tiny — Fastest (~1 min for 15 min video)' },
  { value: 'base', label: 'Base — Balanced (~5 min for 15 min video)' },
  { value: 'small', label: 'Small — Best accuracy (~10 min for 15 min video)' },
]

export default function HomePage() {
  const navigate = useNavigate()
  const { currentJob, setCurrentJob, updateJob } = useStore()
  const [mode, setMode] = useState<Mode>('upload')
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [uploadedFile, setUploadedFile] = useState<File | null>(null)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [showSettings, setShowSettings] = useState(false)
  const [isStarting, setIsStarting] = useState(false)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const [settings, setSettings] = useState({
    numClips: 5,
    minDuration: 30,
    maxDuration: 90,
    captionStyle: 'both',
    whisperModel: 'tiny', // default tiny for faster results
  })

  // On mount, recover any in-progress job from the server
  useEffect(() => {
    recoverActiveJob()
  }, [])

  const recoverActiveJob = async () => {
    try {
      const { data } = await getJobs()
      // Find most recent non-error job
      const active = data.find((j: any) =>
        !['done', 'error'].includes(j.status)
      ) || data.find((j: any) => j.status === 'done' && j.clips?.length > 0)
      if (active) {
        setCurrentJob(active)
        if (!['done', 'error'].includes(active.status)) {
          startPolling(active.id)
        }
      }
    } catch {
      // backend not up yet, ignore
    }
  }

  const onDrop = useCallback((accepted: File[]) => {
    if (accepted[0]) setUploadedFile(accepted[0])
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'video/*': ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.m4v'] },
    maxFiles: 1,
  })

  const startPolling = (jobId: string) => {
    if (pollRef.current) clearInterval(pollRef.current)
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/job/${jobId}`)
        if (!res.ok) return
        const job = await res.json()
        setCurrentJob(job)
        if (job.status === 'done') {
          clearInterval(pollRef.current!)
          if (job.clips?.length > 0) {
            toast.success(`✂️ ${job.clips.length} clips ready!`)
            navigate('/clips')
          } else {
            toast.error('Done but no clips were generated — check backend logs')
          }
        }
        if (job.status === 'error') {
          clearInterval(pollRef.current!)
          toast.error(`Failed: ${job.error || 'Unknown error'}`)
        }
      } catch {
        // ignore blips
      }
    }, 2000)
  }

  const handleStart = async () => {
    if (mode === 'upload' && !uploadedFile) return toast.error('Drop a video file first')
    if (mode === 'youtube' && !youtubeUrl.trim()) return toast.error('Enter a YouTube URL')

    setIsStarting(true)
    try {
      let jobId: string

      if (mode === 'upload') {
        const { data: uploadData } = await uploadVideo(uploadedFile!, setUploadProgress)
        jobId = uploadData.job_id
        setCurrentJob({
          id: jobId, status: 'uploaded', source: 'upload',
          progress: 0, clips: [], filename: uploadedFile!.name,
          duration: uploadData.duration
        } as any)
        await processJob(jobId, {
          num_clips: settings.numClips,
          min_duration: settings.minDuration,
          max_duration: settings.maxDuration,
          caption_style: settings.captionStyle,
          whisper_model: settings.whisperModel,
        })
      } else {
        // Server creates the job and returns the ID
        const { data } = await startYoutubeJob(youtubeUrl, {
          num_clips: settings.numClips,
          min_duration: settings.minDuration,
          max_duration: settings.maxDuration,
          caption_style: settings.captionStyle,
          whisper_model: settings.whisperModel,
        })
        jobId = data.job_id
        setCurrentJob({
          id: jobId, status: 'downloading', source: 'youtube',
          progress: 5, clips: [], url: youtubeUrl
        } as any)
      }

      // Save jobId to localStorage so page refresh doesn't lose it
      localStorage.setItem('clipforge_active_job', jobId)
      startPolling(jobId)
      toast.success('Processing started!')
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to start processing')
    } finally {
      setIsStarting(false)
    }
  }

  const isProcessing = currentJob && !['done', 'error', 'uploaded'].includes(currentJob.status)

  return (
    <div className="min-h-screen p-8 max-w-3xl mx-auto">
      {/* Header */}
      <div className="mb-10 animate-slide-up">
        <div className="flex items-center gap-2 mb-2">
          <Zap size={14} className="text-violet-400" />
          <span className="text-violet-400 text-xs font-mono font-medium uppercase tracking-widest">ClipForge AI</span>
        </div>
        <h1 className="font-display text-4xl font-bold text-forge-text leading-tight">
          Turn any video into<br />
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-400 to-cyan-400">viral clips</span>
        </h1>
        <p className="text-forge-muted mt-3 text-base">
          Upload a file or paste a YouTube URL. Llama 3.2 finds the best moments, Whisper transcribes, FFmpeg cuts.
        </p>
      </div>

      {/* Active job progress */}
      {currentJob && (
        <div className="mb-6 animate-fade-in">
          <JobProgress job={currentJob as any} />
          {currentJob.status === 'done' && currentJob.clips?.length > 0 && (
            <button
              onClick={() => navigate('/clips')}
              className="mt-3 w-full py-2.5 rounded-xl bg-green-600/20 text-green-400 border border-green-600/30 text-sm font-semibold font-display hover:bg-green-600/30 transition-colors"
            >
              View {currentJob.clips.length} Clips →
            </button>
          )}
        </div>
      )}

      {/* Recover jobs button */}
      <button
        onClick={recoverActiveJob}
        className="flex items-center gap-1.5 text-forge-muted hover:text-forge-text text-xs mb-5 transition-colors"
      >
        <RefreshCw size={11} />
        Recover jobs from server
      </button>

      {/* Mode toggle */}
      <div className="flex gap-2 mb-6 p-1 bg-forge-surface rounded-xl border border-forge-border w-fit">
        {(['upload', 'youtube'] as Mode[]).map((m) => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className={clsx(
              'flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-display font-semibold transition-all duration-200',
              mode === m ? 'bg-violet-600 text-white shadow-lg' : 'text-forge-muted hover:text-forge-text'
            )}
          >
            {m === 'upload' ? <FileVideo size={15} /> : <Youtube size={15} />}
            {m === 'upload' ? 'Upload File' : 'YouTube URL'}
          </button>
        ))}
      </div>

      {/* Input area */}
      <div className="card p-6 mb-4 animate-slide-up">
        {mode === 'upload' ? (
          <div
            {...getRootProps()}
            className={clsx(
              'border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-all duration-200',
              isDragActive ? 'border-violet-500 bg-violet-600/10'
                : uploadedFile ? 'border-green-500/50 bg-green-500/5'
                : 'border-forge-border hover:border-violet-500/50 hover:bg-forge-subtle'
            )}
          >
            <input {...getInputProps()} />
            {uploadedFile ? (
              <div className="flex items-center justify-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-green-500/20 flex items-center justify-center">
                  <FileVideo size={22} className="text-green-400" />
                </div>
                <div className="text-left">
                  <p className="text-forge-text font-medium">{uploadedFile.name}</p>
                  <p className="text-forge-muted text-sm">{(uploadedFile.size / 1024 / 1024).toFixed(1)} MB</p>
                </div>
                <button onClick={(e) => { e.stopPropagation(); setUploadedFile(null) }}
                  className="ml-auto p-1 rounded-lg hover:bg-forge-subtle text-forge-muted">
                  <X size={16} />
                </button>
              </div>
            ) : (
              <>
                <div className="w-14 h-14 rounded-2xl bg-violet-600/20 flex items-center justify-center mx-auto mb-4">
                  <Upload size={24} className="text-violet-400" />
                </div>
                <p className="text-forge-text font-medium mb-1">
                  {isDragActive ? 'Drop it here' : 'Drag & drop your video'}
                </p>
                <p className="text-forge-muted text-sm">or click to browse · MP4, MOV, MKV, AVI, WebM</p>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <label className="text-forge-text text-sm font-medium font-display">YouTube Video URL</label>
            <div className="flex items-center gap-3 bg-forge-surface border border-forge-border rounded-xl px-4 py-3 focus-within:border-violet-500 transition-colors">
              <Link2 size={16} className="text-forge-muted flex-shrink-0" />
              <input
                type="url" value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=..."
                className="flex-1 bg-transparent text-forge-text outline-none text-sm placeholder:text-forge-muted/50"
              />
              {youtubeUrl && <button onClick={() => setYoutubeUrl('')}><X size={14} className="text-forge-muted" /></button>}
            </div>
            <p className="text-forge-muted text-xs">Powered by yt-dlp · personal use only</p>
          </div>
        )}
      </div>

      {/* Settings */}
      <div className="card mb-6">
        <button
          onClick={() => setShowSettings(!showSettings)}
          className="w-full flex items-center justify-between px-5 py-4 text-forge-text hover:bg-forge-subtle rounded-2xl transition-colors"
        >
          <div className="flex items-center gap-2">
            <Settings2 size={16} className="text-violet-400" />
            <span className="font-display font-semibold text-sm">Processing Settings</span>
          </div>
          {showSettings ? <ChevronUp size={16} className="text-forge-muted" /> : <ChevronDown size={16} className="text-forge-muted" />}
        </button>

        {showSettings && (
          <div className="px-5 pb-5 space-y-5 border-t border-forge-border pt-4">
            <div>
              <div className="flex justify-between mb-2">
                <label className="text-forge-text text-sm font-medium">Number of clips</label>
                <span className="text-violet-400 font-mono text-sm">{settings.numClips}</span>
              </div>
              <input type="range" min={1} max={15} value={settings.numClips}
                onChange={(e) => setSettings(s => ({ ...s, numClips: +e.target.value }))}
                className="range-input" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between mb-2">
                  <label className="text-forge-text text-sm font-medium">Min duration</label>
                  <span className="text-cyan-400 font-mono text-sm">{settings.minDuration}s</span>
                </div>
                <input type="range" min={10} max={120} value={settings.minDuration}
                  onChange={(e) => setSettings(s => ({ ...s, minDuration: +e.target.value }))}
                  className="range-input" />
              </div>
              <div>
                <div className="flex justify-between mb-2">
                  <label className="text-forge-text text-sm font-medium">Max duration</label>
                  <span className="text-cyan-400 font-mono text-sm">{settings.maxDuration}s</span>
                </div>
                <input type="range" min={30} max={300} value={settings.maxDuration}
                  onChange={(e) => setSettings(s => ({ ...s, maxDuration: +e.target.value }))}
                  className="range-input" />
              </div>
            </div>

            <div>
              <label className="text-forge-text text-sm font-medium block mb-2">Caption style</label>
              <div className="grid grid-cols-2 gap-2">
                {CAPTION_STYLES.map((cs) => (
                  <button key={cs.value} onClick={() => setSettings(s => ({ ...s, captionStyle: cs.value }))}
                    className={clsx('px-3 py-2 rounded-lg text-xs font-medium text-left transition-all',
                      settings.captionStyle === cs.value
                        ? 'bg-violet-600/30 text-violet-300 border border-violet-600/50'
                        : 'bg-forge-surface text-forge-muted border border-forge-border hover:border-forge-muted')}>
                    {cs.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-forge-text text-sm font-medium block mb-2">
                Whisper model <span className="text-forge-muted font-normal">(larger = more accurate but slower)</span>
              </label>
              <div className="space-y-2">
                {WHISPER_MODELS.map((wm) => (
                  <button key={wm.value} onClick={() => setSettings(s => ({ ...s, whisperModel: wm.value }))}
                    className={clsx('w-full px-4 py-2.5 rounded-lg text-sm text-left transition-all flex justify-between items-center',
                      settings.whisperModel === wm.value
                        ? 'bg-cyan-600/20 text-cyan-300 border border-cyan-600/40'
                        : 'bg-forge-surface text-forge-muted border border-forge-border hover:border-forge-muted')}>
                    <span className="font-mono font-bold">{wm.value}</span>
                    <span className="text-xs opacity-70">{wm.label.split('—')[1]?.trim()}</span>
                  </button>
                ))}
              </div>
              <p className="text-forge-muted/60 text-xs mt-2">
                💡 For a 15-min video, <strong className="text-forge-muted">tiny</strong> is recommended for first run
              </p>
            </div>
          </div>
        )}
      </div>

      {/* CTA */}
      <button
        onClick={handleStart}
        disabled={isStarting || !!isProcessing}
        className={clsx(
          'w-full py-4 rounded-xl font-display font-bold text-base flex items-center justify-center gap-3 transition-all duration-200',
          isStarting || isProcessing
            ? 'bg-forge-subtle text-forge-muted cursor-not-allowed'
            : 'bg-gradient-to-r from-violet-600 to-violet-500 hover:from-violet-500 hover:to-violet-400 text-white shadow-lg hover:shadow-violet-500/25 hover:-translate-y-0.5'
        )}
      >
        {isStarting ? <><Loader2 size={18} className="animate-spin" /> Starting...</>
          : isProcessing ? <><Loader2 size={18} className="animate-spin" /> Processing — check progress above</>
          : <><Scissors size={18} /> Generate Clips</>}
      </button>

      {uploadProgress > 0 && uploadProgress < 100 && (
        <div className="mt-3">
          <div className="flex justify-between text-xs text-forge-muted mb-1">
            <span>Uploading...</span><span>{uploadProgress}%</span>
          </div>
          <div className="h-1.5 bg-forge-border rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-violet-600 to-cyan-500 transition-all duration-300 rounded-full"
              style={{ width: `${uploadProgress}%` }} />
          </div>
        </div>
      )}
    </div>
  )
}
