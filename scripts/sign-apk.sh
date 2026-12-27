#!/usr/bin/env bash
# Подписывает APK постоянным ключом из секретов GitHub Actions,
# чтобы новые сборки ставились поверх старых и сохранения не терялись.
# Ключ и пароли приходят только через переменные окружения и нигде не печатаются.
set -euo pipefail

input=$1
output=$2

missing=()
for name in KEYSTORE_BASE64 KEYSTORE_PASSWORD KEY_ALIAS KEY_PASSWORD; do
  [ -n "${!name:-}" ] || missing+=("$name")
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "::error::Не найдены секреты: ${missing[*]} (Settings → Secrets and variables → Actions)"
  exit 1
fi

keystore=$(mktemp)
trap 'rm -f "$keystore"' EXIT
if ! printf '%s' "$KEYSTORE_BASE64" | tr -d '[:space:]' | base64 -d > "$keystore"; then
  echo "::error::KEYSTORE_BASE64 — это не base64. Нужен вывод команды: base64 -w0 твой_ключ"
  exit 1
fi
if ! keytool -list -keystore "$keystore" -storepass:env KEYSTORE_PASSWORD -alias "$KEY_ALIAS" >/dev/null 2>&1; then
  echo "::error::Ключ не открылся: проверь KEYSTORE_BASE64, KEYSTORE_PASSWORD и KEY_ALIAS"
  exit 1
fi

apksigner=$(ls "$ANDROID_HOME"/build-tools/*/apksigner | sort -V | tail -n 1)
"$apksigner" sign \
  --ks "$keystore" --ks-pass env:KEYSTORE_PASSWORD \
  --ks-key-alias "$KEY_ALIAS" --key-pass env:KEY_PASSWORD \
  --out "$output" "$input"
# Отпечаток сертификата открытый — по нему видно, что подпись не менялась.
"$apksigner" verify --print-certs "$output" | grep 'SHA-256'
