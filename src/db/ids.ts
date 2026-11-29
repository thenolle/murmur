const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const digits = new Uint8Array(16)
let lastTime = -1

function refill(): void {
  crypto.getRandomValues(digits)
  for (let i = 0; i < digits.length; i++) digits[i] = (digits[i] ?? 0) & 31
}

export function newId(now: number = Date.now()): string {
  let time = now
  if (time <= lastTime) {
    time = lastTime
    let i = digits.length - 1
    while (i >= 0 && digits[i] === 31) {
      digits[i] = 0
      i--
    }
    if (i < 0) {
      time = lastTime + 1
      refill()
    } else {
      digits[i] = (digits[i] ?? 0) + 1
    }
  } else {
    refill()
  }
  lastTime = time
  const head: string[] = []
  let rest = time
  for (let i = 0; i < 10; i++) {
    head.unshift(alphabet.charAt(rest % 32))
    rest = Math.floor(rest / 32)
  }
  let tail = ''
  for (const digit of digits) tail += alphabet.charAt(digit)
  return head.join('') + tail
}

const pattern = /^[0-9A-HJKMNP-TV-Z]{26}$/

export function isId(value: string): boolean {
  return pattern.test(value)
}

export function idTime(id: string): number {
  let time = 0
  for (const char of id.slice(0, 10)) time = time * 32 + alphabet.indexOf(char)
  return time
}

export function resetIdClock(): void {
  lastTime = -1
}