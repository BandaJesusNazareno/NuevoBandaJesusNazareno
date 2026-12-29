#!/usr/bin/env bash
# Fabrica el APK con las herramientas de Android que ya trae GitHub.
# Uso: crear.sh salida.apk númeroDeVersión [AndroidManifest.xml]
set -euo pipefail
cd "$(dirname "$0")"
salida=$1 version=$2 manifiesto=${3:-AndroidManifest.xml}
H=$(ls -d "$ANDROID_HOME"/build-tools/*[0-9] | sort -V | tail -1)
JAR=$(ls -d "$ANDROID_HOME"/platforms/android-*/android.jar | grep -E 'android-[0-9.]+/android.jar$' | sort -V | tail -1)
T=$(mktemp -d)
echo "$H · $JAR"
"$H/aapt2" compile --dir res -o "$T/res.zip"
"$H/aapt2" link -o "$T/base.apk" -I "$JAR" --manifest "$manifiesto" --java "$T/gen" \
    --custom-package com.banda.jesusnazareno --min-sdk-version 24 --target-sdk-version 34 \
    --version-code "$version" --version-name "3.$version" "$T/res.zip"
mkdir "$T/clases"
javac -encoding UTF-8 -source 11 -target 11 -Xlint:-options -cp "$JAR" -d "$T/clases" $(find src "$T/gen" -name '*.java')
"$H/d8" --release --min-api 24 --lib "$JAR" --output "$T" $(find "$T/clases" -name '*.class')
(cd "$T" && zip -q base.apk classes.dex)
"$H/zipalign" -f 4 "$T/base.apk" "$T/alineado.apk"
"$H/apksigner" sign --ks pruebas.jks --ks-pass pass:pruebas --out "$salida" "$T/alineado.apk"
"$H/apksigner" verify --print-certs "$salida" | head -2
"$H/aapt2" dump badging "$salida" | grep -E "^package|permission|label:"
