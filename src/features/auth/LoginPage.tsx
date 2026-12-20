import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '@/lib/api'
import { ApiError, errorText } from '@/lib/http'
import { roleBasePaths } from '@/lib/roles'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'
import '@/styles/login.css'

const resendDelaySeconds = 60

function LoginPage() {
  const [phone, setPhone] = useState('')
  const [step, setStep] = useState<'phone' | 'otp'>('phone')
  const [otp, setOtp] = useState(Array.from({ length: 6 }, () => ''))
  const [resendSeconds, setResendSeconds] = useState(0)
  const [errorMessage, setErrorMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRefs = useRef<Array<HTMLInputElement | null>>([])
  const navigate = useNavigate()

  useEffect(() => {
    const timerId = window.setInterval(() => {
      setResendSeconds((seconds) => Math.max(0, seconds - 1))
    }, 1000)

    return () => window.clearInterval(timerId)
  }, [])

  async function requestOtp() {
    setErrorMessage('')
    setBusy(true)
    try {
      await api.requestOtp(`+91${phone}`)
      setOtp(Array.from({ length: 6 }, () => ''))
      setResendSeconds(resendDelaySeconds)
      setStep('otp')
      window.setTimeout(() => inputRefs.current[0]?.focus(), 0)
    } catch (error) {
      if (error instanceof ApiError && error.retryAfter) setResendSeconds(error.retryAfter)
      setErrorMessage(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  function sendOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (phone.length !== 10) {
      setErrorMessage('Enter a valid 10-digit mobile number.')
      return
    }
    void requestOtp()
  }

  function changeOtpDigit(index: number, value: string) {
    const digits = value.replace(/\D/g, '')
    if (!digits) {
      setOtp((current) => current.map((digit, position) => position === index ? '' : digit))
      setErrorMessage('')
      return
    }

    const nextOtp = [...otp]
    digits.slice(0, 6 - index).split('').forEach((digit, offset) => {
      nextOtp[index + offset] = digit
    })
    setOtp(nextOtp)
    setErrorMessage('')
    inputRefs.current[Math.min(index + digits.length, 5)]?.focus()
  }

  function handleOtpKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus()
    }
    if (event.key === 'ArrowLeft' && index > 0) inputRefs.current[index - 1]?.focus()
    if (event.key === 'ArrowRight' && index < 5) inputRefs.current[index + 1]?.focus()
  }

  function pasteOtp(event: ClipboardEvent<HTMLDivElement>) {
    const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (!digits) return

    event.preventDefault()
    setOtp([...digits.split(''), ...Array.from({ length: 6 - digits.length }, () => '')])
    setErrorMessage('')
    inputRefs.current[Math.min(digits.length, 5)]?.focus()
  }

  async function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    setBusy(true)
    const session = useRoleStore.getState()
    try {
      const { access_token, user } = await api.verifyOtp(`+91${phone}`, otp.join(''))
      session.signIn(access_token, user)
      if (user.role === 'LEARNER' || user.role === 'PARENT') {
        const learners = await api.getLearners()
        useLearnerPortalStore.getState().signIn(learners.length ? {
          phone,
          type: user.role === 'PARENT' ? 'parent' : 'learner',
          learnerId: learners[0].id,
          authorizedLearnerIds: learners.map((learner) => learner.id),
          learners: learners.map(({ id, name }) => ({ id, name })),
        } : null)
      }
      navigate(roleBasePaths[useRoleStore.getState().activeRole ?? 'learner'], { replace: true })
    } catch (error) {
      session.signOut()
      setErrorMessage(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  function changePhone() {
    setStep('phone')
    setOtp(Array.from({ length: 6 }, () => ''))
    setErrorMessage('')
  }

  return (
    <main className="login-page">
      <section aria-labelledby="login-brand-title" className="login-brand-panel">
        <Link aria-label="FirstGear home" className="login-brand" to="/">
          <span aria-hidden="true">FG</span>
          <strong>FirstGear</strong>
        </Link>
        <div className="login-brand-copy">
          <p className="login-eyebrow"><span /> DRIVING SCHOOL WORKSPACE</p>
          <h1 id="login-brand-title">Run your driving school, <em>not spreadsheets.</em></h1>
          <p>One clear view of learners, lessons, vehicles, and the people who keep every journey moving.</p>
        </div>
        <div aria-hidden="true" className="login-brand-art">
          <div className="login-road-line login-road-line--one" />
          <div className="login-road-line login-road-line--two" />
          <div className="login-road-node login-road-node--one"><Check /></div>
          <div className="login-road-node login-road-node--two"><ArrowUpRight /></div>
          <span className="login-brand-coordinate">18.5204° N&nbsp; 73.8567° E</span>
        </div>
        <p className="login-brand-footer">FIRSTGEAR · PUNE</p>
      </section>

      <section aria-labelledby="login-title" className="login-form-panel">
        <div className="login-form-wrap">
          <div aria-label="Secure sign in" className="login-security-mark">
            <ShieldCheck aria-hidden="true" />
          </div>
          <p className="login-eyebrow login-eyebrow--light">FIRSTGEAR WORKSPACE</p>
          {step === 'phone' ? (
            <>
              <h2 id="login-title">Sign in to your account</h2>
              <p className="login-form-intro">Enter the mobile number registered with FirstGear and we&apos;ll send a one-time code.</p>
              <form className="login-form" onSubmit={sendOtp}>
                <label className="login-label" htmlFor="login-phone">Mobile number</label>
                <div className="login-phone-input">
                  <span aria-hidden="true">+91</span>
                  <span aria-hidden="true" className="login-phone-divider" />
                  <input
                    autoComplete="tel-national"
                    autoFocus
                    id="login-phone"
                    inputMode="numeric"
                    maxLength={10}
                    name="phone"
                    onChange={(event) => {
                      setPhone(event.target.value.replace(/\D/g, '').slice(0, 10))
                      setErrorMessage('')
                    }}
                    pattern="[0-9]{10}"
                    placeholder="98765 43210"
                    required
                    type="tel"
                    value={phone}
                  />
                </div>
                {errorMessage && <p className="login-error" role="alert">{errorMessage}</p>}
                <button className="login-submit" disabled={busy} type="submit">
                  Send OTP <ArrowRight aria-hidden="true" />
                </button>
              </form>

            </>
          ) : (
            <>
              <button className="login-back-button" onClick={changePhone} type="button">
                <ArrowLeft aria-hidden="true" /> Change number
              </button>
              <h2 id="login-title">Enter your verification code</h2>
              <p className="login-form-intro">
                If <strong>+91 {phone}</strong> is registered, a 6-digit code is on its way. It works for 5 minutes.
              </p>
              <form className="login-form" onSubmit={verifyOtp}>
                <div aria-label="6-digit OTP" className="login-otp-boxes" onPaste={pasteOtp} role="group">
                  {otp.map((digit, index) => (
                    <input
                      aria-label={`OTP digit ${index + 1}`}
                      autoComplete={index === 0 ? 'one-time-code' : 'off'}
                      autoFocus={index === 0}
                      inputMode="numeric"
                      key={index}
                      maxLength={6}
                      onChange={(event) => changeOtpDigit(index, event.target.value)}
                      onKeyDown={(event) => handleOtpKeyDown(index, event)}
                      ref={(element) => { inputRefs.current[index] = element }}
                      value={digit}
                    />
                  ))}
                </div>
                {errorMessage && <p className="login-error" role="alert">{errorMessage}</p>}
                <button className="login-submit" disabled={busy || otp.some((digit) => !digit)} type="submit">
                  Verify and continue <ArrowRight aria-hidden="true" />
                </button>
              </form>
              <div className="login-resend-row">
                {resendSeconds > 0 ? (
                  <span>Resend code in <strong>{Math.floor(resendSeconds / 60)}:{String(resendSeconds % 60).padStart(2, '0')}</strong></span>
                ) : (
                  <span>Didn&apos;t get a code?</span>
                )}
                <button disabled={busy || resendSeconds > 0} onClick={() => { void requestOtp() }} type="button">Resend OTP</button>
              </div>

            </>
          )}
          <div className="login-form-footer">
            <Link to="/">Back to FirstGear</Link>
            <span>Secure, one-time sign-in</span>
          </div>
        </div>
      </section>
    </main>
  )
}

export default LoginPage
