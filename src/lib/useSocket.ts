import { useEffect, useEffectEvent } from 'react'
import { server } from '@/lib/http'
import { useRoleStore } from '@/stores/roleStore'

/** Signs in with the first message, so the token never appears in the URL or in server logs. */
export function useSocket(path: string, onMessage: (data: unknown) => void, onClose?: () => void) {
  const token = useRoleStore((state) => state.token)
  const receive = useEffectEvent(onMessage)
  const drop = useEffectEvent(() => onClose?.())
  useEffect(() => {
    if (!token) return undefined
    let socket: WebSocket | undefined
    let retry = 0
    let closed = false
    function connect() {
      socket = new WebSocket(server.replace(/^http/, 'ws') + path)
      socket.onopen = () => socket?.send(JSON.stringify({ token }))
      socket.onmessage = (event) => { if (!closed) receive(JSON.parse(event.data)) }
      socket.onclose = ({ code }) => {
        if (closed) return
        drop()
        // 1008: the server refused the sign-in, so trying again is pointless.
        if (code !== 1008) retry = window.setTimeout(connect, 5_000)
      }
    }
    // Waits a moment, so React's development double mount opens only one connection.
    retry = window.setTimeout(connect, 0)
    return () => {
      closed = true
      window.clearTimeout(retry)
      socket?.close()
    }
  }, [path, token])
}
