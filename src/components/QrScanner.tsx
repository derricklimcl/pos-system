import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { Modal } from './Modal'

/** Reads a QR code with the tablet's camera (e.g. the customer's Lezeki "My code"). */
export function QrScanner({ title, onResult, onClose }: { title: string; onResult: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const result = useRef(onResult)
  useEffect(() => { result.current = onResult }, [onResult])

  useEffect(() => {
    let stream: MediaStream | null = null
    let frame = 0
    let done = false
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const tick = () => {
      const v = video.current
      if (done || !v || !ctx) return
      if (v.readyState >= 2 && v.videoWidth) {
        canvas.width = v.videoWidth
        canvas.height = v.videoHeight
        ctx.drawImage(v, 0, 0)
        const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
        if (code?.data) { done = true; result.current(code.data); return }
      }
      frame = requestAnimationFrame(tick)
    }
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((s) => {
        stream = s
        if (video.current) { video.current.srcObject = s; void video.current.play(); frame = requestAnimationFrame(tick) }
      })
      .catch(() => setError('The camera is not available. Allow camera access, or type the phone number instead.'))
    return () => { done = true; cancelAnimationFrame(frame); stream?.getTracks().forEach((t) => t.stop()) }
  }, [])

  return (
    <Modal title={title} onClose={onClose}>
      {error ? <div className="error">{error}</div> : <video ref={video} className="qr-video" playsInline muted />}
      <p className="muted small">Hold the customer's Lezeki code (Lezeki app, My code) in front of the camera.</p>
      <div className="modal-actions"><button className="secondary" onClick={onClose}>Cancel</button></div>
    </Modal>
  )
}
