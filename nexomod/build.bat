@echo off
cd /d "%~dp0"
call gradle build --no-daemon
if errorlevel 1 exit /b 1
if not exist ..\src\assets\nexomod mkdir ..\src\assets\nexomod
copy /y build\libs\nexomod-*.jar ..\src\assets\nexomod\nexomod.jar
echo Done - the launcher installs it into Fabric profiles
