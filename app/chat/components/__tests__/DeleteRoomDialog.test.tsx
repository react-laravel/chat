import { act, fireEvent, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DeleteRoomDialog } from '../DeleteRoomDialog'
import type { ChatRoom } from '@/app/chat/types'
import useChatStore from '@/app/chat/chatStore'

const mockRoom: ChatRoom = {
  id: 1,
  name: 'Test Room',
  description: 'A test room',
  created_by: 1,
  is_active: true,
  is_private: false,
  created_at: '2026-03-05T10:00:00.000Z',
  updated_at: '2026-03-05T10:00:00.000Z',
  online_count: 0,
}

describe('DeleteRoomDialog', () => {
  const fetchMock = vi.fn<typeof fetch>()
  const defaultProps = {
    room: mockRoom,
    open: true,
    onOpenChange: vi.fn(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    document.cookie = 'XSRF-TOKEN=test; Path=/'
    vi.stubGlobal('fetch', fetchMock)
    useChatStore.getState().reset()
    useChatStore.setState({ rooms: [mockRoom], currentRoom: mockRoom })
  })

  afterEach(() => {
    document.cookie = 'XSRF-TOKEN=; Max-Age=0; Path=/'
    vi.unstubAllGlobals()
  })

  it('renders dialog when open', () => {
    const { getAllByText } = render(<DeleteRoomDialog {...defaultProps} />)
    expect(getAllByText('Delete Room').length).toBeGreaterThanOrEqual(1)
  })

  it('does not render dialog when closed', () => {
    const { queryByText } = render(<DeleteRoomDialog {...defaultProps} open={false} />)
    expect(queryByText('Delete Room')).not.toBeInTheDocument()
  })

  it('renders confirmation input', () => {
    const { getByPlaceholderText } = render(<DeleteRoomDialog {...defaultProps} />)
    expect(getByPlaceholderText('Test Room')).toBeInTheDocument()
  })

  it('renders room details', () => {
    const { getByText } = render(<DeleteRoomDialog {...defaultProps} />)
    expect(getByText('Name: Test Room')).toBeInTheDocument()
    expect(getByText('Description: A test room')).toBeInTheDocument()
  })

  it('shows warning when room has online users', () => {
    const roomWithUsers = { ...mockRoom, online_count: 5 }
    const { getByText } = render(<DeleteRoomDialog {...defaultProps} room={roomWithUsers} />)
    expect(getByText(/5 online user/)).toBeInTheDocument()
  })

  it('delete button is disabled without confirmation', () => {
    const { getByRole } = render(<DeleteRoomDialog {...defaultProps} />)
    const deleteButton = getByRole('button', { name: /^Delete Room$/ })
    expect(deleteButton).toBeDisabled()
  })

  it('delete button is enabled after correct confirmation', async () => {
    const user = userEvent.setup()
    const { getByPlaceholderText, getByRole } = render(<DeleteRoomDialog {...defaultProps} />)

    const input = getByPlaceholderText('Test Room')
    await user.type(input, 'Test Room')

    const deleteButton = getByRole('button', { name: /^Delete Room$/ })
    expect(deleteButton).not.toBeDisabled()
  })

  it('calls onOpenChange(false) when cancel is clicked', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const { getByRole } = render(<DeleteRoomDialog {...defaultProps} onOpenChange={onOpenChange} />)

    await user.click(getByRole('button', { name: 'Cancel' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('waits for deletion to succeed and preserves other rooms selected in the meantime', async () => {
    const pending = Promise.withResolvers<Response>()
    fetchMock.mockReturnValueOnce(pending.promise)
    const view = render(<DeleteRoomDialog {...defaultProps} />)

    fireEvent.change(view.getByPlaceholderText(mockRoom.name), { target: { value: mockRoom.name } })
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'Delete Room' }))
    })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      '/api/chat/rooms/1',
      expect.objectContaining({ method: 'DELETE' })
    )
    expect(view.getByRole('button', { name: 'Deleting...' })).toBeDisabled()
    expect(useChatStore.getState().rooms).toEqual([mockRoom])
    expect(defaultProps.onOpenChange).not.toHaveBeenCalled()

    const otherRoom = { ...mockRoom, id: 2, name: 'Other Room' }
    useChatStore.setState({ rooms: [mockRoom, otherRoom], currentRoom: otherRoom })
    await act(async () => pending.resolve(Response.json({ success: true, data: [] })))
    expect(useChatStore.getState().rooms).toEqual([otherRoom])
    expect(useChatStore.getState().currentRoom).toEqual(otherRoom)
    expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false)
  })

  it('keeps the room and allows retry when the server reports another online user', async () => {
    const reason = 'Cannot delete room with active users. Please wait for all users to leave.'
    fetchMock
      .mockResolvedValueOnce(
        Response.json(
          { success: false, message: 'Failed to delete room', errors: [reason] },
          { status: 422 }
        )
      )
      .mockResolvedValueOnce(Response.json({ success: true, data: [] }))
    const view = render(<DeleteRoomDialog {...defaultProps} />)
    fireEvent.change(view.getByPlaceholderText(mockRoom.name), { target: { value: mockRoom.name } })
    const confirm = view.getByRole('button', { name: 'Delete Room' })
    await act(async () => {
      fireEvent.click(confirm)
    })

    expect(view.getByRole('alert')).toHaveTextContent(reason)
    expect(defaultProps.onOpenChange).not.toHaveBeenCalled()
    expect(useChatStore.getState().currentRoom).toEqual(mockRoom)
    expect(useChatStore.getState().rooms).toEqual([mockRoom])

    await act(async () => {
      fireEvent.click(confirm)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(useChatStore.getState().rooms).toEqual([])
    expect(useChatStore.getState().currentRoom).toBeNull()
    expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false)
  })
})
