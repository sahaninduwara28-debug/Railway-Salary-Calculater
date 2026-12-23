# S14 Beta signing and safe installation

## Why the 0.7 Beta is a separate Android app

Earlier S14 debug APKs were produced on temporary GitHub runners. Their automatically generated Android debug signing certificates are different, so Android cannot safely update one earlier APK with a later one.

The 0.7 Beta therefore uses a separate application ID: `lk.s14.offlineai.beta`. It can be installed beside the existing `lk.s14.offlineai` app. Keep the older app installed until the Beta has been checked and the required manuals/history are available in the Beta.

The apps have separate Android private storage and separate Android Keystore keys. The Beta cannot automatically read the older app's encrypted manuals or private data. Re-import the original PDF files into the Beta. The encrypted Maintenance-history backup can be restored only if you still have the backup file and its password. Do not uninstall or clear data from the old app just to install the Beta.

## Configure a private signing key for future Beta updates

Create one Android upload/signing keystore on a trusted private computer. Example command (run in a terminal with JDK `keytool` available):

```bash
keytool -genkeypair -v \
  -keystore s14-beta-release.jks \
  -alias s14beta \
  -keyalg RSA -keysize 2048 -validity 10000
```

Choose a strong keystore password and key password. Keep the keystore and passwords in a private backup. Never commit the `.jks` file or passwords to this public repository, and do not paste them into chat.

Convert the keystore to one Base64 line:

- Linux/macOS/Termux: `base64 -w 0 s14-beta-release.jks`
- If your base64 command does not support `-w 0`, use `base64 s14-beta-release.jks | tr -d '\n'`.

In GitHub, open the repository Settings → Secrets and variables → Actions → New repository secret. Add these four repository Actions secrets:

1. `S14_KEYSTORE_BASE64` — the one-line Base64 output.
2. `S14_KEYSTORE_PASSWORD` — the keystore password.
3. `S14_KEY_ALIAS` — use `s14beta` if you used the example command.
4. `S14_KEY_PASSWORD` — the key password.

After all four secrets are saved, open Actions → **S14 Offline AI Android Debug APK** → Run workflow on the S14 feature branch. The workflow will build and upload a stable-signed `S14-Offline-AI-Beta-Release-APK`. Future Beta releases must use exactly the same keystore, alias and passwords or Android will reject the update.

The normal Debug APK artifact uses a separate `lk.s14.offlineai.beta.debug` application ID. It is for isolated CI/debug testing only, signed with the temporary runner's debug key, and is not the stable update package. Install the signed Beta Release APK only after the four signing secrets have been configured.

## Keep the signing key safe

Loss of the keystore or its passwords prevents publishing updates to an app already signed with that key. Keep at least one encrypted backup in a private place. Anyone who obtains the keystore and passwords can sign a replacement APK, so never store them in source control or public artifacts.
