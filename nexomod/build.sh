#!/usr/bin/env bash
# Builds the menu mod and drops it where the launcher picks it up. Needs JDK 21 (+ gradle if there is no wrapper).
set -e
cd "$(dirname "$0")"
if [ -f gradle/wrapper/gradle-wrapper.jar ]; then G=./gradlew; else G=gradle; fi
$G build --no-daemon
mkdir -p ../src/assets/nexomod
cp build/libs/nexomod-*.jar ../src/assets/nexomod/nexomod.jar
echo "Done -> src/assets/nexomod/nexomod.jar (the launcher installs it into Fabric profiles)"
