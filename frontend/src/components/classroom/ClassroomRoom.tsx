'use client'

// Client-only: LiveKit uses browser media APIs. Loaded with next/dynamic (ssr: false).
import '@livekit/components-styles'
import { LiveKitRoom, RoomAudioRenderer, VideoConference } from '@livekit/components-react'

interface ClassroomRoomProps {
  serverUrl: string
  token: string
  onLeave: () => void
}

export default function ClassroomRoom({ serverUrl, token, onLeave }: ClassroomRoomProps) {
  return (
    <LiveKitRoom
      serverUrl={serverUrl}
      token={token}
      connect
      video
      audio
      onDisconnected={onLeave}
      data-lk-theme="default"
      className="h-full w-full"
    >
      <VideoConference />
      <RoomAudioRenderer />
    </LiveKitRoom>
  )
}
