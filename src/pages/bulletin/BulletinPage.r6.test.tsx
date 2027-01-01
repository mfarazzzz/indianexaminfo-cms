/**
 * BulletinPage.r6.test.tsx — finding R-6 (batch 22), fixed batch 23 item 7.
 *
 * `bulletin_signals` and `bulletin_editor_state` are not in the database (they are
 * still files under supabase/proposed/), so `loadBulletin` resolves with
 * `schemaPending: true` and every write throws. The board used to render anyway —
 * an empty queue with four buttons that could only fail.
 *
 * These tests pin the two branches:
 *   1. schemaPending  → a plain "not available yet" panel, the two real bulletin
 *      screens linked, and NO board and NO action affordance;
 *   2. tables present → the board renders exactly as before (the change is
 *      conditional, not a route removal).
 *
 * No Supabase call is made: the client and the service module are mocked.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'

import { BulletinPage } from './BulletinPage'
import { createTestQueryClient } from '@/__tests__/helpers'
import { EMPTY_BUNDLE, type BulletinBundle } from '@/lib/bulletin/model'

vi.mock('@/lib/supabase/client', () => ({ db: { from: vi.fn() } }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/services/bulletinService', () => ({
  loadBulletin: vi.fn(async () => EMPTY_BUNDLE),
  assignBulletinSignal: vi.fn(),
  snoozeBulletinSignal: vi.fn(),
  markDoneByHand: vi.fn(),
}))
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'e@x.in', profile: { name: 'Faraz', permissions: ['edit_any_post'] } },
    permissions: ['edit_any_post'],
    isLoading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    refreshUser: vi.fn(),
  }),
}))

import { loadBulletin } from '@/services/bulletinService'

function renderQueue() {
  const qc = createTestQueryClient()
  return render(
    <MemoryRouter initialEntries={['/bulletin']}>
      <QueryClientProvider client={qc}>
        <Routes>
          <Route path="/bulletin" element={<BulletinPage />} />
          <Route path="*" element={<span data-testid="elsewhere" />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.mocked(loadBulletin).mockClear()
})

describe('/bulletin with no storage behind it (R-6)', () => {
  it('states the queue is not available instead of rendering the board', async () => {
    vi.mocked(loadBulletin).mockResolvedValue({ ...EMPTY_BUNDLE, schemaPending: true } as BulletinBundle)

    renderQueue()
    await waitFor(() =>
      expect(screen.getByText('Bulletin work queue — not available yet')).toBeInTheDocument(),
    )

    // The reason and the approval word are on screen, not hidden in a tooltip.
    // (The table name appears both in the <code> element and in the sentence around it.)
    expect(screen.getAllByText(/bulletin_signals/).length).toBeGreaterThan(0)
    expect(screen.getByText('APPLY BULLETIN TABLES')).toBeInTheDocument()

    // The board is gone: none of its four section headings is present.
    for (const marker of ['Just arrived', 'Coming up', 'Verification queue', 'Backlog']) {
      expect(screen.queryByText(marker), marker).not.toBeInTheDocument()
    }
    // And the board's own title is not there either — this is not a rendered-but-empty queue.
    expect(screen.queryByText('Bulletin')).not.toBeInTheDocument()
  })

  it('points at the two bulletin screens that DO have storage', async () => {
    vi.mocked(loadBulletin).mockResolvedValue({ ...EMPTY_BUNDLE, schemaPending: true } as BulletinBundle)

    renderQueue()
    const radar = await waitFor(() => screen.getByRole('link', { name: 'Bulletin radar inbox' }))
    expect(radar).toHaveAttribute('href', '/bulletin/radar')
    const publisher = screen.getByRole('link', { name: 'Public bulletins' })
    expect(publisher).toHaveAttribute('href', '/bulletins')
  })

  it('renders the board unchanged once the tables exist', async () => {
    vi.mocked(loadBulletin).mockResolvedValue({ ...EMPTY_BUNDLE, schemaPending: false } as BulletinBundle)

    renderQueue()
    await waitFor(() => expect(screen.getByText('Bulletin')).toBeInTheDocument())
    expect(screen.getByText('Just arrived')).toBeInTheDocument()
    expect(screen.queryByText(/not available yet/)).not.toBeInTheDocument()
  })
})
