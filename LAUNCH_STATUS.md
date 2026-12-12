# CareerProof private beta: launch status

Updated December 12, 2026. **Private beta deployed; end-to-end launch acceptance is not complete.** Billing remains off.

## Verified so far

- The existing Vercel project serves a protected private beta. Unauthenticated requests to the home, login and demo routes were redirected to Vercel sign-in in the December 10 check. The beta link is shared with the owner privately.
- The owner confirmed that the application's emailed sign-in link worked on December 8. Do not reopen Google sign-in or database-key setup based on the old checklist.
- [PR #6](https://github.com/anickerson0321-tech/CareerProof/pull/6) is live from `5d4fb5278fb845797646b64907acd01b68369b8c`. It reports cover-letter save failures accurately and preserves previously saved versions. The deployment was confirmed Ready and Current on December 10; a signed-in production save/reload was not part of that check.
- [PR #6 CI](https://github.com/anickerson0321-tech/CareerProof/actions/runs/48406747615): 243 unit tests, 23 database/RLS tests and 14 public browser tests passed. [Signed-in E2E](https://github.com/anickerson0321-tech/CareerProof/actions/runs/48406747583): 40 passed with disposable Supabase and fixture AI. Neither suite is evidence of live inference or physical-device acceptance.
- The existing Supabase project was healthy in the December 12 check. The original migrations and trigger search-path patch were already applied; do not replay migration history or target production with disposable test scripts.

## Production acceptance still open

| Workflow | Evidence or next check |
| --- | --- |
| Owner email sign-in | Confirmed December 8. New-account onboarding and isolated QA sign-in remain separate checks. |
| Private résumé upload and preview | Use a synthetic DOCX under a dedicated synthetic account. Verify preview text and permitted private access without triggering AI. Do not use the owner's résumé. |
| Manual vault entry and persistence | Save a synthetic confirmed fact without inference; verify after reload and after sign-out/sign-in. Repeat for a cover-letter save when a synthetic saved document is available. |
| Real AI upload-to-export | Use only an approved no-card, no-cost provider path. Verify extraction, correction/confirmation, job matching, tailored résumé and cover letter. Test concurrent roles without double-counting tenure and verify diploma recognition. Failing or incomplete inference must not claim success. |
| Word and PDF exports | Open the actual files and verify contents and requested pagination. A browser preview does not prove file pagination. |
| Desktop and foldable Android | Test narrow cover-sized and inner-sized layouts, keyboard visibility and downloads; label emulation separately from opening real files on physical hardware. |
| Two-account isolation | Verify using dedicated, authorized synthetic accounts; leave production access rules and user records intact. |

## Operating constraints

- Keep billing off. No card, subscription, or paid fallbacks. [PR #5](https://github.com/anickerson0321-tech/CareerProof/pull/5) remains a draft; the attempted Vercel AI Gateway onboarding required a card and is not the approved path.
- Keep both the protected beta and the older browser-local workspace intact. Do not assume older data migrated.
- Continue with [LAUNCH.md](./LAUNCH.md) for setup details and use reviewed branches. Keep credentials, data, and private access details out of source and logs. Do not add fixture AI to production to generate acceptance records.
- For the November staging work and historical receipts, see the [prior launch record](https://github.com/anickerson0321-tech/CareerProof/blob/5d4fb5278fb845797646b64907acd01b68369b8c/LAUNCH_STATUS.md).
