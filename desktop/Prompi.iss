#define Bundle "..\dist\Prompi-win32-x64"
#define AppModel "io.github.vodozine.prompi"

[Setup]
AppId={{022A467A-AFA5-4173-AE7F-CB45BE9AE389}
AppName=Prompi
AppVersion={#AppVersion}
AppPublisher=Prompi contributors
VersionInfoVersion={#AppVersion}.0
VersionInfoDescription=Prompi Setup
VersionInfoProductName=Prompi
DefaultDirName={localappdata}\Programs\Prompi
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
DisableDirPage=auto
UsePreviousAppDir=yes
UsePreviousTasks=yes
WizardStyle=modern
OutputDir=..\dist
OutputBaseFilename=Prompi-{#AppVersion}-Windows-x64-Setup
SetupIconFile=Prompi.ico
UninstallDisplayIcon={app}\Prompi.exe
Compression=lzma2/max
SolidCompression=yes
CloseApplicationsFilter=Prompi.exe
RestartApplications=no

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#Bundle}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\LICENSE"; DestDir: "{app}"; DestName: "LICENSE-Prompi.txt"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\Prompi"; Filename: "{app}\Prompi.exe"; WorkingDir: "{app}"; AppUserModelID: "{#AppModel}"
Name: "{userdesktop}\Prompi"; Filename: "{app}\Prompi.exe"; WorkingDir: "{app}"; AppUserModelID: "{#AppModel}"; Tasks: desktopicon

[Run]
Filename: "{app}\Prompi.exe"; Description: "{cm:LaunchProgram,Prompi}"; Flags: nowait postinstall skipifsilent
Filename: "{app}\Prompi.exe"; Flags: nowait skipifnotsilent; Check: RestartAfterUpdate

[Code]
function RestartAfterUpdate: Boolean;
begin
  Result := ExpandConstant('{param:PROMPIUPDATE|0}') = '1';
end;

function ShouldSkipPage(PageID: Integer): Boolean;
var
  PreviousDir: String;
begin
  Result := False;
  if PageID <> wpSelectTasks then Exit;
  if RegQueryStringValue(HKCU,
    'Software\Microsoft\Windows\CurrentVersion\Uninstall\{022A467A-AFA5-4173-AE7F-CB45BE9AE389}_is1',
    'InstallLocation', PreviousDir) then
    Result := FileExists(AddBackslash(PreviousDir) + 'Prompi.exe');
end;
