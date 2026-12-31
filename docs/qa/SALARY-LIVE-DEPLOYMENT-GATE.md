# Salary Live production deployment gate

**Status:** Proposed safety correction on `fix/admin-deploy-manual-confirmation-2026-12-31`.

## Why this change is needed

The previous workflow listened for a push to `main` that changed
`.github/workflows/deploy-salary-live-firebase.yml`, and its job condition
allowed every qualifying push to deploy. This meant changing the workflow file
could itself cause a production deployment without the Boolean confirmation
input being selected.

## New rule

- The workflow is triggered only through `workflow_dispatch`.
- The required `confirm_production_deploy` Boolean defaults to `false`.
- The deploy job also checks that the ref is `main`, the event is
  `workflow_dispatch`, and the confirmation input is exactly `true`.
- The workflow runs `test:salary-live-deploy-gate` before authentication.
- The only Firebase deploy targets remain `firestore:rules,hosting:admin`.
- The Admin API remains on the existing Cloudflare Worker.
- No deploy, FCM notification, Hosting publication or Firestore Rules change is
  performed by this PR.

## Verification

Run:

```sh
npm run test:salary-live-deploy-gate
```

This PR changes the workflow guard only. It does not send FCM messages, deploy
Cloudflare Worker code, deploy Firebase resources, or merge into `main`.
