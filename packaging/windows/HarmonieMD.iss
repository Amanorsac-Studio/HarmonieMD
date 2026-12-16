; Inno Setup script for the HarmonieMD Windows installer.
; Built in CI with: iscc /DAppVersion=x.y.z /DSourceExe=path\to\HarmonieMD.exe /DOutputDir=out HarmonieMD.iss

#ifndef AppVersion
  #define AppVersion "0.1.0"
#endif
#ifndef SourceExe
  #define SourceExe "..\..\app\build\HarmonieMD_artefacts\Release\HarmonieMD.exe"
#endif
#ifndef OutputDir
  #define OutputDir "out"
#endif

[Setup]
AppId={{6F4C2E1A-6C2B-4E38-9C0B-8E2A3F5D7B21}
AppName=HarmonieMD
AppVersion={#AppVersion}
AppPublisher=Amanorsac Studio
AppPublisherURL=https://amanorsac.studio
AppSupportURL=https://amanorsac.studio
DefaultDirName={autopf}\HarmonieMD
DefaultGroupName=HarmonieMD
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir={#OutputDir}
OutputBaseFilename=HarmonieMD-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\HarmonieMD.exe

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "{#SourceExe}"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#ExtractFilePath(SourceExe)}onnxruntime.dll"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\HarmonieMD"; Filename: "{app}\HarmonieMD.exe"
Name: "{autodesktop}\HarmonieMD"; Filename: "{app}\HarmonieMD.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\HarmonieMD.exe"; Description: "Open HarmonieMD"; Flags: nowait postinstall skipifsilent
