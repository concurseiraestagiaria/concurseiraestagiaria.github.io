#!/usr/bin/env bash
# Gera o app Android com a versão atual do site (pasta de cima).
# Resultado: android/RumoAprovacao.apk
set -euo pipefail
cd "$(dirname "$0")"
# Sem a chave original o Android recusa a atualização e obrigaria a desinstalar (perdendo os dados).
if [ ! -f keystore.properties ] || [ ! -f rumo-release.jks ]; then
  echo "ERRO: faltam rumo-release.jks / keystore.properties (a assinatura do app). Restaure-os do seu backup antes de gerar." >&2
  exit 1
fi
export JAVA_HOME="${JAVA_HOME_ANDROID:-$HOME/Android/jdk}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
GRADLE="${GRADLE:-$HOME/Android/gradle-8.10.2/bin/gradle}"
"$GRADLE" --no-daemon -q assembleRelease
cp app/build/outputs/apk/release/app-release.apk RumoAprovacao.apk
echo "Pronto: $(pwd)/RumoAprovacao.apk"
