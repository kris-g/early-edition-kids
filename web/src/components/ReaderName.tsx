import { useState, type FormEvent } from 'react'
import { messageOf } from '../api/client'
import { api } from '../api/endpoints'
import { useApi } from '../lib/useApi'
import { Button, Card, ErrorNote, SectionTitle } from './ui'

/**
 * The child's first name (CONTRACT.md "Reader name"): the masthead's line on the Kindle and the
 * iPad, "The news, written for Sam", and the share cards' starting name. Never sent to the AI.
 */
export function ReaderName() {
  const view = useApi('reader-name', (signal) => api.readerName(signal))
  const saved = view.data?.name ?? ''
  // What's typed and not saved yet; null shows the saved name.
  const [draft, setDraft] = useState<string | null>(null)
  const value = draft ?? saved
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setDone(false)
    try {
      const updated = await api.putReaderName(value)
      view.mutate(() => updated)
      setDraft(null)
      setDone(true)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const line = `The news, written for ${value.trim() || 'you'}`
  return (
    <>
      <SectionTitle className="mt-2">Your child's name</SectionTitle>
      <Card label="Your child's name" className="flex flex-col gap-3">
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-3">
          <label htmlFor="reader-name" className="text-sm font-semibold">
            First name
          </label>
          <div className="flex gap-2">
            <input
              id="reader-name"
              type="text"
              autoComplete="off"
              maxLength={20}
              value={value}
              onChange={(e) => {
                setDraft(e.target.value)
                setDone(false)
              }}
              placeholder="Optional"
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-base text-ink placeholder:text-muted focus:border-accent focus:outline-none"
            />
            <Button type="submit" disabled={busy || !view.data || value.trim() === saved}>
              Save
            </Button>
          </div>
          <p className="m-0 text-[13px] leading-[1.45] text-muted">
            Under the masthead on the Kindle and tablet: <span className="font-semibold text-ink">{line}</span>. The share cards start with it
            too. It stays on this computer and is never sent to the AI. The Kindle shows a change with the next paper.
          </p>
          {done && (
            <p className="m-0 text-[13px] text-muted" role="status">
              Saved.
            </p>
          )}
        </form>
        {view.error && <ErrorNote onRetry={view.reload}>{view.error.message}</ErrorNote>}
        {error && <ErrorNote>{error}</ErrorNote>}
      </Card>
    </>
  )
}
