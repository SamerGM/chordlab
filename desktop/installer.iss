; Inno Setup script: ChordLab Desktop for Windows (per-user install, no admin rights needed)
#define AppVersion GetEnv("CHORDLAB_VERSION")
[Setup]
AppId={{6C1E4A0B-7F2B-4C8E-9C1A-2B9C4D7E1F33}
AppName=Chord Lab
AppVersion={#AppVersion}
AppPublisher=Samer Gamal
DefaultDirName={localappdata}\Programs\ChordLab
DefaultGroupName=ChordLab
PrivilegesRequired=lowest
OutputDir=..\dist-installer
OutputBaseFilename=ChordLab-Setup-{#AppVersion}
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\ChordLab.exe
Compression=lzma2/max
SolidCompression=no
LZMAUseSeparateProcess=yes
LZMADictionarySize=65536
LZMANumBlockThreads=2
DiskSpanning=no
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Files]
Source: "..\dist\ChordLab\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{group}\Chord Lab"; Filename: "{app}\ChordLab.exe"
Name: "{autodesktop}\Chord Lab"; Filename: "{app}\ChordLab.exe"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"

[Run]
Filename: "{app}\ChordLab.exe"; Description: "Start ChordLab"; Flags: nowait postinstall skipifsilent
