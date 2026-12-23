// Supabase Auth reports any 5xx reply as an error whose message is the text
// "{}" (it stringifies the raw response), so error.message can't be shown as is.
const SERVER = {
  signup: "We couldn't create your account because of a problem on our side. Your details are fine. Please try again in a few minutes.",
  signin: "We couldn't sign you in because of a problem on our side. Please try again in a few minutes.",
  email: "We couldn't send the email because of a problem on our side. Please try again in a few minutes.",
}

export function authErrorText(error, action) {
  const message = typeof error?.message === 'string' ? error.message.trim() : ''
  const status = error?.status
  console.error('auth failed:', action || 'verify', status, error?.code || error?.name, message)
  if (status === 0 || /failed to fetch|load failed|networkerror/i.test(message)) {
    return "Can't reach HarmonieMD. Check your internet connection and try again."
  }
  if (status === 429) return 'Too many tries just now. Please wait a few minutes, then try again.'
  if (status >= 500 || !message || /^[{[]/.test(message)) {
    return SERVER[action] || 'Something went wrong on our side. Please try again in a few minutes.'
  }
  return message
}
