# Smart Prep Services — staff app (Expo / React Native)

The app works shipments, companies and users through the portal's own code
(`/api/portal`, see the dashboard repo's CLAUDE.md §18). Screens mirror the
portal's pages section by section; change both when a section changes.

## Building an APK

1. **Run the tests first: `npm test`. Never build an APK with a failing
   test** — fix the failure (or the test, if the behaviour changed on
   purpose), then build. The `npm run apk:*` scripts run the tests
   themselves and stop if any fail.
2. Also run the typecheck: `npm run typecheck`.
3. Bump `expo.android.versionCode` in `app.json` (Gradle reads it there).
4. Build: `cd android; APP_ENV=prod NODE_ENV=production ./gradlew assembleRelease --no-daemon -q`
   (or `npm run apk:prod`).
5. Copy the APK to `build/sps-<env>-v<versionCode>.apk`, next to the earlier
   versions (`build/` is git-ignored).
6. Publish it: `npm run upload:prod` (`scripts/upload-apk.mjs`) uploads it to
   the portal's Mobile app page; credentials come from the git-ignored
   `.env.upload`.

## Tests

- Jest with `jest-expo` and React Native Testing Library; `npm test`.
- Tests sit next to what they test (`src/portal/client.test.ts`,
  `src/screens/__tests__/`). Shared stand-ins are in `src/test/`: the
  navigator (`navigation.ts`), the signed-in user and dialogs (`auth.ts`),
  and the server (`setup.ts` mocks `api`).
- A new or changed screen gets tests for what it sends to the portal and
  what it shows for each permission.
