import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProfilesContext } from '../lib/profile'
import { jsonResponse } from '../test/fixtures'
import { Devices } from './Devices'

afterEach(() => vi.unstubAllGlobals())

describe('Devices', () => {
  it('has the Kindle and the tablet setup, with the addresses for the child shown now, and not the server', () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async () => jsonResponse({})))
    render(
      <ProfilesContext.Provider
        value={{
          profiles: [{ id: 'default', title: 'Early Edition' }],
          current: { id: 'default', prefixed: false },
          login: false,
          root: 'default',
          kindle: { url: 'http://192.168.1.50:8080', derived: false },
          switchTo: () => {},
        }}
      >
        <MemoryRouter initialEntries={['/devices']}>
          <Devices />
        </MemoryRouter>
      </ProfilesContext.Provider>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Devices' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Set up a Kindle' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Read on a tablet' })).toBeInTheDocument()
    expect(screen.getByText('http://192.168.1.50:8080')).toBeInTheDocument()
    expect(screen.getByText('http://192.168.1.50:8080/read/')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'About this server' })).toBeNull()
  })
})

describe('Devices: the child\'s name', () => {
  it('shows the masthead line and saves a new name', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (_url, init) =>
      jsonResponse(init?.method === 'PUT' ? { name: JSON.parse(String(init.body)).name } : { name: null }),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(
      <MemoryRouter initialEntries={['/devices']}>
        <Devices />
      </MemoryRouter>,
    )
    const box = await screen.findByLabelText('First name')
    expect(screen.getByText('The news, written for you')).toBeInTheDocument()
    await userEvent.type(box, 'Sam')
    expect(screen.getByText('The news, written for Sam')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved.'))
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(String(put?.[0])).toMatch(/\/reader-name$/)
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ name: 'Sam' })
  })
})
