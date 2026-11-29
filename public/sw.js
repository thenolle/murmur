'use strict'

const CACHE = 'murmur-shell-v1'
const SHELL = ['/offline.html', '/assets/gambrel.css', '/assets/murmur.css', '/assets/icon.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')))
    return
  }
  if (!url.pathname.startsWith('/assets/')) return
  event.respondWith(caches.match(request).then((hit) => {
    const network = fetch(request).then((response) => {
      if (response.ok) caches.open(CACHE).then((cache) => cache.put(request, response.clone()))
      return response
    }).catch(() => hit)
    return hit || network
  }))
})

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const response = await fetch('/api/push/latest', { credentials: 'same-origin' }).catch(() => null)
    const notice = response && response.ok ? await response.json() : { title: 'Murmur', body: 'You have something new', url: '/notifications' }
    await self.registration.showNotification(notice.title, { body: notice.body, tag: 'murmur', icon: '/assets/icon.svg', data: { url: notice.url } })
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/', location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((windows) => {
    const open = windows.find((client) => 'focus' in client)
    return open ? open.navigate(target).then((client) => client && client.focus()) : self.clients.openWindow(target)
  }))
})