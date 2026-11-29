'use strict'

const root = document.getElementById('game')
if (root) {
  const status = document.getElementById('game-status')
  const board = document.getElementById('game-board')
  const start = document.getElementById('game-start')
  const say = (text) => { status.textContent = text }
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  let token = ''
  const csrf = async () => {
    if (token === '') {
      const response = await fetch('/api/auth/session', { credentials: 'same-origin' })
      token = (await response.json()).csrfToken
    }
    return token
  }

  const call = async (path, body) => {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': await csrf() },
      body: JSON.stringify(body)
    })
    if (!response.ok) throw new Error(String(response.status))
    return response.json()
  }

  const nextTap = (pads) => new Promise((resolve) => {
    const done = (event) => {
      for (const pad of pads) pad.removeEventListener('click', done)
      resolve(Number(event.currentTarget.dataset.pad))
    }
    for (const pad of pads) pad.addEventListener('click', done)
  })

  async function memory(data) {
    const pads = [...board.querySelectorAll('[data-pad]')]
    const answers = []
    for (let round = 1; round <= data.sequence.length; round++) {
      say(`Round ${round}: watch`)
      for (const pad of pads) pad.disabled = true
      await wait(600)
      for (const symbol of data.sequence.slice(0, round)) {
        pads[symbol].classList.add('lit')
        await wait(450)
        pads[symbol].classList.remove('lit')
        await wait(150)
      }
      say('Your turn')
      for (const pad of pads) pad.disabled = false
      const answer = []
      while (answer.length < round) answer.push(await nextTap(pads))
      answers.push(answer)
      if (answer.some((symbol, index) => symbol !== data.sequence[index])) break
    }
    for (const pad of pads) pad.disabled = true
    return { answers }
  }

  function peck(data) {
    return new Promise((resolve) => {
      const target = board.querySelector('[data-peck]')
      const reactions = []
      let index = 0
      let shownAt = 0
      let timer = 0
      let paused = false
      const arm = () => {
        shownAt = 0
        target.textContent = 'Wait…'
        target.classList.remove('lit')
        timer = setTimeout(() => {
          shownAt = performance.now()
          target.textContent = 'Peck!'
          target.classList.add('lit')
        }, data.delays[index])
      }
      target.disabled = false
      target.onclick = () => {
        if (paused) return
        if (shownAt === 0) {
          clearTimeout(timer)
          paused = true
          say('Too early! Wait for the signal.')
          setTimeout(() => { paused = false; say('Wait for it…'); arm() }, 800)
          return
        }
        reactions.push(Math.max(100, Math.round(performance.now() - shownAt)))
        index++
        if (index === data.delays.length) {
          target.onclick = null
          target.disabled = true
          resolve({ reactions })
          return
        }
        arm()
      }
      say('Wait for it…')
      arm()
    })
  }

  const games = { 'nest-memory': memory, 'quick-peck': peck }

  start.addEventListener('click', async () => {
    start.disabled = true
    try {
      const started = await call('/api/minigames/start', { game: root.dataset.game })
      const proof = await games[root.dataset.game](started.data)
      const result = await call('/api/minigames/submit', { run: started.run, ...proof })
      say(result.status === 'validated'
        ? `Score ${result.score}. +${result.reward} feathers${result.capped ? ' (daily limit reached)' : ''}. Reload to see the boards.`
        : `This run was ${result.status}.`)
    } catch {
      say('Something went wrong. Reload and try again.')
    }
    start.disabled = false
  })
}