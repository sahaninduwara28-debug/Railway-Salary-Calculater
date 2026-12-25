import test from "node:test";
import assert from "node:assert/strict";
import { claimInvitationDevice } from "../src/index.mjs";

function makeDb({claimChanges = 1, failInsert = false} = {}) {
  const events = [];
  const devices = new Set();
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              if (sql.startsWith("INSERT INTO devices")) {
                events.push("insert-device");
                if (failInsert) throw new Error("duplicate device key");
                devices.add(args[0]);
                return {meta: {changes: 1}};
              }
              if (sql.startsWith("UPDATE invitations SET claimed_at")) {
                events.push("claim-invitation");
                assert.equal(devices.has(args[1]), true,
                  "device row must exist before claimed_device_id references it");
                return {meta: {changes: claimChanges}};
              }
              if (sql.startsWith("DELETE FROM devices")) {
                events.push("delete-pending-device");
                devices.delete(args[0]);
                return {meta: {changes: 1}};
              }
              throw new Error("Unexpected SQL in invitation-claim test");
            }
          };
        }
      };
    }
  };
  return {db, events, devices};
}

const input = {
  invitationId: "invite-id",
  deviceId: "device-id",
  organizationId: "org-id",
  userId: "user-id",
  deviceLabel: "TECNO SPARK",
  platform: "android",
  publicJwk: {kty: "EC", crv: "P-256", x: "x", y: "y"},
  encryptionPublicJwk: {kty: "EC", crv: "P-256", x: "x", y: "y"},
  keyThumbprint: "thumbprint",
  createdAt: 1_800_000_000
};

test("creates the pending device before setting the invitation foreign key", async () => {
  const {db, events, devices} = makeDb();
  const result = await claimInvitationDevice(db, input);
  assert.equal(result.code, "OK");
  assert.deepEqual(events, ["insert-device", "claim-invitation"]);
  assert.equal(devices.has(input.deviceId), true);
});

test("removes the pending device when the invitation was claimed by another request", async () => {
  const {db, events, devices} = makeDb({claimChanges: 0});
  const result = await claimInvitationDevice(db, input);
  assert.equal(result.code, "INVITATION_USED");
  assert.deepEqual(events, ["insert-device", "claim-invitation", "delete-pending-device"]);
  assert.equal(devices.has(input.deviceId), false);
});

test("returns a device conflict when the device insert fails without touching the invitation", async () => {
  const {db, events, devices} = makeDb({failInsert: true});
  const result = await claimInvitationDevice(db, input);
  assert.equal(result.code, "DEVICE_CONFLICT");
  assert.deepEqual(events, ["insert-device"]);
  assert.equal(devices.has(input.deviceId), false);
});
