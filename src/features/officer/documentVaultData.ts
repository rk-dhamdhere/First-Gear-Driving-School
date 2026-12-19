export type VaultDocumentStatus = 'Pending' | 'Uploaded' | 'Verified' | 'Expired' | 'Re-verify'

export interface VaultDocument {
  kind: string
  status: VaultDocumentStatus
  fileName: string | null
  uploadedAt: string | null
  reason?: string
}

const documentKinds = ['ID proof', 'Address proof', 'Photo', 'Signature']
const documentFiles = ['aadhaar-card.pdf', 'address-proof.pdf', 'profile-photo.jpg', 'enrolment-signature.png']
const statusSets: VaultDocumentStatus[][] = [
  ['Verified', 'Uploaded', 'Pending', 'Re-verify'],
  ['Expired', 'Verified', 'Uploaded', 'Pending'],
  ['Uploaded', 'Pending', 'Re-verify', 'Verified'],
  ['Pending', 'Expired', 'Verified', 'Uploaded'],
  ['Re-verify', 'Uploaded', 'Expired', 'Verified'],
]

export function createLearnerDocuments(index: number): VaultDocument[] {
  const statuses = statusSets[index % statusSets.length]
  return documentKinds.map((kind, documentIndex) => {
    const status = statuses[documentIndex]
    return {
      kind,
      status,
      fileName: status === 'Pending' ? null : documentFiles[documentIndex],
      uploadedAt: status === 'Pending' ? null : `${12 + ((index + documentIndex) % 7)} Dec 2026`,
      reason: status === 'Re-verify' ? 'Image is unclear. Please upload a clearer copy.' : undefined,
    }
  })
}
