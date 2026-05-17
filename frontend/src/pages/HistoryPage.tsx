import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { History, Trash2, Film, Clock, ExternalLink, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import { getJobs, deleteJob } from '../lib/api'
import { useStore } from '../lib/store'

export default function HistoryPage() {
  const navigate = useNavigate()
  const { setCurrentJob } = useStore()
  const [jobs, setJobs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const { data } = await getJobs()
      setJobs(data.reverse())
    } catch {
      toast.error('Could not load jobs')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleDelete = async (id: string) => {
    try {
      await deleteJob(id)
      setJobs(j => j.filter(j => j.id !== id))
      toast.success('Deleted')
    } catch {
      toast.error('Delete failed')
    }
  }

  const handleOpen = (job: any) => {
    setCurrentJob(job)
    navigate('/clips')
  }

  const statusColor: Record<string, string> = {
    done: 'text-green-400 bg-green-500/10 border-green-500/30',
    error: 'text-red-400 bg-red-500/10 border-red-500/30',
    transcribing: 'text-yellow-400 bg-yellow-500/10 border-yellow-500/30',
    analyzing: 'text-violet-400 bg-violet-500/10 border-violet-500/30',
    cutting: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30',
    downloading: 'text-blue-400 bg-blue-500/10 border-blue-500/30',
  }

  const fmt = (s: number) => {
    if (!s) return '—'
    const m = Math.floor(s / 60), sec = Math.floor(s % 60)
    return `${m}m ${sec}s`
  }

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="font-display font-bold text-2xl text-forge-text">Job History</h2>
          <p className="text-forge-muted text-sm mt-1">{jobs.length} jobs processed this session</p>
        </div>
        <button onClick={load} className="btn-ghost flex items-center gap-1.5">
          <Loader2 size={13} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40 text-forge-muted">
          <Loader2 size={24} className="animate-spin" />
        </div>
      ) : jobs.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-60 text-center">
          <div className="w-16 h-16 rounded-2xl bg-forge-subtle flex items-center justify-center mb-4">
            <History size={24} className="text-forge-muted" />
          </div>
          <p className="text-forge-muted">No jobs yet. Jobs only persist while the backend is running.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <div key={job.id} className="card p-5 flex items-center gap-4 hover:border-forge-muted/40 transition-colors">
              <div className="w-10 h-10 rounded-xl bg-forge-subtle flex items-center justify-center flex-shrink-0">
                <Film size={18} className="text-forge-muted" />
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-forge-text font-medium text-sm truncate">
                  {job.filename || job.url || job.id}
                </p>
                <div className="flex items-center gap-3 mt-1">
                  <span className={clsx('text-xs px-2 py-0.5 rounded border font-mono font-medium', statusColor[job.status] || 'text-forge-muted bg-forge-surface border-forge-border')}>
                    {job.status}
                  </span>
                  {job.duration && (
                    <span className="text-forge-muted text-xs flex items-center gap-1">
                      <Clock size={10} /> {fmt(job.duration)}
                    </span>
                  )}
                  <span className="text-forge-muted text-xs">{job.clips?.length || 0} clips</span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {job.status === 'done' && job.clips?.length > 0 && (
                  <button
                    onClick={() => handleOpen(job)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600/20 text-violet-400 border border-violet-600/30 text-xs font-semibold hover:bg-violet-600/30 transition-colors"
                  >
                    <ExternalLink size={12} /> View Clips
                  </button>
                )}
                <button
                  onClick={() => handleDelete(job.id)}
                  className="p-2 rounded-lg hover:bg-red-500/10 text-forge-muted hover:text-red-400 border border-transparent hover:border-red-500/30 transition-colors"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
