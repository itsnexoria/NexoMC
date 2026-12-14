# NexoMod Menu (Fabric 1.21.11)
Menu-only cut of your Nexo Mod: artwork title screen (animated background, embers, logo, 6 artwork buttons) + the red button/slider skin. All HUD / PvP / utility modules were removed.

- Hold Shift at startup, or press "Vanilla menu", to see the vanilla title screen. If drawing ever fails it turns itself off.
- "Nexo settings" button now toggles the background animation (the HUD settings screen is not part of this build).
- Mod id is `nexomod`, so the launcher recognises it, installs it into Fabric/Quilt profiles and turns its own menu theme off.

## Build
Needs JDK 21 and Gradle. Run `build.sh` (Linux/Mac) or `build.bat` (Windows) in this folder. It copies the jar to `../src/assets/nexomod/nexomod.jar`; the launcher installs it on every launch (Settings -> Menu theme must be on).
