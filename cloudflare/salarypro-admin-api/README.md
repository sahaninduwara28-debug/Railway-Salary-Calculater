# Salary Pro Admin API (Cloudflare Worker)

This directory contains the maintained source for the existing deployed Worker:

- Worker name: `salarypro-admin-api`
- Public endpoint: `https://salarypro-admin-api.sahaninduwara28.workers.dev`
- Firebase project: `railway-salary-calculato-1fd86`

## Existing secrets

The live Worker already has these secret bindings. Their values must stay in Cloudflare and must never be committed to Git:

- `FIREBASE_API_KEY`
- `FIREBASE_SERVICE_ACCOUNT_JSON` — existing Admin/Firestore service account; keep unchanged.
- `FIREBASE_FCM_SERVICE_ACCOUNT_JSON` — dedicated FCM sender service account JSON; add this separately in Cloudflare as an encrypted Secret.
- `VAULT_RECOVERY_PRIVATE_KEY`

The deployment config keeps existing secrets and plain variables. Do not replace or print secret values.

## Routes

All routes require a valid Firebase ID token in the Authorization Bearer header and the authorised Admin UID.

- `GET /admin/users?cursor=...` — list consent-verified users.
- `POST /admin/user` — decrypt/read one consented user's backup; writes an audit record.
- `POST /admin/user-summary` — read a privacy-limited dashboard summary; writes an audit record.
- `GET /admin/ai-analytics?days=30` — aggregate Sally AI metrics only; does not return prompts or user IDs.
- `GET /admin/salary-status?monthKey=YYYY-MM` — read the published monthly payroll status.
- `POST /admin/salary-status` — publish the status to Firestore, write an audit record and attempt an FCM topic message.

## Payroll push

The Admin Worker sends only a generic month/status message to the FCM topic `salary-pro-salary-status`. The request does not include employee names, account numbers, amounts or the Admin's internal note.

Android clients must have notification permission and subscribe to the same topic with the current Salary Pro Android build. A successful FCM API response confirms that Firebase accepted the request; it does not prove every handset displayed it.

The Worker requests the combined OAuth scopes for Firestore and Firebase Cloud Messaging. The existing service account must have permission to write the Firestore collections and send FCM messages. If FCM returns a permission error, the payroll status remains published and the Admin UI displays the safe diagnostic code.

## Deploy

Use Wrangler from this directory:

```sh
npx wrangler deploy --config wrangler.jsonc
```

Keep the existing Worker secrets. Never use a deploy command that removes bindings, resets production secrets or changes the Worker name.
