import { useState, type ComponentProps } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { Dialog, DialogOverlay } from '@/components/ui/dialog'

export const ModalTitle = DialogPrimitive.Title

interface ModalProps extends ComponentProps<typeof DialogPrimitive.Content> {
  onClose: () => void
  overlayClassName: string
}

// Drawn in place, not in a portal, so each page's own styles still reach it.
export function Modal({ onClose, overlayClassName, ...props }: ModalProps) {
  // With no trigger inside the dialog, Radix cannot tell where focus should return.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  return (
    <Dialog onOpenChange={(open) => { if (!open) onClose() }} open>
      <DialogOverlay className={overlayClassName}>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => { event.preventDefault(); opener?.focus() }}
          {...props}
          {...(props['aria-label'] && { 'aria-labelledby': undefined })}
        />
      </DialogOverlay>
    </Dialog>
  )
}
