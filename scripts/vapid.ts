import { generateVapidKeys } from '../src/push/vapid.ts'

const keys = await generateVapidKeys()
console.log(`MURMUR_VAPID_PUBLIC=${keys.publicKey}\nMURMUR_VAPID_PRIVATE=${keys.privateKey}\nMURMUR_VAPID_SUBJECT=mailto:you@example.com`)