'use strict'

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})

const say = (text) => {
  let box = document.getElementById('live-status')
  if (!box) {
    box = document.createElement('div')
    box.id = 'live-status'
    box.className = 'm-sr'
    box.setAttribute('role', 'status')
    box.setAttribute('aria-live', 'polite')
    document.body.append(box)
  }
  box.textContent = ''
  setTimeout(() => { box.textContent = text }, 50)
}

const setBadge = (kind, count) => {
  const badge = document.querySelector(`[data-badge="${kind}"]`)
  if (!badge) return
  badge.hidden = count === 0
  badge.textContent = count > 99 ? '99+' : String(count)
  badge.setAttribute('aria-label', `${count} unread`)
}

if (document.body.dataset.live === '1' && 'EventSource' in window) {
  let notifications = Number(document.querySelector('[data-badge="notifications"]')?.textContent) || 0
  const source = new EventSource('/api/stream')
  source.addEventListener('unread', (event) => {
    const data = JSON.parse(event.data)
    if (data.notifications > notifications) say('You have a new notification')
    notifications = data.notifications
    setBadge('notifications', data.notifications)
    setBadge('messages', data.messages)
  })
  source.addEventListener('message', async (event) => {
    const data = JSON.parse(event.data)
    const thread = document.getElementById('thread')
    if (!thread || thread.dataset.conversation !== data.conversationId) return say('You have a new message')
    const page = await (await fetch(location.href, { credentials: 'same-origin' })).text()
    const fresh = new DOMParser().parseFromString(page, 'text/html').getElementById('thread')
    if (!fresh) return
    thread.innerHTML = fresh.innerHTML
    thread.lastElementChild?.scrollIntoView({ block: 'end' })
  })
}

const toggle = document.getElementById('push-toggle')
if (toggle) {
  const status = document.getElementById('push-status')
  const show = (text) => { status.textContent = text }
  const bytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))
  const post = async (path, body) => {
    const session = await (await fetch('/api/auth/session', { credentials: 'same-origin' })).json()
    const response = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-csrf-token': session.csrfToken }, body: JSON.stringify(body) })
    if (!response.ok) throw new Error(String(response.status))
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    toggle.hidden = true
    show('This browser cannot receive push notifications.')
  } else {
    navigator.serviceWorker.ready.then(async (registration) => {
      let subscription = await registration.pushManager.getSubscription()
      const render = () => { toggle.textContent = subscription ? 'Turn off push notifications' : 'Turn on push notifications' }
      render()
      toggle.addEventListener('click', async () => {
        toggle.disabled = true
        try {
          if (subscription) {
            await post('/api/push/unsubscribe', { endpoint: subscription.endpoint })
            await subscription.unsubscribe()
            subscription = null
            show('Push notifications are off.')
          } else if ((await Notification.requestPermission()) !== 'granted') {
            show('Notifications are blocked in your browser settings.')
          } else {
            const key = await (await fetch('/api/push/key', { credentials: 'same-origin' })).json()
            subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key.publicKey) })
            const json = subscription.toJSON()
            await post('/api/push/subscribe', { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth })
            show('Push notifications are on.')
          }
        } catch {
          show('Something went wrong. Try again.')
        } finally {
          render()
          toggle.disabled = false
        }
      })
    })
  }
}