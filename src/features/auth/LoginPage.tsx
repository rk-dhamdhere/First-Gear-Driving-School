import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { roleLabels } from '@/config/roleNavigation'
import { findLearnerLoginAccount, learnerLoginDemo } from '@/lib/learnerAccounts'
import { roleBasePaths } from '@/lib/roles'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'
import '@/styles/login.css'

const mockOtp = '123456'
const resendDelaySeconds = 30

function LoginPage() {
  const [phone, setPhone] = useState('')
  const [step, setStep] = useState<'phone' | 'otp'>('phone')
  const [otp, setOtp] = useState(Array.from({ length: 6 }, () => ''))
  const [resendSeconds, setResendSeconds] = useState(0)
  const [errorMessage, setErrorMessage] = useState('')
  const inputRefs = useRef<Array<HTMLInputElement | null>>([])
  const activeRole = useRoleStore((state) => state.activeRole)
  const signInLearner = useLearnerPortalStore((state) => state.signIn)
  const navigate = useNavigate()
  const learnerLogin = activeRole === 'learner'

  useEffect(() => {
    if (step !== 'otp') return undefined

    const timerId = window.setInterval(() => {
      setResendSeconds((seconds) => Math.max(0, seconds - 1))
    }, 1000)

    return () => window.clearInterval(timerId)
  }, [step])

  function sendOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (phone.length !== 10) {
      setErrorMessage('Enter a valid 10-digit mobile number.')
      return
    }
    if (learnerLogin && !findLearnerLoginAccount(phone)) {
      setErrorMessage('No learner or linked-parent demo account matches this mobile number.')
      return
    }

    setErrorMessage('')
    setOtp(Array.from({ length: 6 }, () => ''))
    setResendSeconds(resendDelaySeconds)
    setStep('otp')
    window.setTimeout(() => inputRefs.current[0]?.focus(), 0)
  }

  function resendOtp() {
    setErrorMessage('')
    setOtp(Array.from({ length: 6 }, () => ''))
    setResendSeconds(resendDelaySeconds)
    inputRefs.current[0]?.focus()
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

  function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (otp.join('') !== mockOtp) {
      setErrorMessage('That code did not match. Check the code and try again.')
      return
    }

    if (activeRole === 'learner') {
      const account = findLearnerLoginAccount(phone)
      if (!account) {
        setErrorMessage('This mobile number is not linked to a learner account.')
        return
      }
      signInLearner(account)
    }
    navigate(roleBasePaths[activeRole], { replace: true })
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
              <h2 id="login-title">{learnerLogin ? 'Sign in to your learner account' : 'Sign in to your account'}</h2>
              <p className="login-form-intro">{learnerLogin
                ? 'Use the mobile number registered to your learner or linked parent account.'
                : 'Enter your mobile number and we&apos;ll send a one-time code.'}</p>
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
                <button className="login-submit" type="submit">
                  Send OTP <ArrowRight aria-hidden="true" />
                </button>
              </form>
              {learnerLogin ? (
                <p className="login-demo-role">
                  Demo accounts: adult learner <strong>{learnerLoginDemo.adultLearnerPhone}</strong>, linked parent <strong>{learnerLoginDemo.linkedParentPhone}</strong>. Use OTP <strong>{mockOtp}</strong>.
                </p>
              ) : (
                <p className="login-demo-role">
                  Demo sign-in will continue as <strong>{roleLabels[activeRole]}</strong>.
                  Choose a role with the dev switcher.
                </p>
              )}
            </>
          ) : (
            <>
              <button className="login-back-button" onClick={changePhone} type="button">
                <ArrowLeft aria-hidden="true" /> Change number
              </button>
              <h2 id="login-title">Enter your verification code</h2>
              <p className="login-form-intro">
                Enter the 6-digit code for <strong>+91 {phone}</strong>.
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
                <button className="login-submit" disabled={otp.some((digit) => !digit)} type="submit">
                  Verify and continue <ArrowRight aria-hidden="true" />
                </button>
              </form>
              <div className="login-resend-row">
                {resendSeconds > 0 ? (
                  <span>Resend code in <strong>00:{String(resendSeconds).padStart(2, '0')}</strong></span>
                ) : (
                  <span>Didn&apos;t get a code?</span>
                )}
                <button disabled={resendSeconds > 0} onClick={resendOtp} type="button">Resend OTP</button>
              </div>
              <p className="login-mock-note">Demo OTP: <strong>{mockOtp}</strong></p>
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
