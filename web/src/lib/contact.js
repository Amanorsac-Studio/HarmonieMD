// How people reach the studio. The same details as amanorsac.studio
// (contact page, FAQ and the MoMo block in catalog.json), so there is
// one WhatsApp number, one inbox and one MoMo account everywhere.
export const CONTACT = {
  whatsappNumber: '233246858947',
  whatsappDisplay: '+233 24 685 8947',
  email: 'hello@amanorsac.studio',
  // The website's contact form (Formspree). Messages land in the same inbox.
  formEndpoint: 'https://formspree.io/f/xkodkloa',
  momo: {
    url: 'https://appbiz.momo.africa/momo/request-momo/233246858947',
    number: '024 685 8947',
    name: 'Stephen Amanor Sackey',
  },
}

export function whatsappLink(text) {
  return `https://wa.me/${CONTACT.whatsappNumber}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

export function emailLink(subject, body) {
  const q = new URLSearchParams()
  if (subject) q.set('subject', subject)
  if (body) q.set('body', body)
  const s = q.toString().replace(/\+/g, '%20')
  return `mailto:${CONTACT.email}${s ? `?${s}` : ''}`
}
