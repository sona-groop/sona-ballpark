# SPDX-License-Identifier: AGPL-3.0-or-later
# Sona Ballpark. Copyright (C) 2026 Carol and Josh (jhdrummer3).
{ lib, stdenv, gjs, gtk3, gobject-introspection, wrapGAppsHook3, gst_all_1, at-spi2-core, libsoup_3, glib-networking
, gsettings-desktop-schemas, python3, espeak-ng, procps, piper-tts }:

stdenv.mkDerivation {
  pname = "sona-ballpark";
  version = "1.2.2";
  src = lib.cleanSource ./.;
  nativeBuildInputs = [ wrapGAppsHook3 gobject-introspection ];
  buildInputs = [ gjs gtk3 at-spi2-core libsoup_3 glib-networking gsettings-desktop-schemas
    gst_all_1.gstreamer gst_all_1.gst-plugins-base gst_all_1.gst-plugins-good ];
  dontBuild = true;
  installPhase = ''
    runHook preInstall
    d=$out/share/sona-ballpark
    mkdir -p $d/www $d/linux $out/bin
    cp www/baseball.js www/sounds.js www/draw.js $d/www/
    cp linux/main.js linux/makesounds.js linux/speak_helper.py linux/app_voices.py $d/linux/
    cat > $out/bin/sona-ballpark <<SH
    #!${stdenv.shell}
    exec ${gjs}/bin/gjs $d/linux/main.js "\$@"
    SH
    chmod +x $out/bin/sona-ballpark
    install -Dm644 data/org.sona.Ballpark.desktop $out/share/applications/org.sona.Ballpark.desktop
    install -Dm644 data/org.sona.Ballpark.svg $out/share/icons/hicolor/scalable/apps/org.sona.Ballpark.svg
    runHook postInstall
  '';
  preFixup = ''
    gappsWrapperArgs+=(--prefix PATH : ${lib.makeBinPath [ python3 espeak-ng procps gjs ]} --set-default BP_PIPER ${piper-tts}/bin/piper)
  '';
  meta = {
    description = "Sona Ballpark: a baseball season with AI announcers and concession stands, for blind and sighted players";
    license = lib.licenses.agpl3Plus;
    mainProgram = "sona-ballpark";
    platforms = lib.platforms.linux;
  };
}
