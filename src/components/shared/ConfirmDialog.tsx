import { useEffect, useRef } from 'react'

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
}

export function ConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-description"
      onCancel={(event) => {
        event.preventDefault()
        onOpenChange(false)
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onOpenChange(false)
      }}
      className="w1-confirm-dialog"
    >
      <div className="w1-confirm-dialog__copy">
        <h2 id="confirm-dialog-title">
          {title}
        </h2>
        <p id="confirm-dialog-description">
          {description}
        </p>
      </div>
      <div className="w1-confirm-dialog__actions">
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="w1-button w1-button--ghost"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm()
            onOpenChange(false)
          }}
          className={`w1-button ${destructive ? 'w1-button--danger' : 'w1-button--primary'}`}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
