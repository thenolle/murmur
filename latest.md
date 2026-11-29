# CI report

- commit: `20d2f4b95ec63a0bd75a80374a49e549967ac823` on `master`
- run: https://github.com/thenolle/murmur/actions/runs/46323739959
- finished: 2026-11-29T23:31:51Z

| step | result |
| --- | --- |
| install | success |
| generate | success |
| check | success |
| test | failure |
| build | success |
| art | success |
| unused | success |

## test output (last 120 lines)
```
(pass) sessions > ignores revoked, expired and banned sessions [7.04ms]
(pass) sessions > slides forward but never past the absolute cap [7.18ms]
(pass) sessions > revokes every other session [7.33ms]
(pass) sessions > purges old rows [6.51ms]

::endgroup::

::group::tests/auth/flow.test.ts:
(pass) google sign-in flow > login redirects to Google with PKCE and binds the browser [7.98ms]
(pass) google sign-in flow > completes sign-in, creates the admin, and sets security headers [4.59ms]
(pass) google sign-in flow > rejects a callback whose state does not match the browser cookie [3.54ms]
(pass) google sign-in flow > a state can be used only once [3.64ms]
(pass) google sign-in flow > ignores an unsafe return_to [3.41ms]
(pass) google sign-in flow > logout needs a same-origin request and a valid csrf token [4.15ms]

::endgroup::

::group::tests/world/world.test.ts:
(pass) seasons > cover the whole year without gaps and are created once [31.20ms]
(pass) journeys > are planned from breeding and wintering regions, in the right direction [36.18ms]
(pass) journeys > depart, arrive, move the bird home, spot species and notify [44.32ms]
(pass) journeys > a skipped journey never moves the bird, and only scheduled ones can be skipped [37.55ms]
(pass) life list > shows friends live, keeps notes and refuses unknown species [33.76ms]

::endgroup::

::group::tests/world/routes.test.ts:
(pass) world routes > reports errors for impossible skips and unknown life list notes [43.00ms]
(pass) world routes > page paths are not shadowed [41.97ms]

::endgroup::

::group::tests/species/species.test.ts:
(pass) submitting > validates each kind, rejects duplicates and caps open suggestions [34.36ms]
(pass) voting and withdrawing > one vote each, changeable, never on your own suggestion [33.89ms]
(pass) deciding > only staff decide, accepting applies the change and notifies [27.62ms]
(pass) deciding > rejecting changes nothing [28.27ms]
(pass) encyclopedia > searches by text and region, pages, and counts birds [28.51ms]

::endgroup::

::group::tests/species/routes.test.ts:
(pass) species routes > suggests, rejects votes on your own, and lets staff accept [38.46ms]
(pass) species routes > page paths are not shadowed [31.44ms]

::endgroup::

::group::tests/economy/routes.test.ts:
(pass) economy routes > claims the daily feathers once and reports errors [34.46ms]
(pass) economy routes > page paths are not shadowed [29.06ms]

::endgroup::

::group::tests/economy/economy.test.ts:
(pass) wallet > credits and debits through the ledger, with idempotency [32.18ms]
(pass) wallet > the daily claim pays once a day and rewards streaks [31.80ms]
(pass) quests and achievements > sync is idempotent and retires removed quests [32.16ms]
(pass) quests and achievements > progress comes from real activity and each period pays once [28.81ms]
(pass) quests and achievements > achievements are earned once with a reward and a notification [34.23ms]
(pass) shop > buying checks funds, ownership and stock, and grants the item [34.88ms]
(pass) shop > rebirth charges and rebirths together or not at all [30.26ms]
(pass) rebirth pacing > is hard but reachable, and later rebirths cost more up to a cap [41.62ms]
(pass) rebirth pacing > the price rises after each rebirth and is charged exactly [34.79ms]

::endgroup::

::group::tests/birds/assign.test.ts:
(pass) assignment > is deterministic and stays inside the roster [1.14ms]
(pass) assignment > spreads users across the roster [22.81ms]
(pass) assignment > every generation gives a new bird [0.61ms]
(pass) assignment > individuals are stable and differ between indexes [0.05ms]
(pass) names, handles, locale > proposals are deterministic, unique and cycle with rounds [3.65ms]
(pass) names, handles, locale > handle rules [0.25ms]
(pass) names, handles, locale > locale negotiation falls back safely [0.62ms]

::endgroup::

::group::tests/birds/profiles.test.ts:
(pass) onboarding > creates the profile, activates the user and opens a wallet [50.46ms]
(pass) onboarding > rejects bad input without changing anything [34.85ms]
(pass) onboarding > handles are unique and a bird hatches once [38.26ms]
(pass) onboarding > normalizes names [0.05ms]
(pass) species change and rebirth > species can change exactly once and clears species-locked cosmetics [39.89ms]
(pass) species change and rebirth > rebirth gives a different individual of the same species [42.55ms]
(pass) species change and rebirth > unhatched users cannot change or rebirth [34.41ms]

::endgroup::

::group::tests/birds/routes.test.ts:
(pass) bird routes > lists species and rejects unknown locales [38.82ms]
(pass) bird routes > serves species detail and 404s unknown ids [33.81ms]
(pass) bird routes > name proposals need sign-in and change with the round [35.37ms]
(pass) bird routes > hatching through the form creates the bird once [36.72ms]
(pass) bird routes > species changes once through the API [43.02ms]
(pass) bird routes > does not shadow the welcome page with an API route [26.42ms]

::endgroup::

::group::tests/birds/seed.test.ts:
(pass) dataset > ids and scientific names are unique [0.13ms]
(pass) dataset > every migration realm maps to a real region [0.22ms]
(pass) seedWorld > fills every table and is idempotent [23.90ms]
(pass) seedWorld > gives every species a region and a deep name pool [24.93ms]

::endgroup::

::group::tests/regions/regions.test.ts:
(pass) regions > lists the seeded regions with counts and hides private nests [32.00ms]
(pass) regions > region pages show nests and species, and the chat is opt in [33.57ms]

::endgroup::

2 tests failed:
(fail) push routes > serve the key and subscriptions to signed-in birds, and the worker with a root scope [50.05ms]
(fail) live counts > new messages reach the other members but never the sender [29.44ms]

 320 pass
 2 fail
 1887 expect() calls
Ran 322 tests across 62 files. [10.16s]
```
