// reCAPTCHA v3: lädt das Script nur, wenn VITE_RECAPTCHA_SITE_KEY gesetzt ist.
// Die eigentliche Prüfung des Tokens passiert serverseitig in der Edge Function.

declare global {
  interface Window {
    grecaptcha?: {
      ready: (cb: () => void) => void
      execute: (siteKey: string, options: { action: string }) => Promise<string>
    }
  }
}

const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined
let loading: Promise<void> | null = null

function loadScript(key: string): Promise<void> {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(key)}`
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('reCAPTCHA konnte nicht geladen werden.'))
    document.head.appendChild(script)
  })
  return loading
}

export async function getRecaptchaToken(action: string): Promise<string | undefined> {
  if (!siteKey) return undefined
  await loadScript(siteKey)
  const grecaptcha = window.grecaptcha
  if (!grecaptcha) return undefined
  await new Promise<void>((resolve) => grecaptcha.ready(resolve))
  return grecaptcha.execute(siteKey, { action })
}
